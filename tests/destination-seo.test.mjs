import assert from "node:assert/strict";
import test from "node:test";
import { tripDestinations } from "../lib/destinations.ts";
import { destinationSeoDescription, destinationSeoTitle, regionSeoDescription, regionSeoTitle } from "../lib/destination-seo.ts";

const today = Date.UTC(2026, 11, 23);
const brand = "找到了旅行社";
let count = 0;
const trip = (badge, region, ...departures) => ({
  id: `t${(count += 1)}`, title: `${region}行程`, badge, region, days: "5日", price: "價格洽詢", summary: "", image: "", featured: false, plans: [],
  departures: departures.map(([date, price, note = ""], index) => ({ id: String(index), date, price, note })),
});
const destination = (...trips) => tripDestinations(trips, today)[0];
const regionOf = (item, slug) => item.regionPages.find((region) => region.slug === slug);

test("destination titles say 跟團 and list the places with the most trips first", () => {
  const dated = ["2027/01/15", "19,900"];
  const japan = destination(
    trip("日本", "北海道"), trip("日本", "東京", dated), trip("日本", "東京"), trip("日本", "九州"), trip("日本", "九州"), trip("日本", "九州"), trip("日本", "名古屋・北陸"),
  );
  assert.equal(destinationSeoTitle(japan), "日本跟團旅遊｜九州、東京、北海道 團費與出發日期");
  assert.ok(destinationSeoTitle(japan).length <= 24);
  // 沒有團期就不能說有出發日期；「越南全覽」不重複寫越南；地名後面的英文拿掉。
  assert.equal(destinationSeoTitle(destination(trip("越南", "越南全覽"), trip("越南", "富國島"))), "越南跟團旅遊｜富國島 行程與報價");
  assert.equal(destinationSeoTitle(destination(trip("東歐", "布拉格 Prague"))), "東歐跟團旅遊｜布拉格 行程與報價");
  assert.equal(destinationSeoTitle(destination(trip("韓國", "韓國"))), "韓國跟團旅遊 行程與報價");
});

test("cruise pages never promise a guided tour", () => {
  const cruises = destination(...Array.from({ length: 3 }, () => trip("郵輪", "基隆出發郵輪", ["2027/01/09", "24,900"])));
  assert.equal(destinationSeoTitle(cruises), "郵輪行程｜基隆出發郵輪 團費與出發日期");
  assert.equal(regionSeoTitle(regionOf(cruises, "keelung")), "基隆出發郵輪行程｜3 個行程、團費與出發日期");
  for (const text of [destinationSeoDescription(cruises, brand, today), regionSeoDescription(regionOf(cruises, "keelung"), brand, today)]) assert.doesNotMatch(text, /跟團/);
});

test("region titles name the country only where the place alone is ambiguous", () => {
  const japan = destination(trip("日本", "東北"), trip("日本", "北海道", ["2027/01/15", "30,900"]));
  assert.equal(regionSeoTitle(regionOf(japan, "tohoku")), "日本東北跟團旅遊｜1 個行程與報價");
  assert.equal(regionSeoTitle(regionOf(japan, "hokkaido")), "北海道跟團旅遊｜1 個行程、團費與出發日期");
  // 頁面上看得到的標題維持原樣。
  assert.equal(regionOf(japan, "tohoku").title, "東北旅遊行程");
});

test("descriptions lead with the lowest bookable price and the nearest bookable date", () => {
  const korea = destination(
    trip("韓國", "首爾", ["2026/12/01", "5,900"], ["2026/12/30", "9,900", "額滿"], ["2027/01/20(亞航)", "15,900"]),
    trip("韓國", "釜山", ["2027/01/07", "17,900", "即將額滿"]),
    trip("韓國", "濟州"),
  );
  assert.equal(
    destinationSeoDescription(korea, brand, today),
    "每人 NT$15,900 起，最近可報名 2027/01/07。找到了旅行社共有 3 個韓國行程，2 個已公布出發日期，涵蓋首爾、釜山、濟州。名額與完整團費可直接 LINE 問 Yui。",
  );
  assert.match(regionSeoDescription(regionOf(korea, "seoul"), brand, today), /^每人 NT\$15,900 起，最近可報名 2027\/01\/20。找到了旅行社共有 1 個首爾行程，1 個已公布出發日期。首爾是韓國的/);
  assert.match(regionSeoDescription(regionOf(korea, "jeju"), brand, today), /^出發日期與團費，依想去的月份與人數回覆。/);
  const full = destinationSeoDescription(destination(trip("韓國", "首爾", ["2026/12/30", "9,900", "額滿"])), brand, today);
  assert.match(full, /^目前公布的出發日皆已額滿/);
  assert.doesNotMatch(full, /NT\$|可報名/);
  assert.ok(regionSeoDescription(regionOf(korea, "seoul"), brand, today).length <= 160);
});
