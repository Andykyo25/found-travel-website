// 目的地頁（/destinations/japan）：把同一個「行程分類」的行程列在一個固定網址上。
//
// 首頁的 /?category=日本 也看得到同一批行程，但那是首頁的篩選狀態，canonical 指回首頁，
// 搜尋引擎不會收錄；大部分行程也只能從那裡或 sitemap 被找到。這裡給每個分類一個自己的頁面，
// 行程頁、頁尾都連過來，行程之間才有連結可循。
//
// 分類沿用後台的「行程分類」欄位（trip.badge），不另外維護一份清單。只 import type 與純函式。
import type { Trip } from "@/lib/site-content";
import { bookableDepartures, departureAvailability, priceValue, taipeiTodayTime, upcomingDepartures } from "@/lib/trip-values";
import { matchesRegion, minRegionTrips, primaryRegion, regionDefinitions, regionTitle } from "@/lib/destination-regions";

// 網址用英文代稱；清單裡沒有的分類直接用分類名稱當網址（中文網址一樣能用）。
const slugByCategory: Record<string, string> = {
  日本: "japan",
  韓國: "korea",
  越南: "vietnam",
  泰國: "thailand",
  東南亞: "southeast-asia",
  海島: "islands",
  港澳: "hong-kong-macau",
  歐洲: "europe",
  東歐: "eastern-europe",
  北歐: "northern-europe",
  中歐: "central-europe",
  西歐: "western-europe",
  南歐: "southern-europe",
  中東非洲: "middle-east-africa",
  美洲: "americas",
  美加: "usa-canada",
  紐澳: "australia-new-zealand",
  郵輪: "cruises",
};

export type TripDestination = {
  /** 分類名稱，例如「日本」。 */
  name: string;
  slug: string;
  path: string;
  trips: Trip[];
  /**
   * 依地區分組；有公布團期的行程排在前面。後台地區文字有對應的地區（lib/destination-regions.ts）時
   * 用統一的地區名稱，跨地區的行程放在最先寫到的那一組；page 是這組的地區頁（行程夠多才有）。
   */
  regions: { name: string; trips: Trip[]; page: DestinationRegion | null }[];
  /** 這個目的地底下有行程的地區頁，包含行程太少、不收錄的。 */
  regionPages: DestinationRegion[];
  /** 已公布未來團期的行程數。 */
  datedCount: number;
  /** 未來團期裡最低的團費；沒有可判讀的價格時是 null。 */
  lowestPrice: number | null;
};

/** 地區頁（/destinations/japan/hokkaido）。 */
export type DestinationRegion = {
  name: string;
  slug: string;
  path: string;
  /** 「北海道旅遊行程」。 */
  title: string;
  guide: string | null;
  /** 搜尋結果上的地名，例如「日本東北」；多半和 name 相同。 */
  searchName: string;
  destination: { name: string; slug: string; path: string };
  /** 屬於這個地區的行程（跨地區的行程也算），有公布團期的排在前面。 */
  trips: Trip[];
  datedCount: number;
  lowestPrice: number | null;
  /** 行程夠多：收錄進 sitemap、從其他頁連過來；不夠的頁面仍可開，但不收錄。 */
  indexable: boolean;
};

export function destinationSlug(category: string) {
  return slugByCategory[category] ?? category.trim().replace(/[\s/?#%]+/g, "-");
}

export function destinationPath(category: string) {
  return `/destinations/${destinationSlug(category)}`;
}

/** 「日本旅遊行程」：頁面標題與連結文字共用。 */
export function destinationTitle(name: string) {
  return /旅遊|行程/.test(name) ? name : `${name}旅遊行程`;
}

/**
 * 同一份行程、同一天只算一次：頁面、標題、頁尾和 404 備用頁都要同樣的結果，一頁原本會重算好幾遍。
 * 前台行程沒變時每次拿到的是同一個陣列（site-content.ts 的 forVisitors），所以跨頁也能沿用；結果不可以就地修改。
 */
function oncePerDay<T>(compute: (trips: Trip[], today: number) => T) {
  const results = new WeakMap<Trip[], { today: number; value: T }>();
  return (trips: Trip[], today = taipeiTodayTime()) => {
    const known = results.get(trips);
    if (known?.today === today) return known.value;
    const value = compute(trips, today);
    results.set(trips, { today, value });
    return value;
  };
}

export const tripDestinations = oncePerDay(groupDestinations);

function groupDestinations(trips: Trip[], today: number): TripDestination[] {
  const byCategory = new Map<string, Trip[]>();
  for (const trip of trips) {
    const category = trip.badge?.trim();
    if (!category) continue;
    byCategory.set(category, [...(byCategory.get(category) ?? []), trip]);
  }
  return [...byCategory].map(([name, list]) => {
    const slug = destinationSlug(name);
    const path = destinationPath(name);
    const { ordered, datedCount, lowestPrice } = summarizeTrips(list, today);
    const regionPages = regionDefinitions(slug).flatMap((definition): DestinationRegion[] => {
      const regionTrips = list.filter((trip) => matchesRegion(definition, trip.region));
      if (!regionTrips.length) return [];
      const summary = summarizeTrips(regionTrips, today);
      return [{
        name: definition.name,
        slug: definition.slug,
        path: `${path}/${definition.slug}`,
        title: regionTitle(definition),
        guide: definition.guide ?? null,
        searchName: definition.searchName ?? definition.name,
        destination: { name, slug, path },
        trips: summary.ordered,
        datedCount: summary.datedCount,
        lowestPrice: summary.lowestPrice,
        indexable: regionTrips.length >= minRegionTrips,
      }];
    });
    const pageBySlug = new Map(regionPages.map((page) => [page.slug, page]));
    const regions = new Map<string, { trips: Trip[]; page: DestinationRegion | null }>();
    for (const trip of ordered) {
      const definition = primaryRegion(slug, trip.region);
      const regionName = definition?.name ?? (trip.region.trim() || name);
      const page = definition ? pageBySlug.get(definition.slug) : undefined;
      const group = regions.get(regionName) ?? { trips: [], page: page?.indexable ? page : null };
      group.trips.push(trip);
      regions.set(regionName, group);
    }
    return {
      name,
      slug,
      path,
      trips: ordered,
      regions: [...regions].map(([regionName, group]) => ({ name: regionName, ...group })),
      regionPages,
      datedCount,
      lowestPrice,
    };
  });
}

/** 有公布團期的行程排前面，並算出已公布團期的行程數與最低團費（已出發的團期不算）。 */
export function summarizeTrips(list: Trip[], today?: number) {
  const dated = new Set(list.filter((trip) => upcomingDepartures(trip.departures, today).length > 0));
  const ordered = [...list.filter((trip) => dated.has(trip)), ...list.filter((trip) => !dated.has(trip))];
  const prices = list
    .flatMap((trip) => bookableDepartures(trip.departures, today).map((departure) => priceValue(departure.price)))
    .filter((amount): amount is number => amount !== null && amount > 0);
  return { ordered, datedCount: dated.size, lowestPrice: prices.length ? Math.min(...prices) : null };
}

/** 網址上的代稱（或直接打地區名稱）找到目的地底下的地區頁。 */
export function findDestinationRegion(destination: TripDestination, key: string) {
  const decoded = decodePathSegment(key);
  return destination.regionPages.find((region) => region.slug === decoded) ?? destination.regionPages.find((region) => region.name === decoded);
}

/** 行程所屬地區的地區頁（行程夠多才有）：行程頁的麵包屑與「看全部」連結用。 */
export function tripRegionPage(destinations: TripDestination[], trip: Trip) {
  const destination = destinations.find((item) => item.name === trip.badge?.trim());
  return destination?.regions.find((region) => region.trips.includes(trip))?.page ?? null;
}

/** 網址片段解碼；編碼不完整就照原樣回傳（比對不到會是 404）。 */
export function decodePathSegment(key: string) {
  try {
    return decodeURIComponent(key);
  } catch {
    return key;
  }
}

/** 網址上的代稱（或直接打分類名稱）找到對應的目的地。 */
export function findTripDestination(destinations: TripDestination[], key: string) {
  const decoded = decodePathSegment(key);
  return destinations.find((destination) => destination.slug === decoded) ?? destinations.find((destination) => destination.name === decoded);
}

/** 頁面開頭的介紹，也拿來當搜尋結果的描述：只寫資料算得出來的事實。 */
export function destinationIntro(destination: TripDestination) {
  const { name, trips, regions } = destination;
  const places = regions.map((region) => region.name).filter((region) => region !== name);
  const coverage = places.length > 1 ? `，涵蓋${places.slice(0, 6).join("、")}${places.length > 6 ? "等地" : ""}` : "";
  return `找到了旅行社目前有 ${trips.length} 個${name}行程${coverage}。${datedSentence(destination)}。`;
}

/** 地區頁開頭的介紹：一樣只寫資料算得出來的事實。 */
export function regionIntro(region: DestinationRegion) {
  return `找到了旅行社目前有 ${region.trips.length} 個${region.name}行程。${datedSentence(region)}。`;
}

/** 「其中 2 個已公布出發日期，團費 NT$19,900 起；其餘行程的團期與報價可直接問 Yui」。 */
export function datedSentence({ trips, datedCount, lowestPrice }: { trips: Trip[]; datedCount: number; lowestPrice: number | null }) {
  const dated =
    datedCount > 0
      ? `${datedCount === trips.length ? "全部" : `其中 ${datedCount} 個`}已公布出發日期${lowestPrice ? `，團費 NT$${lowestPrice.toLocaleString("en-US")} 起` : ""}`
      : "";
  const enquiry = datedCount < trips.length ? `${datedCount > 0 ? "其餘" : ""}行程的團期與報價可直接問 Yui` : "";
  return [dated, enquiry].filter(Boolean).join("；");
}

/**
 * 找不到頁面時推薦的行程：只挑還能報名的，每個分類最多一個（可報名日期最多的那個），
 * 讓不同目的地都看得到；日期最多的分類排前面。
 */
export function suggestedTrips(trips: Trip[], limit = 6, today?: number) {
  return mostBookableTrips(trips, today).slice(0, limit);
}

const mostBookableTrips = oncePerDay((trips, today) => {
  const best = new Map<string, { trip: Trip; open: number }>();
  for (const trip of trips) {
    const category = trip.badge?.trim();
    const open = upcomingDepartures(trip.departures, today).filter((item) => departureAvailability(item.note) !== "full").length;
    if (category && open > (best.get(category)?.open ?? 0)) best.set(category, { trip, open });
  }
  return [...best.values()].sort((a, b) => b.open - a.open).map((item) => item.trip);
});

/**
 * 行程頁底下的「同地區其他行程」：先找同一個地區，不夠再補同分類的，
 * 讓每個行程頁都連得到幾個相近的行程。
 */
export function relatedTrips(trips: Trip[], trip: Trip, limit = 6) {
  const others = trips.filter((item) => item.id !== trip.id);
  const sameRegion = others.filter((item) => item.region === trip.region);
  const sameCategory = others.filter((item) => item.badge && item.badge === trip.badge && item.region !== trip.region);
  return [...sameRegion, ...sameCategory].slice(0, limit);
}
