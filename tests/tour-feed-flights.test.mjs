import assert from "node:assert/strict";
import test from "node:test";
import { parseTourFeed } from "../lib/tour-feed-parse.ts";
import { buildFeedProducts, matchTrips } from "../lib/tour-feed-match.ts";
import { departuresForPlans } from "../lib/tour-feed-overlay.ts";
import { planFlights } from "../lib/plan-window.ts";

// 仿照業務提供的動態檔截圖（2026/12）：芬蘭極光 15 天、荷比法、北疆。利潤、人數等欄位是虛構的。
const finland = `~L2
■****芬  蘭****▆▆▆▆▆▆▆▆▆▆
    ●團  型●
 ˙極  光：15天  1299-(10.20)=68
 ˙破冰船：15天  1499-(10.20)=70
 ˙玻璃屋：15天  1599-(10.20)=72
■極  光：15天  定*  備註:                機位  餘  人數:
   HEL7HO0104A5船1499  ---(-----房-11)  ＝26  10  １-----------
   HEL7HO0125A5船1599  100(票+80房+ 2)3 ＝35  34  １-----------
   HEL7HO0301A5  1299  ---(-----房-12)  ＝35  30  １-----------
   HEL7HO0312A5  1599★---(玻-35房- 5)  C1＝42 R 1  １---------
   HEL7HO0322A5  1599★---(玻-35房-14)  ＝43  30  １-----------
   HEL7HO0405A5玻1599  ---(-----房-12)  ＝35  30  １-----------
`;

const benelux = `~L2
■****荷比法****▆▆▆▆▆▆▆▆▆▆
    ●團／時●     1/1~~~~6/30     第16人   國航／吉祥
   精  彩：10天  699-(15.30)=76  利潤+184  (--)=去:CA
 ■精  彩：10天  定*  備註:              機位  餘  人數:
   BRU7CA0316A0花739  +40(-----房+40)*  ＝43  42  １-------
   BRU7CA0323A0花739  +40(-----房+40)*  ＝43  42  １-------
 2 BRU7CA0330A0花739  +40(-----房+40)*  ＝43  42  １-------
   BRU7CA0406A0  699  +40(票+ 5房+40)*  ＝43  42  １-------
`;

test("團號前的數字是航班版本，沒寫是 1", () => {
  const [group] = parseTourFeed(benelux, new Date("2026-12-01T00:00:00Z"));
  assert.deepEqual(group.departures.map((d) => [d.code, d.flightNo, d.variant]), [
    ["BRU7CA0316A0", 1, "花"], ["BRU7CA0323A0", 1, "花"], ["BRU7CA0330A0", 2, "花"], ["BRU7CA0406A0", 1, ""],
  ]);
});

test("★ 是同地區其他標記的組合：芬蘭的 ★ 是破冰船＋玻璃屋，沒有標記才是純極光", () => {
  const today = Date.UTC(2026, 11, 1);
  const products = buildFeedProducts([{ name: "１７＊長程Ｂ", groups: parseTourFeed(finland, new Date("2026-12-01T00:00:00Z")) }], today);
  const byName = Object.fromEntries(products.map((p) => [p.name, p.departures.map((d) => d.code.slice(6, 10))]));
  assert.deepEqual(byName, { 破冰船: ["0104", "0125"], 極光: ["0301"], "破冰船+玻璃屋": ["0312", "0322"], 玻璃屋: ["0405"] });

  const trip = (id, title) => ({ id, title, region: "芬蘭", days: "15日", price: "", plans: [{ airline: "吉祥航空", title: "台北出發" }], departures: [] });
  const trips = [trip("aurora", "芬蘭極光15日"), trip("ship", "芬蘭破冰船極光15日"), trip("glass", "芬蘭玻璃屋極光15日"), trip("both", "芬蘭破冰船+玻璃屋極光15日")];
  const matches = Object.fromEntries(matchTrips(trips, products).map((m) => [m.tripId, [m.status, m.candidates[0]?.key.split("｜")[2]]]));
  assert.deepEqual(matches, { aurora: ["auto", "極光"], ship: ["auto", "破冰船"], glass: ["auto", "玻璃屋"], both: ["auto", "破冰船+玻璃屋"] });
});

test("標記沒還原時，組名與標記都在行程名稱裡的優先（精彩x花季荷比法對精彩·花）", () => {
  const products = buildFeedProducts([{ name: "１７＊長程Ｂ", groups: parseTourFeed(benelux, new Date("2026-12-01T00:00:00Z")) }], Date.UTC(2026, 11, 1));
  const trip = (id, title) => ({ id, title, region: "荷比法", days: "10日", price: "", plans: [{ airline: "中國國際航空", title: "台北出發" }], departures: [] });
  const matches = Object.fromEntries(matchTrips([trip("flower", "精彩x花季荷比法10天"), trip("plain", "精彩荷比法10天")], products).map((m) => [m.tripId, m.candidates[0]?.key.split("｜")[2]]));
  assert.deepEqual(matches, { flower: "精彩·花", plain: "精彩" });
});

test("方案寫「方案 n」就只收第 n 號航班的團", () => {
  assert.deepEqual([...planFlights("中國國際航空/台北出發・方案 1、2、4")], [1, 2, 4]);
  assert.equal(planFlights("台北出發"), null);
  const departures = [
    { code: "A", date: "2027/04/01", airline: "CA", from: "", flightNo: 1 },
    { code: "B", date: "2027/04/08", airline: "CA", from: "", flightNo: 2 },
    { code: "C", date: "2027/04/15", airline: "CA", from: "", flightNo: 3 },
    { code: "D", date: "2027/04/22", airline: "CA", from: "" },
  ];
  assert.deepEqual(departuresForPlans([{ airline: "中國國際航空", title: "台北出發・方案 2" }], departures).map((d) => d.code), ["B", "D"]);
  assert.deepEqual(departuresForPlans([{ airline: "中國國際航空", title: "台北出發・方案 1、3" }], departures).map((d) => d.code), ["A", "C", "D"]);
});
