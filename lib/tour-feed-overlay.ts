/**
 * 把業務系統同步來的團期，套到官網行程上（只在讀取時套用，不改業務存的內容）。
 *
 * 對外只公開：出發日、售價、狀態（即將額滿／額滿／已成團）。不顯示剩餘人數。
 */
import type { SiteContent, Trip, TripDeparture, TripPlan } from "./site-content";
import type { TourFeedStatus } from "./tour-feed-parse";
import { parseDayCount } from "./tour-feed-parse";
import { destinationGroup, otherDestinationGroup } from "./destination-groups";
import { feedAirlineAliases, feedAirlineName, type FeedProduct, type TripMatch } from "./tour-feed-match";
import { planFlights, planWindow } from "./plan-window";

export type FeedSnapshotDeparture = {
  code: string;
  date: string;
  price: number;
  status: TourFeedStatus;
  airline: string;
  from: string;
  /** 航班版本（團號前的數字，沒寫是 1）。舊的快照沒有這欄。 */
  flightNo?: number;
};

export type FeedSnapshotProduct = {
  key: string;
  file: string;
  region: string;
  name: string;
  days: number;
  departures: FeedSnapshotDeparture[];
};

export type FeedSnapshot = {
  syncedAt: string;
  products: FeedSnapshotProduct[];
  matches: TripMatch[];
};

/** 人工指定：行程 ID → 商品 key；"none" 代表這個行程不要套用同步團期。 */
export type FeedLinks = Record<string, string>;

/** 同步停擺超過這個時間，就不再把舊的餘位狀態當成現況顯示。 */
export const feedStaleAfterMs = 72 * 60 * 60 * 1000;

export function isFeedStale(snapshot: FeedSnapshot, now = Date.now()) {
  return now - Date.parse(snapshot.syncedAt) > feedStaleAfterMs;
}

const statusNotes: Record<TourFeedStatus, string> = { open: "", few: "即將額滿", full: "額滿", confirmed: "已成團" };
const cityNames: Record<string, string> = { 中: "台中出發", 高: "高雄出發", 松: "松山出發" };

export function snapshotProduct(product: FeedProduct): FeedSnapshotProduct {
  return {
    key: product.key,
    file: product.file,
    region: product.region,
    name: product.name,
    days: product.days,
    departures: product.departures
      .map(({ code, date, price, status, airline, from, flightNo }) => ({ code, date, price, status, airline, from, ...(flightNo ? { flightNo } : {}) }))
      .sort((a, b) => a.date.localeCompare(b.date) || a.code.localeCompare(b.code)),
  };
}

/**
 * 每個行程實際套用哪個商品：人工指定 → 匯入時帶的來源 → 有把握的自動配對。
 * 指定或匯入只決定「這個行程」用哪個商品，不會把別的行程已經自動套用的同一商品拿掉
 * （拿掉的話那個行程的團期會從官網消失）。
 */
export function resolveFeedLinks(snapshot: FeedSnapshot, links: FeedLinks, trips: Pick<Trip, "id" | "days" | "region" | "feedProductKey">[] = []): Map<string, string> {
  const known = new Set(snapshot.products.map((product) => product.key));
  const resolved = new Map<string, string>();
  const imported = trips.filter((trip) => trip.feedProductKey && !(trip.id in links));
  const importedIds = new Set(imported.map((trip) => trip.id));
  const importCounts = new Map<string, number>();
  for (const trip of imported) {
    const key = trip.feedProductKey!;
    importCounts.set(key, (importCounts.get(key) ?? 0) + 1);
  }
  for (const match of snapshot.matches) {
    const key = match.candidates[0]?.key;
    if (match.status === "auto" && key && !(match.tripId in links) && !importedIds.has(match.tripId)) resolved.set(match.tripId, key);
  }
  const products = new Map(snapshot.products.map((product) => [product.key, product]));
  for (const trip of imported) {
    const key = trip.feedProductKey!;
    const product = products.get(key);
    // 兩個匯入行程填同一個商品：分不出誰對，都留給人確認。
    if (!product || product.days !== parseDayCount(trip.days) || importCounts.get(key) !== 1) continue;
    const destination = destinationGroup(trip.region);
    const source = destinationGroup(product.region);
    if (destination === source || destination === otherDestinationGroup || source === otherDestinationGroup) resolved.set(trip.id, key);
  }
  for (const [tripId, key] of Object.entries(links)) {
    if (key !== "none" && known.has(key)) resolved.set(tripId, key);
  }
  return resolved;
}

type OverlayDeparture = TripDeparture & { airline: string; from: string; flightNo?: number };

function feedDepartures(product: FeedSnapshotProduct, todayTime: number): OverlayDeparture[] {
  const used = new Set<string>();
  return product.departures.flatMap((departure) => {
    const [year, month, day] = departure.date.split("/").map(Number);
    if (Date.UTC(year, month - 1, day) < todayTime) return [];
    let id = `feed-${departure.code}`;
    for (let suffix = 2; used.has(id); suffix += 1) id = `feed-${departure.code}-${suffix}`;
    used.add(id);
    const label = [feedAirlineName(departure.airline), cityNames[departure.from]].filter(Boolean).join("・");
    return [{
      id,
      date: label ? `${departure.date}(${label})` : departure.date,
      price: departure.price.toLocaleString("en-US"),
      note: statusNotes[departure.status],
      airline: departure.airline,
      from: departure.from === "松" ? "" : departure.from,
      ...(departure.flightNo ? { flightNo: departure.flightNo } : {}),
    }];
  });
}

const planCity = (plan: TripPlan) => (/高雄/.test(plan.airline + plan.title) ? "高" : /台中/.test(plan.airline + plan.title) ? "中" : "");

/** 團期同步用 Drive 資料夾確認後自動套用的行程，候選理由會帶這個字。這類行程的團期依方案過濾。 */
export const pdfEvidenceReason = "Drive 資料夾佐證";

/** 動態檔會出現的航空代碼（判斷方案有沒有寫可辨識的航空）。 */
export const feedAirlineCodes: string[] = ["AE", "B7", "BR", "CI", "IT", "JX", "VZ", "7C", "BX", "KE", "LJ", "OZ", "TW", "ZE", "JL", "MM", "NH", "AK", "D7", "FD",
  "TR", "VJ", "VN", "CA", "CX", "MU", "TK", "EK", "SQ", "TG", "7G", "NX", "CZ", "HO", "HU", "FM", "SC", "MF", "3U", "ZH", "VU", "9G", "BI", "KQ"];

const hasAirline = (plan: Pick<TripPlan, "airline">, code: string) => feedAirlineAliases(code).some((alias) => plan.airline.includes(alias)) ||
  (plan.airline.toUpperCase().match(/\b[A-Z0-9]{2}\b/g) ?? ([] as string[])).includes(code);

/**
 * 這個方案收不收這一團：出發地要一樣；方案寫了可辨識的航空就要相符（「正班機」「航班詳見行程」不限）；
 * 方案寫了適用日期（「10/15–12/31 適用」「限 2/4 出發」）就要在範圍內。
 */
export function planAccepts(plan: Pick<TripPlan, "airline" | "title">, departure: Pick<FeedSnapshotDeparture, "date" | "airline" | "from" | "flightNo">) {
  const from = departure.from === "中" || departure.from === "高" ? departure.from : "";
  if (planCity(plan as TripPlan) !== from) return false;
  if (feedAirlineCodes.some((code) => hasAirline(plan, code)) && !hasAirline(plan, departure.airline)) return false;
  // 方案寫了「方案 2」：只收第 2 號航班的團（舊快照沒有航班號時不看）。
  const flights = planFlights(plan.title);
  if (flights && departure.flightNo && !flights.has(departure.flightNo)) return false;
  const window = planWindow(plan.title);
  return !window || window(departure.date);
}

/** 一個商品分給好幾個行程時，每個行程只拿至少有一個方案收的團。 */
export function departuresForPlans<T extends Pick<FeedSnapshotDeparture, "date" | "airline" | "from" | "flightNo">>(plans: Pick<TripPlan, "airline" | "title">[], departures: T[]) {
  return departures.filter((departure) => plans.some((plan) => planAccepts(plan, departure)));
}

/**
 * 把團期分給收它的版本（planAccepts：出發地、航空、航班版本、適用日期都要對得上）。
 * 好幾個版本都收時，航空寫明相符的優先，再來是航班版本寫明相符的。
 * 沒有版本收的團不連到任何版本（團期表顯示「方案請洽詢」）：不硬塞別家航空、別的出發地的 PDF 給旅客看，
 * 例如越捷的團連到酷航版、虎航高雄的團連到越捷高雄版。沒分到團的版本顯示「團期請洽詢」。
 */
export function assignPlans<T extends Pick<TripPlan, "id" | "airline" | "title" | "departureMode" | "departureIds">>(plans: T[], departures: OverlayDeparture[]): T[] {
  const ids = new Map<string, string[]>(plans.map((plan) => [plan.id, []]));
  for (const departure of departures) {
    let targets = plans.filter((plan) => planAccepts(plan, departure));
    const aliases = feedAirlineAliases(departure.airline);
    const sameAirline = targets.filter((plan) => aliases.some((alias) => plan.airline.includes(alias)));
    if (sameAirline.length > 0) targets = sameAirline;
    const sameFlight = departure.flightNo ? targets.filter((plan) => planFlights(plan.title)?.has(departure.flightNo!)) : [];
    if (sameFlight.length > 0) targets = sameFlight;
    for (const plan of targets) ids.get(plan.id)!.push(departure.id);
  }
  return plans.map((plan) => {
    const mine = ids.get(plan.id)!;
    // 每一團都適用的版本維持「適用所有團期」。
    return mine.length === departures.length
      ? { ...plan, departureMode: "all" as const, departureIds: [] }
      : { ...plan, departureMode: "selected" as const, departureIds: mine };
  });
}

export function applyTourFeed(content: SiteContent, snapshot: FeedSnapshot | null, links: FeedLinks, todayTime: number, now = Date.now()): SiteContent {
  if (!snapshot || isFeedStale(snapshot, now)) return content;
  const resolved = resolveFeedLinks(snapshot, links, content.trips);
  if (resolved.size === 0) return content;
  const products = new Map(snapshot.products.map((product) => [product.key, product]));
  const matches = new Map(snapshot.matches.map((match) => [match.tripId, match]));
  return {
    ...content,
    trips: content.trips.map((trip): Trip => {
      const key = resolved.get(trip.id) ?? "";
      const found = products.get(key);
      if (!found) return trip;
      const best = matches.get(trip.id)?.candidates[0];
      // 用 Drive 佐證自動套用的（可能跟別的行程共用同一個商品）：只拿方案收的團，例如賞楓只拿楓葉季的。
      const filtered = !(trip.id in links) && best?.key === key && best.reasons.includes(pdfEvidenceReason);
      const product = filtered ? { ...found, departures: departuresForPlans(trip.plans, found.departures) } : found;
      const departures = feedDepartures(product, todayTime);
      // 商品還在但已經沒有未來的團：保留業務原本填的內容，不要把行程清空。
      if (departures.length === 0) return trip;
      return {
        ...trip,
        priceMode: "auto",
        plans: assignPlans(trip.plans, departures),
        departures: departures.map(({ id, date, price, note }) => ({ id, date, price, note })),
      };
    }),
  };
}
