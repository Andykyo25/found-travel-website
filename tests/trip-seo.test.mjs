import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { suggestedTrips } from "../lib/destinations.ts";
import { tripFacts } from "../lib/trip-facts.ts";
import { tripSeoDescription, tripSeoTitle } from "../lib/trip-seo.ts";
import { daysLabel } from "../lib/trip-values.ts";

const today = Date.UTC(2026, 11, 23);
const company = { brandName: "找到了旅行社", companyName: "", businessLicense: "" };
const trip = (title, badge, region, days = "5日", patch = {}) => ({ id: title, title, badge, region, days, price: "價格洽詢", plans: [], departures: [], ...patch });
const describe = (item) => tripSeoDescription(item, tripFacts(item, company, today), company.brandName);

test("trip titles add the place customers search for, without repeating it", () => {
  const cases = [
    [trip("釜慶邱五日", "韓國", "釜山"), "釜慶邱五日｜韓國釜山跟團 出發日期與團費"],
    [trip("首爾超殺特惠五日", "韓國", "首爾"), "首爾超殺特惠五日｜韓國跟團 出發日期與團費"],
    [trip("藏王樹冰x銀山溫泉5日", "日本", "日本的山形縣"), "藏王樹冰x銀山溫泉5日｜日本山形縣跟團"],
    [trip("精彩奧捷15日", "中歐", "奧地利・捷克"), "精彩奧捷15日｜奧地利捷克跟團 出發日期與團費"],
    [trip("北中南越全覽9日", "越南", "越南全覽"), "北中南越全覽9日｜越南跟團 出發日期與團費"],
    [trip("精彩胡志明6日", "越南", "胡志明市"), "精彩胡志明6日｜越南跟團 出發日期與團費"],
    [trip("豪華直飛奧捷10日 星宇布拉格", "東歐", "布拉格 Prague"), "豪華直飛奧捷10日 星宇布拉格｜東歐跟團"],
    // 分類本身不是客人會搜的地名（海島、中東非洲）：不硬塞。
    [trip("歡樂帛琉五日", "海島", "帛琉"), "歡樂帛琉五日跟團 出發日期與團費"],
  ];
  for (const [item, expected] of cases) assert.equal(tripSeoTitle(item, true), expected);
});

test("titles never promise a guided tour or dates the trip does not have", () => {
  assert.equal(tripSeoTitle(trip("濟州機+酒五日", "韓國", "濟州"), false), "濟州機+酒五日｜韓國旅遊 行程與報價");
  assert.equal(tripSeoTitle(trip("沖繩機加酒四日", "日本", "沖繩"), false), "沖繩機加酒四日｜日本旅遊 行程與報價");
  assert.equal(tripSeoTitle(trip("MSC榮耀號 沖繩自主遊4天", "郵輪", "基隆出發郵輪"), false), "MSC榮耀號 沖繩自主遊4天｜基隆出發郵輪");
  assert.doesNotMatch(tripSeoTitle(trip("豪華檳城5日", "東南亞", "檳城"), false), /出發日期|團費/);
});

test("descriptions lead with the price and the next bookable date", () => {
  const dated = trip("釜慶邱五日", "韓國", "釜山", "5日", {
    plans: [{ airline: "酷航" }],
    departures: [
      { id: "past", date: "2026/12/01", price: "9,900" },
      { id: "full", date: "2026/12/30", price: "15,900", note: "額滿" },
      { id: "open", date: "2027/01/15", price: "19,900" },
    ],
  });
  assert.equal(
    describe(dated),
    "每人 NT$19,900 起，最近可報名 2027/01/15，目前 1 個出發日可選。「釜慶邱五日」是找到了旅行社的釜山 5日跟團行程，搭乘酷航。名額與完整團費可直接 LINE 問 Yui。",
  );
  const full = describe({ ...dated, departures: dated.departures.slice(0, 2) });
  assert.match(full, /^目前公布的出發日皆已額滿/);
  assert.doesNotMatch(full, /可報名|NT\$/);
  assert.match(describe(trip("豪華檳城5日", "東南亞", "檳城")), /^出發日期與團費，依想去的月份與人數回覆。/);
  assert.doesNotMatch(describe(trip("濟州機+酒五日", "韓國", "濟州")), /跟團/);
  assert.ok(describe({ ...dated, title: "長".repeat(200) }).length <= 160);
});

test("a bare number of days gets its unit", () => {
  assert.equal(daysLabel("5"), "5日");
  assert.equal(daysLabel(" 5 "), "5日");
  for (const kept of ["5日", "6天4夜", ""]) assert.equal(daysLabel(kept), kept);
});

test("the 404 page suggests one bookable trip per destination", async () => {
  const on = (...dates) => ({ departures: dates.map(([date, note], i) => ({ id: String(i), date, price: "10,000", note })) });
  const trips = [
    trip("jp-one", "日本", "東京", "5日", on(["2027/01/01"])),
    trip("jp-three", "日本", "大阪", "5日", on(["2027/01/01"], ["2027/01/08"], ["2027/01/15"])),
    trip("kr-two", "韓國", "首爾", "5日", on(["2027/01/01"], ["2027/01/08"], ["2027/02/01", "額滿"])),
    trip("vn-full", "越南", "峴港", "5日", on(["2027/01/01", "額滿"])),
    trip("th-past", "泰國", "曼谷", "5日", on(["2026/01/01"])),
    trip("undated", "北歐", "冰島"),
  ];
  assert.deepEqual(suggestedTrips(trips, 6, today).map((item) => item.id), ["jp-three", "kr-two"]);
  assert.deepEqual(suggestedTrips(trips, 1, today).map((item) => item.id), ["jp-three"]);
  const page = await readFile(new URL("../app/not-found.tsx", import.meta.url), "utf8");
  // 讀不到發布內容時不能推薦範例行程；行程一律來自前台內容（已拿掉下架行程）。
  assert.match(page, /published \? suggestedTrips\(published\.trips\) : \[\]/);
  assert.match(page, /href=\{content\.lineUrl\}/);
});
