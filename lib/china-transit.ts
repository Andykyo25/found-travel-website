// 經中國大陸轉機的提醒：從每日行程看出轉機地與是否過夜，放在團費旁，讓客人付訂前就知道要備台胞證。
// 不 import 伺服器端模組，前台與後台都能用。

import type { TripDay } from "./site-content";

/** 行程裡常見的大陸轉機城市（含機場別名）→ 顯示用的城市名。港澳不算：台灣旅客過境港澳不需要台胞證。 */
const cityAliases: [RegExp, string][] = [
  [/北京|首都機場|大興/, "北京"],
  [/上海|浦東|虹橋/, "上海"],
  [/廣州|白雲機場/, "廣州"],
  [/深圳/, "深圳"],
  [/成都|天府|雙流/, "成都"],
  [/廈門/, "廈門"],
  [/寧波/, "寧波"],
  [/杭州/, "杭州"],
  [/南京/, "南京"],
  [/西安/, "西安"],
  [/昆明/, "昆明"],
  [/青島/, "青島"],
  [/重慶/, "重慶"],
  [/天津/, "天津"],
  [/武漢/, "武漢"],
  [/長沙/, "長沙"],
  [/福州/, "福州"],
  [/溫州/, "溫州"],
  [/合肥/, "合肥"],
  [/南昌/, "南昌"],
  [/大連/, "大連"],
  [/瀋陽/, "瀋陽"],
  [/鄭州/, "鄭州"],
  [/濟南/, "濟南"],
  [/烏魯木齊/, "烏魯木齊"],
];

/** 大陸的航空公司：方案搭這些航空、行程只寫「轉機點」沒寫城市時，轉機點一定在大陸。 */
const mainlandAirline = /中國國際航空|國航|東方航空|東航|南方航空|南航|吉祥|海南航空|海航|上海航空|上航|廈門航空|廈航|四川航空|川航|深圳航空|深航|山東航空|山航|(?<![A-Z0-9])(?:CA|MU|CZ|HO|HU|FM|MF|3U|ZH|SC)(?![A-Z0-9])/;

const transitWord = /轉機|中轉|過境/;
const onBoard = /機上|溫暖的家|^\s*[-—–]?\s*$/;
const stayWord = /中轉|轉機|機場|過境/;

const citiesIn = (text: string) => cityAliases.filter(([pattern]) => pattern.test(text)).map(([, name]) => name);

export const isMainlandAirline = (airline: string) => mainlandAirline.test(airline);

export type ChinaTransit = {
  /** 轉機城市，依行程出現順序；行程沒寫城市（只靠航空判斷）時是空的。 */
  cities: string[];
  /** 有轉機日沒寫城市：過夜的地方不一定是上面那幾個城市。 */
  unnamed: boolean;
  /** 去程、回程各在大陸住幾晚（夜宿機上不算）。 */
  outboundNights: number;
  returnNights: number;
  outbound: boolean;
  inbound: boolean;
};

/**
 * 每日行程裡「標題或住宿」同時寫了轉機字樣與大陸城市，才算經大陸轉機；只看說明文字容易誤判
 * （「北京烤鴨」「上海風味餐」）。方案搭大陸航空時，只寫「轉機點」的日子也算。
 * 當天住宿寫中轉／機場／過境旅館或寫了那座城市，才算在大陸過夜。前半段算去程、後半段算回程。
 */
export function findChinaTransit(days: Pick<TripDay, "title" | "hotel">[], airlines: string[] = []): ChinaTransit | null {
  const viaMainland = airlines.length > 0 && airlines.every(isMainlandAirline);
  const cities: string[] = [];
  const result: ChinaTransit = { cities, unnamed: false, outboundNights: 0, returnNights: 0, outbound: false, inbound: false };
  days.forEach((day, index) => {
    const head = `${day.title} ${day.hotel}`;
    if (!transitWord.test(head)) return;
    const found = citiesIn(head);
    if (found.length === 0 && !viaMainland) return;
    if (found.length === 0) result.unnamed = true;
    for (const city of found) if (!cities.includes(city)) cities.push(city);
    const outbound = index < days.length / 2;
    if (outbound) result.outbound = true;
    else result.inbound = true;
    const hotel = day.hotel.trim();
    const overnight = !onBoard.test(hotel) && (stayWord.test(hotel) || citiesIn(hotel).length > 0);
    if (overnight && outbound) result.outboundNights += 1;
    else if (overnight) result.returnNights += 1;
  });
  return result.outbound || result.inbound ? result : null;
}

const nightsText = (nights: number) => ["", "一晚", "兩晚", "三晚"][nights] ?? ` ${nights} 晚`;

/** 團費旁的一段提醒文字。 */
export function chinaTransitNotice(transit: ChinaTransit) {
  const where = transit.cities.length ? transit.cities.join("、") : "中國大陸";
  // 沒寫城市的轉機日、或轉機城市不只一個：住哪裡說不準，只說「在轉機地」。
  const stayAt = transit.cities.length === 1 && !transit.unnamed ? transit.cities[0] : "轉機地";
  const legs = transit.outbound && transit.inbound ? "去回程都" : transit.outbound ? "去程" : "回程";
  const { outboundNights: out, returnNights: back } = transit;
  let stay = "";
  if (out && back) stay = out === back ? `，去程、回程各在${stayAt}住${nightsText(out)}` : `，去程住${nightsText(out)}、回程住${nightsText(back)}`;
  else if (out || back) stay = `，${out ? "去程" : "回程"}在${stayAt}住${nightsText(out || back)}`;
  return {
    route: `${legs}經${where}轉機${stay}。`,
    document: "台灣旅客須備有效台胞證（台灣居民來往大陸通行證），沒有或快過期請提早申辦。",
  };
}
