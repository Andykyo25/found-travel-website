import type { Trip, TripPlan, TripDeparture } from "@/lib/site-content";
import { publishedTripPlans, departuresForPlan, tripPlanLabel } from "@/lib/trip-plans";
import { upcomingDepartures, parseDepartureDate, taipeiTodayTime } from "@/lib/trip-values";
import { destinationGroupNames, tripDestinationGroup } from "@/lib/destination-groups";
import { compactImageUrl } from "@/lib/trip-summary";

import { departureAirport, priceBasis } from "@/lib/travel-facts";

export const serviceLabels = { group: "跟團旅行", custom: "自組／客製團", partial: "機票／機加酒／包車", undecided: "還沒決定／其他需求" };
export const basisLabels = { person: "每人", room: "每房", group: "整團", unknown: "" };

/** 和誰去、想要什麼樣的旅行：固定選項，旅客用點的，AI 照標籤挑行程；伺服器只收清單裡的 id。 */
export const companionOptions = [
  { id: "solo", label: "一個人", text: "自己的步調，想走就走。" },
  { id: "couple", label: "情侶／蜜月", text: "兩個人的旅行，留點浪漫。" },
  { id: "friends", label: "朋友", text: "一群人一起玩，熱鬧最重要。" },
  { id: "kids", label: "家庭有小孩", text: "顧到孩子的體力和樂趣。" },
  { id: "elders", label: "帶長輩", text: "步調放慢，舒服最重要。" },
  { id: "company", label: "公司／團體", text: "員工旅遊、社團或親友包團。" },
] as const;
export const styleOptions = [
  { id: "onsen", label: "泡溫泉" },
  { id: "food", label: "美食" },
  { id: "snow", label: "雪景／極光" },
  { id: "island", label: "海島放空" },
  { id: "theme-park", label: "樂園／動物園" },
  { id: "nature", label: "自然風景" },
  { id: "culture", label: "文化古蹟" },
  { id: "shopping", label: "購物逛街" },
  { id: "relaxed", label: "輕鬆不趕" },
] as const;
export const maxStyles = 3;
export const companionLabel = (id: string) => companionOptions.find(o => o.id === id)?.label ?? "";
export const styleLabels = (ids: string[]) => ids.flatMap(id => styleOptions.find(o => o.id === id)?.label ?? []);

export type TravelNeeds = {
  /** 旅行方式：聯絡步驟才問，交給 Yui 參考；配對不看（網站上的行程都是現成的跟團行程）。 */
  service: keyof typeof serviceLabels;
  destination: string;
  companion: string;
  styles: string[];
  /** 可以出發的月份（YYYY-MM），可複選；空的代表還沒決定。 */
  months: string[];
  budget: string;
  airport: string;
  /** 人數：聯絡步驟才問。 */
  people: string;
  details: string;
};
export const emptyNeeds: TravelNeeds = { service: "undecided", destination: "", companion: "", styles: [], months: [], budget: "", airport: "", people: "", details: "" };

const monthPattern = /^\d{4}-(0[1-9]|1[0-2])$/;
const monthOf = (date: string) => { const parsed = parseDepartureDate(date); return parsed ? `${parsed.year}-${String(parsed.month).padStart(2, "0")}` : ""; };
/** 從這個月起往後 12 個月；第一個和每年一月標上年份。 */
export function monthOptions(today = taipeiTodayTime(), count = 12) {
  const now = new Date(today);
  return Array.from({ length: count }, (_, i) => {
    const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + i, 1));
    const year = date.getUTCFullYear(), month = date.getUTCMonth() + 1;
    return { value: `${year}-${String(month).padStart(2, "0")}`, label: i === 0 || month === 1 ? `${year} 年 ${month} 月` : `${month} 月` };
  });
}
export const monthLabel = (value: string) => { const [year, month] = value.split("-"); return `${year} 年 ${Number(month)} 月`; };
/**
 * departures 是符合條件的團期；還沒公布團期的行程（openCandidates）這裡是空陣列。
 * unconfirmed 是旅客填了、但資料不足以判定的條件，卡片上要明講，不能看起來像已符合。
 * moreVersions：沒有團期的行程一個行程只出一張卡，其餘符合的版本數記在這裡。
 */
export type TravelCandidate = { key: string; trip: Trip; plan: TripPlan; departures: TripDeparture[]; reasons: string[]; pending: string[]; unconfirmed: string[]; needsConfirmation: boolean; moreVersions: number };

// A lower bound, range, or conditional price cannot prove a hard budget ceiling.
// 價格後面的括號備註（過年、228連假）不影響金額；備註裡寫「起」就不是確定價。
export function exactTwdPrice(value: string) {
  const match = value.trim().match(/^(?:NT\$|TWD)?\s*(\d{1,3}(?:,\d{3})+|\d+)\s*(?:元)?\s*(?:[／/]人)?\s*(?:[（(][^）)起]*[）)])?$/i);
  const amount = match ? Number(match[1].replaceAll(",", "")) : 0;
  return amount > 0 ? amount : null;
}

// 每人預算上限對一個價格的判定：符合、確定超過，或文字不足以判斷。
function budgetFit(plan: TripPlan, price: string, budget: number): "within" | "over" | "unsure" {
  if (priceBasis(plan, price) !== "person") return "unsure";
  const amount = exactTwdPrice(price);
  if (amount !== null) return amount <= budget ? "within" : "over";
  // A clearly stated per-person starting price above the ceiling is still
  // out of budget; a lower starting price does not prove the final price.
  const starting = price.includes("起") ? exactTwdPrice(price.replace("起", "")) : null;
  return starting !== null && starting > budget ? "over" : "unsure";
}

/**
 * 送到瀏覽器做配對的行程資料：只留配對與結果卡片用得到的欄位、已公布的版本與還沒出發的團期。
 * 整份行程資料（每日行程、完整摘要、文件名稱…）有近三百個行程時約 480 KB，不必全部送出去。
 */
export function finderTrips(trips: Trip[], today = taipeiTodayTime()): Trip[] {
  return trips.map(trip => ({
    id: trip.id,
    ...(trip.slug ? { slug: trip.slug } : {}),
    featured: false,
    // 分類要留著：目的地的大方向是照後台分類歸的。
    badge: trip.badge,
    region: trip.region,
    days: trip.days,
    title: trip.title,
    summary: "",
    price: trip.price,
    image: compactImageUrl(trip.image || ""),
    departures: upcomingDepartures(trip.departures, today),
    plans: publishedTripPlans(trip).map(plan => ({
      id: plan.id,
      airline: plan.airline,
      title: plan.title,
      summary: plan.summary,
      ...(plan.flight ? { flight: plan.flight } : {}),
      ...(plan.accommodation ? { accommodation: plan.accommodation } : {}),
      ...(plan.serviceType && plan.serviceType !== "unknown" ? { serviceType: plan.serviceType } : {}),
      ...(plan.departureAirport ? { departureAirport: plan.departureAirport } : {}),
      ...(plan.priceBasis && plan.priceBasis !== "unknown" ? { priceBasis: plan.priceBasis } : {}),
      price: plan.price,
      documentType: plan.documentType,
      documentUrl: plan.documentUrl,
      documentName: "",
      departureMode: plan.departureMode,
      departureIds: plan.departureIds,
    })),
  }));
}

/** 目的地可以是大方向（日本）或後台填的地區（東京）。 */
export function matchesDestination(trip: Pick<Trip, "badge" | "region">, wanted: string) {
  return !wanted || trip.region === wanted || tripDestinationGroup(trip) === wanted;
}

export function validateNeeds(needs: TravelNeeds) {
  if (needs.months.some(month => !monthPattern.test(month))) return "請選擇有效的出發月份。";
  if (needs.budget && (!/^\d+$/.test(needs.budget) || Number(needs.budget) <= 0)) return "每人預算上限請填正整數。";
  if (needs.people && (!/^\d+$/.test(needs.people) || Number(needs.people) < 1 || Number(needs.people) > 999)) return "同行人數請填 1～999 人，未決定可留空。";
  return "";
}

const priceUnsure = "每人價格能否符合預算待確認";

export function findTravel(trips: Trip[], needs: TravelNeeds, today = taipeiTodayTime()) {
  const candidates: TravelCandidate[] = [];
  const pendingCandidates: TravelCandidate[] = [];
  // 還沒公布團期的行程：條件對得上就列出來讓旅客洽詢，但和有團期的結果分開。
  const openCandidates: TravelCandidate[] = [];
  const excluded = { destination: 0, airport: 0, date: 0, budget: 0 };
  // 人數在聯絡步驟才填、不參與配對，填錯也不能讓已列出的行程消失。
  if (validateNeeds({ ...needs, people: "" })) return { candidates, pendingCandidates, openCandidates, excluded };
  const months = new Set(needs.months);
  const budget = needs.budget ? Number(needs.budget) : null;
  for (const trip of trips) {
    const tripHasDates = upcomingDepartures(trip.departures, today).length > 0;
    const plans = publishedTripPlans(trip);
    // 出發機場是偏好不是門檻：行程有從這個機場出發的版本，才排除其他機場的版本；
    // 整個行程都沒有時，其他機場的版本照列，標明要確認。
    const servesAirport = Boolean(needs.airport) && plans.some(plan => departureAirport(plan) === needs.airport);
    const open: { plan: TripPlan; missing: string[]; reasons: string[]; pending: string[] }[] = [];
    for (const plan of plans) {
      const airport = departureAirport(plan);
      const missing: string[] = [];
      if (!matchesDestination(trip, needs.destination)) { excluded.destination++; continue; }
      if (needs.airport && airport !== needs.airport) {
        if (airport && servesAirport) { excluded.airport++; continue; }
        missing.push(airport ? `這個行程從${airport}出發，能否從${needs.airport}出發待確認` : `能否從${needs.airport}出發待確認`);
      }
      const matched = [...(needs.destination ? [`目的地：${needs.destination}`] : []), ...(needs.airport && airport === needs.airport ? [`出發機場：${airport}`] : [])];
      const always = [...(!airport && !needs.airport ? ["出發機場待確認"] : []), ...(!plan.accommodation ? ["住宿待確認"] : [])];
      const departures = upcomingDepartures(departuresForPlan(trip.departures, plan), today).filter(d => !months.size || months.has(monthOf(d.date)));
      if (!departures.length) {
        // 整個行程都還沒公布團期時，不管選了哪些月份都列出來洽詢（日期由 Yui 確認）。
        // 行程有團期、只是這個版本或選的月份沒有團，就不算符合。
        if (tripHasDates) { excluded.date++; continue; }
        const fit = budget === null ? null : budgetFit(plan, plan.price || trip.price, budget);
        if (fit === "over") { excluded.budget++; continue; }
        if (fit === "unsure") missing.push(priceUnsure);
        open.push({ plan, missing, reasons: [...matched, ...(fit === "within" ? ["已列價格在每人預算內"] : [])], pending: [...missing, "團期尚未公布，出發日、團位與報價須由 Yui 確認", ...always] });
        continue;
      }
      const confirmed: TripDeparture[] = [];
      const unsure: TripDeparture[] = [];
      for (const d of departures) {
        const fit = budget === null ? "within" : budgetFit(plan, d.price || plan.price || trip.price, budget);
        if (fit === "within") confirmed.push(d);
        else if (fit === "unsure") unsure.push(d);
      }
      if (!confirmed.length && !unsure.length) { excluded.budget++; continue; }
      // Prefer only known-compatible dates. Unknown prices are offered separately
      // when there are no confirmed dates; never mix them into a matched result.
      const usable = confirmed.length ? confirmed : unsure;
      if (budget !== null && !confirmed.length) missing.push(priceUnsure);
      const reasons = ["有已公布的未來團期", ...matched, ...(months.size ? ["有團期在想出發的月份"] : []), ...(budget !== null && confirmed.length ? ["已列價格在每人預算內"] : [])];
      const pending = [...missing, "團位、最終報價與特殊需求須由 Yui 確認", ...always];
      const candidate = { key: `${trip.id}/${plan.id}`, trip, plan, departures: usable, reasons, pending, unconfirmed: missing, needsConfirmation: missing.length > 0, moreVersions: 0 };
      (missing.length ? pendingCandidates : candidates).push(candidate);
    }
    if (open.length) {
      // 沒有團期可比較時，同一個行程的各版本擠在一起只會洗版：出一張卡，其餘版本到行程頁看。
      const best = open.find(item => !item.missing.length) ?? open[0];
      openCandidates.push({ key: `${trip.id}/${best.plan.id}`, trip, plan: best.plan, departures: [], reasons: best.reasons, pending: best.pending, unconfirmed: best.missing, needsConfirmation: best.missing.length > 0, moreVersions: open.length - 1 });
    }
  }
  const compare = (a: TravelCandidate, b: TravelCandidate) => parseDepartureDate(a.departures[0].date)!.time - parseDepartureDate(b.departures[0].date)!.time || a.key.localeCompare(b.key);
  candidates.sort(compare); pendingCandidates.sort(compare);
  // 條件都確認得了的排前面，其餘維持後台的行程順序。
  openCandidates.sort((a, b) => Number(a.needsConfirmation) - Number(b.needsConfirmation));
  return { candidates, pendingCandidates, openCandidates, excluded };
}

function matchedTrips(trips: Trip[], needs: TravelNeeds, today: number) {
  const result = findTravel(trips, needs, today);
  return [...new Map([...result.candidates, ...result.pendingCandidates, ...result.openCandidates].map(c => [c.trip.id, c.trip])).values()];
}

export type DestinationOption = { group: string; count: number; regions: { name: string; count: number }[] };

/** 目的地選項：只列真的找得到行程的方向，附行程數，點了不會落空。 */
export function destinationOptions(trips: Trip[], today = taipeiTodayTime()): DestinationOption[] {
  const groups = new Map<string, Map<string, number>>();
  for (const trip of matchedTrips(trips, emptyNeeds, today)) {
    const region = trip.region.trim();
    if (!region) continue;
    const group = tripDestinationGroup(trip);
    const regions = groups.get(group) ?? new Map<string, number>();
    regions.set(region, (regions.get(region) ?? 0) + 1);
    groups.set(group, regions);
  }
  return [...groups]
    .sort(([a], [b]) => destinationGroupNames.indexOf(a) - destinationGroupNames.indexOf(b))
    .map(([group, regions]) => ({ group, count: [...regions.values()].reduce((sum, n) => sum + n, 0), regions: [...regions].map(([name, count]) => ({ name, count })) }));
}

export type RelaxOption = { label: string; patch: Partial<TravelNeeds>; count: number };

/** 沒有結果時，放寬哪一項條件就找得到行程。只回傳真的有結果的選項，並附行程數。 */
export function relaxOptions(trips: Trip[], needs: TravelNeeds, today = taipeiTodayTime()): RelaxOption[] {
  // 出發機場不會讓行程消失（對不上只是標明待確認），不必放寬。
  const single: Omit<RelaxOption, "count">[] = [
    ...(needs.destination ? [{ label: "不限目的地", patch: { destination: "" } }] : []),
    ...(needs.months.length ? [{ label: "不限出發月份", patch: { months: [] } }] : []),
    ...(needs.budget ? [{ label: "不限預算", patch: { budget: "" } }] : []),
  ];
  const withCount = (options: Omit<RelaxOption, "count">[]) => options.map(option => ({ ...option, count: matchedTrips(trips, { ...needs, ...option.patch }, today).length })).filter(option => option.count > 0);
  const found = withCount(single);
  if (found.length || single.length < 2) return found;
  // 單獨放寬任何一項都不夠時，才提供一次清掉。
  return withCount([{ label: "清除全部條件", patch: { destination: "", months: [], budget: "" } }]);
}

/** ai：AI 小幫手讀到的需求與推薦，一起交給 Yui 參考；推薦不等於旅客已選擇。 */
export function needsSummary(needs: TravelNeeds, selected: { candidate: TravelCandidate; departureId: string }[], ai?: { understanding: string; picks: { candidate: TravelCandidate; reason: string }[] }) {
  // 沒寫心願時 AI 不另外整理需求（understanding 是空的），只附推薦。
  const aiLines = ai ? [...(ai.understanding ? [`AI 小幫手判讀（僅供參考）：${ai.understanding}`] : []), ...(ai.picks.length ? ["AI 推薦（旅客未必選擇）：", ...ai.picks.map(({ candidate: c, reason }) => `${c.trip.title}｜${tripPlanLabel(c.plan)} [${c.key}]：${reason}`)] : ["AI 推薦：目前行程中沒有特別貼近心願的選擇"])] : [];
  return ["來源：官網「AI 幫我找旅行」/find-trip", `旅行方式：${serviceLabels[needs.service]}`, `目的地／航點：${needs.destination || "尚未決定"}`, `同行：${companionLabel(needs.companion) || "未選"}`, `想要的旅行：${styleLabels(needs.styles).join("、") || "未選"}`, `可出發月份：${needs.months.length ? [...needs.months].sort().map(monthLabel).join("、") : "尚未決定"}`, `每人預算上限：${needs.budget ? `NT$${needs.budget}` : "尚未決定"}`, `出發機場：${needs.airport || "尚未決定"}`, `同行人數：${needs.people || "尚未決定"}`, `原始補充需求：${needs.details || "未提供"}`, ...aiLines, "候選方案（非訂位／報價承諾）：", ...selected.map(({ candidate: c, departureId }) => {
    const d = c.departures.find(item => item.id === departureId);
    const price = d?.price || c.plan.price || c.trip.price;
    const basis = basisLabels[priceBasis(c.plan, price)];
    return `${c.trip.title}｜${tripPlanLabel(c.plan)} [${c.key}]\n出發日：${d?.date || (c.departures.length ? "待選擇" : "團期尚未公布，請 Yui 提供")}\n團期備註：${d?.note || "未提供"}\n參考價格：${price || "價格洽詢"}${basis ? `（${basis}）` : ""}`;
  }), ...(selected.length ? [] : ["尚未選擇方案，請 Yui 依原始條件協助。"]), "同行、旅行風格、人數、住宿及其他文字需求尚未自動配對，須人工確認。"].join("\n");
}
