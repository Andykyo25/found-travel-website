// 首頁行程篩選。全部欄位都是從現有的行程資料推導出來的，
// 沒有另外新增後台欄位。這個檔案不可加 "server-only"，
// 前台的篩選列（client component）會 import 價格級距。
//
// 型別用 import type，編譯後會被完全移除，
// 所以不會把 server-only 的 site-content 帶進瀏覽器。
import type { Trip } from "@/lib/site-content";
import { plansForDeparture } from "@/lib/trip-plans";
import {
  parseDepartureDate,
  taipeiTodayTime,
  upcomingDepartures,
  priceValue,
  formatDepartureDate,
  tripPath,
} from "@/lib/trip-values";
export { parseDepartureDate, taipeiTodayTime } from "@/lib/trip-values";

export type TripFilters = {
  month: string;
  budget: string;
  category: string;
  region?: string;
  keyword?: string;
};

export const emptyTripFilters: TripFilters = {
  month: "",
  budget: "",
  category: "",
};

export type BudgetBucket = {
  id: string;
  label: string;
  min: number;
  max: number;
};

export const budgetBuckets: BudgetBucket[] = [
  { id: "b1", label: "未滿 NT$30,000", min: 0, max: 30000 },
  { id: "b2", label: "NT$30,000–49,999", min: 30000, max: 50000 },
  { id: "b3", label: "NT$50,000–79,999", min: 50000, max: 80000 },
  {
    id: "b4",
    label: "NT$80,000 以上",
    min: 80000,
    max: Number.POSITIVE_INFINITY,
  },
];

export type MonthOption = {
  id: string;
  label: string;
};

// 價格與航空、連假等備註分開解析。
export function tripPriceValue(trip: Trip) {
  return priceValue(trip.price);
}

// 出發日期格式由後台自動整理成 2026/04/02，
// 這裡仍容許其他分隔符號，抓不到年月的就略過。
export function departureMonthIds(trip: Trip) {
  const months = new Set<string>();
  for (const departure of upcomingDepartures(trip.departures)) {
    const parsed = parseDepartureDate(departure.date)!;
    months.add(`${parsed.year}-${String(parsed.month).padStart(2, "0")}`);
  }
  return months;
}

export function monthOptions(trips: Trip[]): MonthOption[] {
  const ids = new Set<string>();
  for (const trip of trips) {
    for (const id of departureMonthIds(trip)) ids.add(id);
  }

  return [...ids].sort().map((id) => {
    const [year, month] = id.split("-");
    return { id, label: `${year} 年 ${Number(month)} 月` };
  });
}

export function categoryOptions(trips: Trip[]) {
  const categories: string[] = [];
  for (const trip of trips) {
    if (trip.badge && !categories.includes(trip.badge)) {
      categories.push(trip.badge);
    }
  }
  return categories;
}

/**
 * 每個目的地（trip.region）屬於哪些分類（trip.badge）。
 * 首頁有兩個地方能選地區：上方的「目的地」下拉和下方的分類頁籤，
 * 兩者必須一致，否則像「沙巴」配「美洲」會篩出 0 個行程。
 */
export function regionCategories(trips: Pick<Trip, "region" | "badge">[]) {
  const map: Record<string, string[]> = {};
  for (const trip of trips) {
    if (!trip.region) continue;
    const list = (map[trip.region] ??= []);
    if (trip.badge && !list.includes(trip.badge)) list.push(trip.badge);
  }
  return map;
}

/** 切換分類頁籤時：目的地不屬於新分類就清掉，避免組合出 0 個行程。 */
export function withTripCategory(
  filters: TripFilters,
  category: string,
  map: Record<string, string[]>,
): TripFilters {
  const region = filters.region ?? "";
  const keep = !category || !region || (map[region] ?? []).includes(category);
  return { ...filters, category, region: keep ? region : "" };
}

/**
 * 從下拉選目的地時：目的地不屬於目前的分類，就把分類換成該目的地的分類
 * （只有一個分類時），否則回到「全部」。
 */
export function withTripRegion(
  filters: TripFilters,
  region: string,
  map: Record<string, string[]>,
): TripFilters {
  const categories = region ? (map[region] ?? []) : [];
  if (!region || !filters.category || categories.includes(filters.category)) {
    return { ...filters, region };
  }
  return { ...filters, region, category: categories.length === 1 ? categories[0] : "" };
}

export function nextDepartureLabel(trip: Trip) {
  const departures = upcomingDepartures(trip.departures);
  if (!departures.length) return "團期洽詢";
  return `${formatDepartureDate(departures[0].date)} 起・${departures.length} 個團期`;
}

export function readTripFilters(
  params: Record<string, string | string[] | undefined>,
): TripFilters {
  const read = (key: string) => {
    const value = params[key];
    const raw = Array.isArray(value) ? value[0] : value;
    return typeof raw === "string" ? raw.slice(0, 60) : "";
  };

  return {
    month: read("month"),
    budget: read("budget"),
    category: read("category"),
    region: read("region"),
    keyword: read("q").trim(),
  };
}

function normalizeSearch(value: string) {
  return value.normalize("NFKC").toLowerCase().replaceAll("臺", "台");
}

// Shared aliases, not per-product tags. Country expansion uses destination
// fields only, so an airline name never classifies a trip's destination.
const destinationAliases = [
  { terms: ["日本", "japan"], places: /日本|japan|tokyo|hakone|hokkaido|tohoku|東京|箱根|北海道|大阪|京都|九州|沖繩|沖縄|名古屋/ },
  { terms: ["東北", "tohoku"], places: /東北|tohoku/ },
  { terms: ["東京", "tokyo"], places: /東京|tokyo/ },
  { terms: ["箱根", "hakone"], places: /箱根|hakone/ },
  { terms: ["北海道", "hokkaido"], places: /北海道|hokkaido/ },
  { terms: ["峇里島", "巴厘島", "bali"], places: /峇里島|巴厘島|bali/ },
];

export function matchesTripKeyword(trip: Trip, keyword: string) {
  const terms = normalizeSearch(keyword.trim().slice(0, 60)).split(/\s+/).filter(Boolean);
  if (!terms.length) return true;
  const location = normalizeSearch([trip.region, trip.title].filter(Boolean).join(" "));
  const aliases = destinationAliases.filter(a => a.places.test(location)).flatMap(a => a.terms);
  const content = normalizeSearch([
    trip.title, trip.region, trip.summary, trip.badge, trip.days,
    ...(trip.plans ?? []).filter(p => p.documentUrl).flatMap(p => [p.airline, p.title, p.summary, p.flight, p.accommodation]),
    ...(trip.departures ?? []).map(d => d.note), ...aliases,
  ].filter(Boolean).join(" "));
  return terms.every(term => content.includes(term));
}

export function filterTrips(trips: Trip[], filters: TripFilters) {
  const bucket = budgetBuckets.find((option) => option.id === filters.budget);

  return trips.filter((trip) => {
    if (filters.category && trip.badge !== filters.category) return false;
    if (filters.region && trip.region !== filters.region) return false;
    if (!matchesTripKeyword(trip, filters.keyword ?? "")) return false;

    if (filters.month && !departureMonthIds(trip).has(filters.month)) {
      return false;
    }

    if (bucket) {
      const applicable = upcomingDepartures(trip.departures).filter(
        (departure) => {
          const parsed = parseDepartureDate(departure.date)!;
          return (
            !filters.month ||
            `${parsed.year}-${String(parsed.month).padStart(2, "0")}` ===
              filters.month
          );
        },
      );
      const prices =
        trip.departures.length > 0
          ? applicable.map((departure) =>
              priceValue(departure.price || trip.price),
            )
          : [tripPriceValue(trip)];
      if (
        !prices.some(
          (price) =>
            price !== null && price >= bucket.min && price < bucket.max,
        )
      )
        return false;
    }

    return true;
  });
}

// ---------- 全站團期總表 ----------

export type DepartureRow = {
  tripId: string;
  /** 行程頁網址（有代稱用代稱）。 */
  tripPath: string;
  tripTitle: string;
  region: string;
  days: string;
  badge: string;
  documentUrl: string;
  planCount: number;
  departureId: string;
  /** 團期備註原文（「額滿」「即將額滿」等），用 departureAvailability 判斷狀態。 */
  note: string;
  details: string;
  date: string;
  price: string;
  monthId: string;
  // UTC 毫秒；日期看不懂時給 Infinity，排序時自然落在最後面。
  time: number;
};

export function departureRows(trips: Trip[]): DepartureRow[] {
  const rows: DepartureRow[] = [];

  for (const trip of trips) {
    for (const departure of trip.departures) {
      const parsed = parseDepartureDate(departure.date);
      const plans = plansForDeparture(trip.plans, departure.id);
      rows.push({
        tripId: trip.id,
        tripPath: tripPath(trip),
        tripTitle: trip.title,
        region: trip.region,
        days: trip.days,
        badge: trip.badge,
        documentUrl: plans.length === 1 ? plans[0].documentUrl : "",
        planCount: plans.length,
        departureId: departure.id,
        note: departure.note ?? "",
        details: [
          departure.note,
          ...plans.map((plan) => `${plan.airline}・${plan.title}`),
        ]
          .filter(Boolean)
          .join(" / "),
        date: departure.date,
        price: departure.price,
        monthId: parsed
          ? `${parsed.year}-${String(parsed.month).padStart(2, "0")}`
          : "",
        time: parsed ? parsed.time : Number.POSITIVE_INFINITY,
      });
    }
  }

  return rows.sort((left, right) => left.time - right.time);
}

// 公開列表排除已出發和無法辨識的日期；原始資料留在後台供業務修正。
export function upcomingDepartureRows(rows: DepartureRow[]) {
  const today = taipeiTodayTime();
  return rows.filter((row) => Number.isFinite(row.time) && row.time >= today);
}

export type DepartureMonthOption = {
  id: string;
  label: string;
  shortLabel: string;
  count: number;
};

export function departureMonthOptions(
  rows: DepartureRow[],
): DepartureMonthOption[] {
  const counts = new Map<string, number>();
  for (const row of rows) {
    if (!row.monthId) continue;
    counts.set(row.monthId, (counts.get(row.monthId) ?? 0) + 1);
  }

  return [...counts.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([id, count]) => {
      const [year, month] = id.split("-");
      return {
        id,
        label: `${year} 年 ${Number(month)} 月`,
        shortLabel: `${year}/${Number(month)}`,
        count,
      };
    });
}

export function groupDeparturesByMonth(rows: DepartureRow[]) {
  const groups: Array<{ id: string; label: string; rows: DepartureRow[] }> = [];

  for (const row of rows) {
    const id = row.monthId;
    const last = groups[groups.length - 1];
    if (last && last.id === id) {
      last.rows.push(row);
      continue;
    }

    const [year, month] = id.split("-");
    groups.push({
      id,
      label: id ? `${year} 年 ${Number(month)} 月` : "日期待確認",
      rows: [row],
    });
  }

  return groups;
}

/**
 * 首頁行程列表的順序：有價格的行程排前面，沒價格（洽詢）的接在後面；兩組各自從最新的開始。
 * 「最新」看建立時間；這個欄位上線前就有的行程沒有建立時間，排在有建立時間的後面，改看上次修改時間，
 * 都一樣時後台列表裡越後面的越新（新行程都接在最後）。
 */
export function homepageTripOrder<T extends Pick<Trip, "price" | "createdAt" | "updatedAt">>(trips: T[]): T[] {
  const time = (value?: string) => (value ? Date.parse(value) || 0 : 0);
  const newest = trips
    .map((trip, index) => ({ trip, index }))
    .sort(
      (a, b) =>
        time(b.trip.createdAt) - time(a.trip.createdAt) ||
        time(b.trip.updatedAt) - time(a.trip.updatedAt) ||
        b.index - a.index,
    )
    .map(({ trip }) => trip);
  const priced = (trip: T) => (priceValue(trip.price) ?? 0) > 0;
  return [...newest.filter(priced), ...newest.filter((trip) => !priced(trip))];
}

// 首頁行程列表一開始列 6 個，按「看更多行程」每次多 24 個。
// 原本是一次列出全部：行程有近三百個時，那一頁有 2.6 MB、上萬個元素，手機開起來很吃力。
export const tripFirstCount = 6;
export const tripMoreStep = 24;
const tripShownLimit = 2000;

/** 網址上的 ?show= 是要列出幾個行程；舊的 ?all=1 連結視為按過一次「看更多」。 */
export function shownTripCount(params: Record<string, string | string[] | undefined>) {
  const first = (key: string) => (Array.isArray(params[key]) ? params[key][0] : params[key]);
  const requested = Number(first("show"));
  if (Number.isInteger(requested) && requested > tripFirstCount) return Math.min(requested, tripShownLimit);
  return first("all") === "1" ? tripFirstCount + tripMoreStep : tripFirstCount;
}

/**
 * shown：要列出幾個行程，不超過一開始的數量就不寫進網址。
 * anchor：換頁後捲到哪裡；「看更多」會捲到新出現的第一個行程，不用從頭再滑一次。
 */
export function tripFilterHref(filters: TripFilters, shown = 0, anchor = "journeys") {
  const params = new URLSearchParams();
  if (filters.month) params.set("month", filters.month);
  if (filters.budget) params.set("budget", filters.budget);
  if (filters.category) params.set("category", filters.category);
  if (filters.region) params.set("region", filters.region);
  if (filters.keyword?.trim()) params.set("q", filters.keyword.trim().slice(0, 60));
  if (shown > tripFirstCount) params.set("show", String(shown));

  const query = params.toString();
  return `/${query ? `?${query}` : ""}#${anchor}`;
}
