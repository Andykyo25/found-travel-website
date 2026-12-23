// 目的地頁（/destinations/japan）與地區頁（/destinations/japan/hokkaido）在搜尋結果上的標題與描述。
//
// 和行程頁（trip-seo.ts）同一個想法：客人搜的是「日本 跟團」「北海道 跟團」，手機上又只看得到前面幾十個字，
// 所以標題寫「跟團」與團費，描述先寫價格與最近的出發日。頁面上看得到的標題（destinationTitle）不受影響。
// 數字全部由行程資料算出來。
import type { Trip } from "@/lib/site-content";
import type { DestinationRegion, TripDestination } from "@/lib/destinations";
import { truncateText } from "@/lib/page-metadata";
import { departureAvailability, formatDepartureDate, priceValue, upcomingDepartures } from "@/lib/trip-values";

/** 標題（不含「｜找到了旅行社」）超過大約這個長度，搜尋結果就會截掉後面。 */
const maxTitleLength = 24;

/** 「日本」→「日本跟團旅遊」。郵輪多半是自主遊，不能寫跟團。 */
function searchTitle(name: string) {
  return name.endsWith("郵輪") ? `${name}行程` : `${name}跟團旅遊`;
}

const tail = (datedCount: number) => (datedCount > 0 ? " 團費與出發日期" : " 行程與報價");

export function destinationSeoTitle(destination: TripDestination) {
  const head = searchTitle(destination.name);
  const end = tail(destination.datedCount);
  const isCruise = destination.name.endsWith("郵輪");
  // 行程多的地區先寫；放不下的跳過。已經含有目的地名稱的（「北歐四國」「越南全覽」）不重複寫，後面的英文也拿掉。
  const places: string[] = [];
  for (const region of [...destination.regions].sort((a, b) => b.trips.length - a.trips.length)) {
    const place = region.name.replace(/\s+[A-Za-z][A-Za-z\s]*$/, "");
    if (place.includes(destination.name) && !isCruise) continue;
    if (`${head}｜${[...places, place].join("、")}${end}`.length <= maxTitleLength) places.push(place);
  }
  return `${head}${places.length > 0 ? `｜${places.join("、")}` : ""}${end}`;
}

export function regionSeoTitle(region: DestinationRegion) {
  return `${searchTitle(region.searchName)}｜${region.trips.length} 個行程${region.datedCount > 0 ? "、團費與出發日期" : "與報價"}`;
}

/** 「每人 NT$30,900 起，最近可報名 2027/01/10。」：額滿的團不算。 */
function bookingSentence(trips: Trip[], today?: number) {
  const upcoming = upcomingDepartures(trips.flatMap((trip) => trip.departures), today);
  if (upcoming.length === 0) return "出發日期與團費，依想去的月份與人數回覆。";
  const open = upcoming.filter((departure) => departureAvailability(departure.note) !== "full");
  if (open.length === 0) return "目前公布的出發日皆已額滿，可排候補或詢問加開。";
  const prices = open.map((departure) => priceValue(departure.price)).filter((amount): amount is number => amount !== null && amount > 0);
  // 日期後面括號裡的航空與出發地（「2027/01/10(亞航)」）不放。
  const next = formatDepartureDate(open[0].date).slice(0, 10);
  return `${prices.length > 0 ? `每人 NT$${Math.min(...prices).toLocaleString("en-US")} 起，` : ""}最近可報名 ${next}。`;
}

const datedText = (datedCount: number) => (datedCount > 0 ? `，${datedCount} 個已公布出發日期` : "");

export function destinationSeoDescription(destination: TripDestination, brandName: string, today?: number) {
  const places = destination.regions.map((region) => region.name).filter((name) => name !== destination.name);
  const coverage = places.length > 1 ? `，涵蓋${places.slice(0, 6).join("、")}${places.length > 6 ? "等地" : ""}` : "";
  return truncateText(
    `${bookingSentence(destination.trips, today)}${brandName}共有 ${destination.trips.length} 個${destination.name}行程${datedText(destination.datedCount)}${coverage}。名額與完整團費可直接 LINE 問 Yui。`,
    160,
  );
}

export function regionSeoDescription(region: DestinationRegion, brandName: string, today?: number) {
  return truncateText(
    `${bookingSentence(region.trips, today)}${brandName}共有 ${region.trips.length} 個${region.searchName}行程${datedText(region.datedCount)}。${region.guide ?? "名額與完整團費可直接 LINE 問 Yui。"}`,
    160,
  );
}
