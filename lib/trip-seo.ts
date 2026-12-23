// 行程頁在搜尋結果上的標題與描述。
//
// 行程名稱常是業務內部的簡稱（「釜慶邱五日」「雙城馬新6天4夜」），客人搜的卻是「釜山 跟團」「韓國 旅行團」。
// 標題在名稱後面補上國家、地區與「跟團」；描述把價格與最近的出發日放在最前面，
// 因為手機的搜尋結果只看得到前面幾十個字。全部由行程資料算出來，不另外編內容。
import type { Trip } from "./site-content";
import { truncateText } from "./page-metadata";
import type { TripFacts } from "./trip-facts";

type SeoTrip = Pick<Trip, "title" | "badge" | "region" | "days">;

/** 放在「跟團」前面讀得通的行程分類；「海島」「郵輪」「美洲」這類改用地區。 */
const countries = new Set(["日本", "韓國", "越南", "泰國", "港澳"]);
/** 涵蓋好幾國的分類：地區寫得出國名時用國名，「奧地利捷克跟團」比「中歐奧地利跟團」自然。 */
const wideAreas = new Set(["東南亞", "東歐", "北歐", "中歐", "西歐", "南歐", "紐澳"]);

/** 機＋酒、自由行、郵輪自助這類沒有全程領隊帶團的行程，不能寫「跟團」。 */
const notEscorted = /機\s*[+＋x加]\s*酒|自由行|自助|自主/;

/** 標題（含「｜找到了旅行社」）超過大約 30 個字，搜尋結果就會截掉後面。 */
const maxTitleLength = 24;

/** 「釜山・首爾」「布拉格 Prague」拆成可以單獨比對的地名。 */
function regionNames(region: string) {
  return region
    .split(/[・、，,／/+＋\s]+/u)
    .map((name) => name.replace(/^日本的/, "").replace(/(?:全覽|半島|市)$/, ""))
    .filter((name) => /^\p{Script=Han}{2,6}$/u.test(name));
}

/** 名稱裡還沒寫到的國家與地區，例如「釜慶邱五日」→「韓國釜山」、「精彩釜山五日」→「韓國」；都寫到了就是空字串。 */
export function tripSearchPlace(trip: SeoTrip) {
  const category = trip.badge?.trim() ?? "";
  const names = regionNames(trip.region);
  const region = names.some((name) => trip.title.includes(name)) ? "" : names.slice(0, 2).join("");
  const area = countries.has(category) || (wideAreas.has(category) && !region) ? category : "";
  return `${trip.title.includes(area) || region.includes(area) ? "" : area}${region}`;
}

/** 不含「｜找到了旅行社」的標題；dated 是有沒有公布未來的團期。 */
export function tripSeoTitle(trip: SeoTrip, dated: boolean) {
  const escorted = !notEscorted.test(trip.title);
  const place = tripSearchPlace(trip);
  const kind = escorted ? "跟團" : place && !place.endsWith("郵輪") ? "旅遊" : "";
  const head = `${trip.title}${place ? "｜" : ""}${place}${kind}`;
  // 沒有團期的行程不能說有「出發日期」。
  const full = `${head} ${dated ? "出發日期與團費" : "行程與報價"}`;
  return full.length <= maxTitleLength ? full : head;
}

export function tripSeoDescription(trip: SeoTrip, { stats }: Pick<TripFacts, "stats">, brandName: string) {
  const { priceText, next, upcomingCount, openCount, airlines } = stats;
  const opening =
    openCount > 0
      ? `${priceText ? `${priceText}，` : ""}最近可報名 ${next}，目前 ${openCount} 個出發日可選。`
      : upcomingCount > 0
        ? "目前公布的出發日皆已額滿，可排候補或詢問加開。"
        : priceText
          ? `參考團費${priceText}，出發日期依想去的月份詢問。`
          : "出發日期與團費，依想去的月份與人數回覆。";
  const kind = notEscorted.test(trip.title) ? "行程" : "跟團行程";
  const flies = airlines.length > 0 ? `，搭乘${airlines.join("、")}` : "";
  return truncateText(
    `${opening}「${trip.title}」是${brandName}的${[trip.region, trip.days].filter(Boolean).join(" ")}${kind}${flies}。名額與完整團費可直接 LINE 問 Yui。`,
    160,
  );
}
