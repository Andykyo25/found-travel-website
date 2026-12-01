import assert from "node:assert/strict";
import test from "node:test";
import { reviewFeedMatches } from "../lib/tour-feed-review.ts";

const today = Date.UTC(2026, 11, 1);
const product = (key, airline, from = "") => {
  const [file, region, name, days] = key.split("｜");
  return { key, file, region, name, days: Number(days), departures: [{ code: `X${airline}`, date: "2027/01/10", price: 59900, status: "open", airline, from }] };
};
const plan = (id, airline, title = "台北出發") => ({ id, airline, title, summary: "", price: "", documentType: "pdf", documentUrl: `/api/trip-pdf?key=trip-pdfs/${id}.pdf`, documentName: "", departureMode: "all", departureIds: [] });
const trip = (id, title, plans) => ({ id, title, region: "義大利", days: "10日", price: "價格洽詢", plans, departures: [] });
const linked = (tripId, planId, path) => [`${tripId}:${planId}`, { baseUrl: `/api/trip-pdf?key=trip-pdfs/${planId}.pdf`, driveId: `d${planId}`.padEnd(20, "0"), drivePath: path, driveName: "x.pdf", linkedBy: "auto", pdfKey: "", driveVersion: "" }];

test("Drive 資料夾對上動態檔、依方案有團、沒人搶的才算安全", () => {
  const italy = "１７＊長程Ｂ｜米蘭｜義大利｜10";
  const swiss = "１７＊長程Ｂ｜米蘭｜瑞士｜10";
  const snapshot = {
    syncedAt: "2026-12-01T00:00:00Z",
    products: [product(italy, "CA"), product(swiss, "CA")],
    matches: [
      { tripId: "a", status: "review", candidates: [{ key: italy, score: 3, reasons: ["名稱"] }] },
      { tripId: "b", status: "review", candidates: [{ key: swiss, score: 4, reasons: ["名稱"] }] },
      { tripId: "c", status: "review", candidates: [{ key: swiss, score: 4, reasons: ["名稱"] }] },
      { tripId: "d", status: "review", candidates: [{ key: italy, score: 3, reasons: ["名稱"] }] },
    ],
  };
  const trips = [
    trip("a", "精彩義大利10日", [plan("pa", "中國國際航空")]),
    trip("b", "瑞士火車10日", [plan("pb", "中國國際航空")]),
    trip("c", "德國、瑞士10日", [plan("pc", "中國國際航空")]),
    trip("d", "義大利南北10日", [plan("pd", "長榮航空")]),
  ];
  const state = { syncedAt: "", plans: Object.fromEntries([
    linked("a", "pa", "17.長程B > 7.義大利10天"),
    linked("b", "pb", "17.長程B > 11.瑞士10天"),
    linked("c", "pc", "17.長程B > 12.德瑞10天"),
    linked("d", "pd", "14.日本A > 義大利"),
  ]) };
  const { rows } = reviewFeedMatches({ trips, snapshot, links: {}, pdf: { state, files: [] }, todayTime: today });
  const verdict = Object.fromEntries(rows.map((row) => [row.tripId, [row.verdict, row.blockers[0] ?? ""]]));
  // a 和 d 同時把義大利當首選：overlay 會把整個商品套到兩邊，兩個都不自動。
  assert.deepEqual(verdict.a, ["review", "商品也是別的行程的首選"]);
  assert.deepEqual(verdict.b, ["review", "商品也是別的行程的首選"]);
  // d 的 PDF 不在長程B、航空也不是國航。
  assert.equal(verdict.d[0], "review");
  assert.match(verdict.d[1], /航空|地區/);

  const alone = reviewFeedMatches({ trips: trips.slice(0, 1), snapshot: { ...snapshot, matches: snapshot.matches.slice(0, 1) }, links: {}, pdf: { state, files: [] }, todayTime: today });
  assert.deepEqual(alone.rows.map((row) => [row.verdict, row.evidence]), [["safe", ["1 團全部符合方案", "PDF 在同一動態檔資料夾且寫了商品名"]]]);
});

test("團期同步只把安全的待確認升成自動，選中的商品排第一並標上佐證", async () => {
  const { promoteSafeMatches, pdfEvidenceReason } = await import("../lib/tour-feed-review.ts");
  const { resolveFeedLinks } = await import("../lib/tour-feed-overlay.ts");
  const glass = "１７＊長程Ｂ｜芬蘭｜玻璃屋｜10";
  const aurora = "１７＊長程Ｂ｜芬蘭｜極光｜10";
  const snapshot = {
    syncedAt: "2026-12-01T00:00:00Z",
    products: [product(glass, "HO"), { ...product(aurora, "HO"), departures: [...product(aurora, "HO").departures, ...product(aurora, "TK").departures] }],
    matches: [{ tripId: "g", status: "review", candidates: [{ key: aurora, score: 7, reasons: ["地區", "名稱"] }, { key: glass, score: 7, reasons: ["地區", "名稱"] }] }],
  };
  const trips = [{ ...trip("g", "芬蘭玻璃屋極光10日", [plan("pg", "吉祥航空")]), region: "芬蘭" }];
  const state = { syncedAt: "", plans: Object.fromEntries([linked("g", "pg", "17.長程B > 27.芬蘭 > 芬蘭10天")]) };
  state.plans["g:pg"].driveName = "【玻璃屋】芬蘭之旅10日◆吉祥 HO.pdf";
  const [match] = promoteSafeMatches({ trips, snapshot, links: {}, pdf: { state, files: [] }, todayTime: today });
  assert.equal(match.status, "auto");
  assert.equal(match.candidates[0].key, glass);
  assert.ok(match.candidates[0].reasons.includes(pdfEvidenceReason));
  assert.deepEqual([...resolveFeedLinks({ ...snapshot, matches: [match] }, {})], [["g", glass]]);
  // 人工指定過的行程不動。
  assert.equal(promoteSafeMatches({ trips, snapshot, links: { g: "none" }, pdf: { state, files: [] }, todayTime: today })[0].status, "review");
});

test("方案的適用日期：月日範圍（含跨年）、月份範圍、指定日期、某日之後", async () => {
  const { planWindow } = await import("../lib/plan-window.ts");
  assert.equal(planWindow("台北出發"), null);
  assert.equal(planWindow("台北出發・限定"), null);
  const maple = planWindow("南方航空/台北出發・10/15–12/31 適用");
  assert.deepEqual(["2026/10/14", "2026/10/15", "2026/12/31", "2027/01/01"].map(maple), [false, true, true, false]);
  const winter = planWindow("台北出發・12/15–3/31 適用");
  assert.deepEqual(["2026/12/20", "2027/03/31", "2027/04/01"].map(winter), [true, true, false]);
  assert.deepEqual(["2026/11/03", "2027/03/30", "2027/04/02"].map(planWindow("台北出發・11–3 月")), [true, true, false]);
  assert.deepEqual(["2027/02/04", "2027/02/05", "2027/02/07"].map(planWindow("台北出發・限 2/4、2/5、2/6 出發")), [true, true, false]);
  assert.deepEqual(["2027/02/03", "2027/02/04"].map(planWindow("台北出發・過年限定 2/3")), [true, false]);
  assert.deepEqual(["2026/12/31", "2027/01/01"].map(planWindow("台北出發・早去早回・2027/1/1 後出發")), [false, true]);
  // 兩個條件都要符合：限定日期又是冬季方案。
  assert.deepEqual(["2026/11/23", "2026/11/24"].map(planWindow("台北出發・限 11/23 出發・冬季 11–3 月")), [true, false]);
});

test("一個商品分給多個行程：季節限定的只拿季節內的團，其他重疊留給人", async () => {
  const { reviewFeedMatches } = await import("../lib/tour-feed-review.ts");
  const { departuresForPlans } = await import("../lib/tour-feed-overlay.ts");
  const key = "０２＊大陸Ａ｜江南｜江西｜8";
  const dep = (code, date, airline, from = "") => ({ code, date, price: 39900, status: "open", airline, from });
  const departures = [dep("A", "2026/12/10", "HO"), dep("B", "2027/01/10", "HO"), dep("C", "2027/03/20", "CZ"), dep("D", "2027/03/25", "HO", "高")];
  const snapshot = { syncedAt: "", products: [{ key, file: "０２＊大陸Ａ", region: "江南", name: "江西", days: 8, departures }],
    matches: ["base", "maple", "flower"].map((tripId) => ({ tripId, status: "review", candidates: [{ key, score: 5, reasons: ["名稱", "航空"] }] })) };
  const china = (id, title, plans) => ({ ...trip(id, title, plans), region: "江西", days: "8日" });
  const base = china("base", "精彩江西八日", [plan("b1", "吉祥航空"), plan("b2", "南方航空"), plan("b3", "吉祥航空", "高雄出發")]);
  const maple = china("maple", "江西賞楓八日", [plan("m1", "吉祥航空", "台北出發・10/15–12/31 適用")]);
  const flower = china("flower", "江西賞花八日", [plan("f1", "南方航空", "台北出發・3/15–4/15 適用"), plan("f2", "吉祥航空", "高雄出發・3/15–4/15 適用")]);
  assert.deepEqual(departuresForPlans(maple.plans, departures).map((d) => d.code), ["A"]);
  assert.deepEqual(departuresForPlans(flower.plans, departures).map((d) => d.code), ["C", "D"]);
  const state = { syncedAt: "", plans: Object.fromEntries([["base", "b1"], ["maple", "m1"], ["flower", "f1"]].map(([t, p]) => linked(t, p, "02.大陸A > 3-3.江西"))) };
  const run = (trips) => reviewFeedMatches({ trips, snapshot, links: {}, pdf: { state, files: [] }, todayTime: today }).rows.map((row) => [row.tripId, row.verdict]);
  assert.deepEqual(run([base, maple, flower]), [["base", "safe"], ["maple", "safe"], ["flower", "safe"]]);
  // 同一商品、沒有季節限定、團又重疊（動態檔分不出是哪個行程的團）：全部留給人。
  const twin = china("maple", "江西深度八日", [plan("m1", "吉祥航空")]);
  assert.deepEqual(run([base, twin, flower]), [["base", "review"], ["maple", "review"], ["flower", "review"]]);
});
