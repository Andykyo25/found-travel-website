import assert from "node:assert/strict";
import test from "node:test";
import {
  bestMatch,
  cleanNickname,
  compatibility,
  decodePercents,
  encodePercents,
  findPersona,
  personaFromAnswers,
  personaPath,
  personas,
  personaTrips,
  quizAxes,
  quizQuestions,
  scoreAnswers,
  worstMatch,
} from "../lib/travel-quiz.ts";
import { readFile } from "node:fs/promises";
import vm from "node:vm";
import { hideNicknameScript, parseQuizEvent, quizAnalyticsEvent } from "../lib/quiz-events.ts";
import { normalizeInquiryPath } from "../lib/inquiry-events.ts";

const axes = quizAxes.map((axis) => axis.id);

test("ten questions with four options, every option moves at least one axis", () => {
  assert.equal(quizQuestions.length, 10);
  for (const question of quizQuestions) {
    assert.equal(question.options.length, 4, question.id);
    for (const option of question.options) assert.ok(axes.some((axis) => option.score[axis]), `${question.id}: ${option.text}`);
  }
});

test("eight personas cover every combination of the three axes exactly once", () => {
  assert.equal(personas.length, 8);
  const codes = new Set(personas.map((persona) => axes.map((axis) => persona.code[axis]).join(",")));
  assert.equal(codes.size, 8);
  assert.equal(new Set(personas.map((persona) => persona.slug)).size, 8);
  for (const persona of personas) {
    assert.match(persona.slug, /^[a-z]+$/);
    assert.equal(findPersona(persona.slug), persona);
    assert.equal(personaPath(persona), `/quiz/${persona.slug}`);
    assert.ok(persona.tripRules.length >= 3, persona.slug);
  }
  assert.equal(findPersona("nope"), undefined);
});

test("every answer sheet lands on a persona, and no persona is rare or dominant", () => {
  const counts = new Map(personas.map((persona) => [persona.slug, 0]));
  const total = 4 ** quizQuestions.length;
  const answers = new Array(quizQuestions.length).fill(0);
  for (let n = 0; n < total; n++) {
    for (let i = 0, rest = n; i < answers.length; i++, rest = Math.floor(rest / 4)) answers[i] = rest % 4;
    const result = personaFromAnswers(answers);
    assert.ok(result, answers.join(""));
    counts.set(result.persona.slug, counts.get(result.persona.slug) + 1);
  }
  for (const [slug, count] of counts) {
    const share = count / total;
    assert.ok(share > 0.08 && share < 0.18, `${slug} ${(share * 100).toFixed(1)}%`);
  }
});

test("incomplete or invalid answer sheets are rejected", () => {
  assert.equal(scoreAnswers([0, 1, 2]), null);
  assert.equal(scoreAnswers(new Array(10).fill(4)), null);
  assert.equal(scoreAnswers(new Array(10).fill(1.5)), null);
  assert.equal(personaFromAnswers([]), null);
});

test("percents stay between 51 and 99 and survive the share link round trip", () => {
  for (let seed = 0; seed < 400; seed++) {
    const answers = quizQuestions.map((_, index) => (seed * 7 + index * (seed % 5 + 1)) % 4);
    const result = personaFromAnswers(answers);
    for (const axis of axes) assert.ok(result.percents[axis] >= 51 && result.percents[axis] <= 99, `${axis} ${result.percents[axis]}`);
    assert.deepEqual(decodePercents(encodePercents(result.percents)), result.percents);
  }
  for (const bad of [undefined, "", "72-58", "50-60-70", "72-58-100", "7-58-64", "72_58_64", "72-58-64-1", "<b>"]) assert.equal(decodePercents(bad), null, String(bad));
});

test("compatibility is symmetric, best match beats worst match", () => {
  for (const a of personas) {
    for (const b of personas) {
      const ab = compatibility(a, b);
      assert.deepEqual(ab, compatibility(b, a));
      assert.ok(ab.score >= 40 && ab.score <= 99 && ab.title && ab.text);
    }
    const best = bestMatch(a);
    const worst = worstMatch(a);
    assert.notEqual(best, a);
    assert.deepEqual(axes.filter((axis) => best.code[axis] !== a.code[axis]), ["plan"]);
    assert.ok(axes.every((axis) => worst.code[axis] !== a.code[axis]));
    assert.ok(compatibility(a, best).score > compatibility(a, worst).score + 30);
  }
});

test("nicknames shown on invite pages are short plain text", () => {
  assert.equal(cleanNickname("小美"), "小美");
  assert.equal(cleanNickname("  Ａｍｙ  "), "Amy");
  assert.equal(cleanNickname("<b>Amy</b>"), "bAmyb");
  assert.equal(cleanNickname("<script>alert(1)</script>"), "scriptaler");
  assert.equal(cleanNickname("a/b?c=d&e#f"), "abcdef");
  assert.equal(cleanNickname("一二三四五六七八九十十一"), "一二三四五六七八九十");
  assert.equal(cleanNickname(42), "");
  assert.equal(cleanNickname(undefined), "");
});

test("recommended trips: bookable first by date, one per rule in turn, no repeats", () => {
  const otter = findPersona("otter");
  const today = Date.UTC(2026, 11, 20);
  const trip = (id, title, dates = [], note) => ({ id, title, region: "海島", badge: "", departures: dates.map((date, i) => ({ id: `${id}-${i}`, date, price: "30,000", note })) });
  const trips = [
    trip("bali-late", "峇里島五日", ["2027-03-01"]),
    trip("bali-soon", "豪華峇里島五日", ["2027-01-07"]),
    trip("palau", "歡樂帛琉五日", ["2027-02-01"]),
    trip("danang-undated", "精彩峴港六日"),
    trip("okinawa-full", "沖繩四日", ["2027-01-10"], "額滿"),
    trip("okinawa-past", "沖繩五日", ["2026-12-01"]),
    trip("tokyo", "東京五日", ["2027-01-05"]),
  ];
  const picked = personaTrips(otter, trips, { limit: 6, today });
  const ids = picked.map((item) => item.trip.id);
  // 有可報名團期的先排（最近出發優先、各規則輪流），再補還沒公布團期的；全部額滿與不相關的行程不推薦。
  assert.deepEqual(ids, ["bali-soon", "palau", "bali-late", "danang-undated", "okinawa-past"]);
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(picked.find((item) => item.trip.id === "palau").rule, "帛琉・關島");
  assert.equal(personaTrips(otter, trips, { limit: 2, today }).length, 2);
  assert.deepEqual(personaTrips(otter, [trips.at(-1)], { today }), []);
});

test("quiz stats accept only known events, personas and channels", () => {
  assert.deepEqual(parseQuizEvent({ event: "start" }), { event: "start" });
  assert.deepEqual(parseQuizEvent({ event: "share", persona: "otter", channel: "line" }), { event: "share", persona: "otter", channel: "line" });
  for (const bad of [null, "start", {}, { event: "hack" }, { event: "share", persona: "dragon" }, { event: "share", channel: "email" }, { event: "share", channel: "threads" }, { event: "complete", persona: 3 }]) {
    assert.equal(parseQuizEvent(bad), null, JSON.stringify(bad));
  }
});

test("LINE and form inquiries from quiz pages are counted", () => {
  assert.equal(normalizeInquiryPath("/quiz"), "/quiz");
  assert.equal(normalizeInquiryPath("/quiz/otter?s=64-73-75&with=capybara"), "/quiz/otter");
  assert.equal(normalizeInquiryPath("/quiz/otter/extra"), null);
});

test("GA4 gets the same quiz events, with no nickname or free text", () => {
  assert.deepEqual(quizAnalyticsEvent("start"), ["quiz_start", {}]);
  assert.deepEqual(quizAnalyticsEvent("complete", { persona: "otter" }), ["quiz_complete", { persona: "otter" }]);
  // 分享用 GA 建議的 share 事件：method 是管道、content_type 分結果或邀請、item_id 是人格。
  assert.deepEqual(quizAnalyticsEvent("share", { persona: "otter", channel: "line" }), ["share", { content_type: "quiz_result", method: "line", item_id: "otter" }]);
  assert.deepEqual(quizAnalyticsEvent("invite", { persona: "cat", channel: "copy" }), ["share", { content_type: "quiz_invite", method: "copy", item_id: "cat" }]);
});

test("the friend's nickname leaves the address bar before GA loads", async () => {
  const run = (href) => {
    const calls = [];
    const location = new URL(href);
    vm.runInNewContext(hideNicknameScript, { URL, location, history: { state: { keep: 1 }, replaceState: (...args) => calls.push(args) } });
    return calls;
  };
  assert.deepEqual(run("https://tabiyoi.com/quiz?from=otter&name=%E5%B0%8F%E7%BE%8E"), [[{ keep: 1 }, "", "/quiz?from=otter"]]);
  assert.deepEqual(run("https://tabiyoi.com/quiz/cat?s=72-58-64&with=otter&name=Amy#share"), [[{ keep: 1 }, "", "/quiz/cat?s=72-58-64&with=otter#share"]]);
  assert.deepEqual(run("https://tabiyoi.com/quiz/cat?s=72-58-64"), []);
  const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");
  const [quizPage, resultPage, quiz] = await Promise.all([read("app/quiz/page.tsx"), read("app/quiz/[type]/page.tsx"), read("app/quiz/TravelQuiz.tsx")]);
  assert.match(quizPage, /params\.name !== undefined \? <HideNickname \/> : null/);
  assert.match(resultPage, /query\.name !== undefined \? <HideNickname \/> : null/);
  // 測完帶著暱稱跳結果頁時整頁載入，不用站內換頁（GA 會把站內換頁連網址一起記下來）。
  assert.match(quiz, /if \(query\.has\("name"\)\) window\.location\.assign\(new URL\(href, window\.location\.href\)\);\s*else router\.push\(href\);/);
});
