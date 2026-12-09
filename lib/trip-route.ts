// 每日行程的「路線」：把「A→B→C」的標題拆成停靠點，標出 PDF 原文寫明的參觀方式，讓行程頁畫成時間軸。
// PDF 沒寫的一律不顯示，不猜。不 import 伺服器端模組，前台與後台都能用。

import type { TripDay } from "./site-content";

export type StopKind = "airport" | "hotel" | "sight";
/** 入內參觀、下車拍照、車窗瀏覽、自由活動：只在 PDF 原文寫到時標示。 */
export type VisitKind = "inside" | "photo" | "window" | "free";
export type RouteStop = { name: string; note: string; kind: StopKind; visit: VisitKind | null };

export type LegMode = "drive" | "flight";
export type RouteLeg = { mode: LegMode };
export type DayRoute = { stops: RouteStop[]; legs: RouteLeg[] };
export type MealSlot = { label: "早餐" | "午餐" | "晚餐"; text: string; included: boolean };

const arrow = /\s*(?:→|->|－>|➝|➜|➔|⇒|⟶|►|▶|＞|>)\s*/;
const airportPattern = /機場|空港|airport/i;
// 「飯店」「返回飯店休息」「飯店~好好休息 迎接明天…」都是沒指名的住宿。
const hotelPattern =
  /^(?:返回|回到?|入住)?\s*(?:(?:飯店|酒店|旅館|民宿|溫泉旅館|hotel)(?:$|\s|[~～、，,。!！（(]|休息|入住)|(?:渡假村|度假村)$)/i;
// 「布拉格→293km→維也納」裡的距離不是停靠點。
const distancePattern = /^約?\s*\d+(?:\.\d+)?\s*(?:km|公里|小時|分鐘?)$/i;

// PDF 常見寫法。「含門票」「入園」代表會進去；「外觀」「拍照」是下車拍照；「車覽」「車遊」是不下車。
const visitPatterns: [VisitKind, RegExp][] = [
  ["window", /車覽|車遊|車窗|行車途經|車上欣賞|車經/],
  ["photo", /下車拍照|外觀|拍照留念|拍照|遠眺/],
  ["inside", /入內|入園|含門票|門票|參觀/],
  ["free", /自由活動|自由逛|自行參觀/],
];

export function stopKind(name: string): StopKind {
  if (airportPattern.test(name)) return "airport";
  if (hotelPattern.test(name)) return "hotel";
  return "sight";
}

/** 只看這個停靠點自己的文字（名稱＋括號），不從整段介紹推測，避免張冠李戴。 */
export function visitKind(text: string): VisitKind | null {
  for (const [kind, pattern] of visitPatterns) if (pattern.test(text)) return kind;
  return null;
}

/** 「樂天世界(含門票)」→ 名稱「樂天世界」、備註「含門票」。 */
function splitNote(raw: string): { name: string; note: string } {
  const notes: string[] = [];
  const name = raw
    .replace(/[（(【[]([^（）()【】[\]]*)[)）】\]]/g, (_, inner: string) => {
      if (inner.trim()) notes.push(inner.trim());
      return "";
    })
    .replace(/\s+/g, " ")
    .trim();
  return name ? { name, note: notes.join("・") } : { name: raw.trim(), note: "" };
}

/** 當天標題拆成停靠點；沒有箭頭的標題（只有一個地點或一段描述）回傳空陣列，前台照舊顯示標題。 */
export function parseDayStops(title: string): RouteStop[] {
  const parts = title
    .split(arrow)
    .map((part) => part.trim())
    .filter((part) => part && !distancePattern.test(part));
  if (parts.length < 2) return [];
  return parts.map((part) => {
    const { name, note } = splitNote(part);
    const kind = stopKind(name);
    return { name, note, kind, visit: kind === "sight" ? visitKind(part) : null };
  });
}

/** 兩端都是機場算飛行，其他算地面交通。 */
export function legMode(from: Pick<RouteStop, "kind">, to: Pick<RouteStop, "kind">): LegMode {
  return from.kind === "airport" && to.kind === "airport" ? "flight" : "drive";
}

export function dayRoute(day: Pick<TripDay, "title">): DayRoute {
  const stops = parseDayStops(day.title);
  return { stops, legs: stops.slice(1).map((stop, index) => ({ mode: legMode(stops[index], stop) })) };
}

export const visitLabel: Record<VisitKind, string> = {
  inside: "入內參觀",
  photo: "下車拍照",
  window: "車窗瀏覽",
  free: "自由活動",
};

const mealMarker = /(早餐?|午餐?|晚餐?)\s*[:：]\s*/g;
const notIncluded = /^(?:[—–\-－ー─]+|無|X|x|×|敬請自理|自理|方便遊玩[，,、\s]*敬請自理)$/;

/** 「早：飯店內用 午：方便遊玩 敬請自理 晚：春川炒雞排」拆成三餐；格式認不出來回傳空陣列，前台照舊顯示原文。 */
export function parseMeals(text: string): MealSlot[] {
  const matches = [...text.matchAll(mealMarker)];
  if (!matches.length) return [];
  return matches.map((match, index) => {
    const start = (match.index ?? 0) + match[0].length;
    const end = matches[index + 1]?.index ?? text.length;
    const body = text
      .slice(start, end)
      .replace(/^[\s／/、,，]+|[\s／/、,，】]+$/g, "")
      .trim();
    const label = match[1].startsWith("早") ? "早餐" : match[1].startsWith("午") ? "午餐" : "晚餐";
    return { label, text: body || "—", included: Boolean(body) && !notIncluded.test(body) };
  });
}
