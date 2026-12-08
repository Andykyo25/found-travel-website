import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { allThemes, findTheme, minThemeTrips, themeIndexable, themePath, themeTrips, tripMatchesTheme, tripThemes } from "../lib/themes.ts";
import { tripListFaqs } from "../lib/destination-guides.ts";

const trip = (id, title, patch = {}) => ({ id, slug: id, badge: "日本", region: "", title, days: "5日", price: "價格洽詢", summary: "", image: "", featured: false, plans: [], departures: [], ...patch });

test("every theme has a unique slug, copy and the fields its kind needs", () => {
  const themes = allThemes();
  assert.equal(new Set(themes.map((theme) => theme.slug)).size, themes.length);
  for (const theme of themes) {
    assert.match(theme.slug, /^[a-z-]+$/, theme.slug);
    assert.equal(themePath(theme), `/themes/${theme.slug}`);
    assert.ok(theme.name && theme.title && theme.summary && theme.eyebrow, theme.slug);
    assert.ok(theme.guide.length > 0 && theme.faqs.length > 0, theme.slug);
    if (theme.kind === "trips") {
      assert.ok(theme.match.length > 0 && theme.season, theme.slug);
    } else {
      assert.ok(theme.offers.length > 0 && theme.steps.length > 0, theme.slug);
      assert.match(theme.inquiry, /^想諮詢：/);
    }
  }
  assert.equal(findTheme("aurora")?.name, "極光");
  assert.equal(findTheme("nope"), undefined);
  assert.equal(findTheme(undefined), undefined);
});

test("trip themes match on the title and skip look-alike words", () => {
  const blossom = findTheme("cherry-blossom");
  assert.ok(blossom && blossom.kind === "trips");
  assert.ok(tripMatchesTheme(blossom, { title: "東京河津櫻 5 日" }));
  assert.ok(tripMatchesTheme(blossom, { title: "韓國賞櫻慶州 5 日" }));
  assert.ok(!tripMatchesTheme(blossom, { title: "北海道芝櫻花海 6 日" }), "芝櫻花海 只是剛好有「櫻花」兩個字");
  assert.ok(!tripMatchesTheme(blossom, { title: "立山黑部雪壁+芝櫻紫藤雙溫泉六日" }));
  assert.ok(!tripMatchesTheme(blossom, { title: "九州櫻島火山 5 日" }));
  assert.ok(tripMatchesTheme(blossom, { title: "東北賞櫻與芝櫻 6 日" }), "同時有賞櫻的仍然算");
  const leaves = findTheme("autumn-leaves");
  assert.ok(leaves && leaves.kind === "trips");
  assert.ok(tripMatchesTheme(leaves, { title: "京都紅葉 5 日" }) && tripMatchesTheme(leaves, { title: "雪嶽山賞楓 5 日" }));
});

test("trip themes are indexed and linked only with enough trips; service themes always", () => {
  const aurora = findTheme("aurora");
  const corporate = findTheme("corporate-travel");
  const few = [trip("a", "芬蘭極光 8 日"), trip("b", "東京 5 日")];
  const many = Array.from({ length: minThemeTrips }, (_, index) => trip(`a${index}`, `芬蘭極光玻璃屋 ${index + 8} 日`));
  assert.deepEqual(themeTrips(aurora, few).map((t) => t.id), ["a"]);
  assert.deepEqual(themeTrips(corporate, many), []);
  assert.equal(themeIndexable(aurora, few), false);
  assert.equal(themeIndexable(aurora, many), true);
  assert.equal(themeIndexable(corporate, []), true);
  assert.deepEqual(tripThemes(few[0], few), [], "主題頁沒收錄就不從行程頁連過去");
  assert.deepEqual(tripThemes(many[0], many).map((theme) => theme.slug), ["aurora"]);
});

test("trip-list FAQs only state what the trips show", () => {
  const trips = [trip("a", "芬蘭極光 8 日", { days: "8日" }), trip("b", "冰島極光 10 日", { days: "10日" })];
  const faqs = tripListFaqs("極光", trips, ["2027年1月", "2027年2月"]);
  assert.ok(faqs.some((faq) => faq.question.includes("極光") && faq.answer.includes("2027年1月")));
  assert.ok(faqs.every((faq) => faq.question && faq.answer));
});

test("theme pages are wired into the site: index, footer, sitemap, llms.txt, contact and inquiry stats", async () => {
  const read = (path) => readFile(new URL(path, import.meta.url), "utf8");
  const [themePage, indexPage, footer, sitemap, llms, contact, about, tripPage] = await Promise.all([
    read("../app/themes/[slug]/page.tsx"),
    read("../app/themes/page.tsx"),
    read("../app/components/SiteFooter.tsx"),
    read("../app/sitemap.ts"),
    read("../app/llms.txt/route.ts"),
    read("../app/contact/page.tsx"),
    read("../app/about/page.tsx"),
    read("../app/trips/[slug]/page.tsx"),
  ]);
  assert.match(themePage, /robots: \{ index: false, follow: true \}/);
  assert.match(themePage, /\/contact\?theme=/);
  assert.match(indexPage, /themeIndexable/);
  assert.match(footer, /href="\/themes"/);
  assert.match(sitemap, /themeIndexable/);
  assert.match(llms, /\/themes/);
  assert.match(contact, /params\.theme/);
  assert.match(about, /\/themes\/corporate-travel/);
  assert.match(tripPage, /tripThemes/);
});
