// 每日行程的「路線」：把「A→B→C」的標題拆成停靠點，配上後台填的預估車程，
// 讓行程頁畫成時間軸並揭露每天實際要坐多久車。不 import 伺服器端模組，後台與前台都能用。

import type { TripDay } from "./site-content";

export type StopKind = "airport" | "hotel" | "sight";
export type RouteStop = { name: string; note: string; kind: StopKind };
/** 兩個停靠點之間的移動：兩端都是機場算飛行，其他算車程。minutes 為 0 代表還沒填。 */
export type RouteLeg = { mode: "drive" | "flight"; minutes: number };
export type DayRoute = { stops: RouteStop[]; legs: RouteLeg[] };
export type DayPace = "flight" | "easy" | "moderate" | "long" | "unknown";
export type MealSlot = { label: "早餐" | "午餐" | "晚餐"; text: string; included: boolean };

/** 行程裡每一天各段的預估車程（分鐘），key 是第幾天（從 1 開始）。 */
export type TripDriveMinutes = Record<string, number[]>;

const arrow = /\s*(?:→|->|－>|➝|➜|➔|⇒|⟶|►|▶|＞|>)\s*/;
const airportPattern = /機場|空港|airport/i;
const hotelPattern = /^(?:返回|回到?|入住)?\s*(?:飯店|酒店|旅館|民宿|渡假村|度假村|溫泉旅館|hotel)\s*(?:休息|入住)?$/i;
const MAX_LEG_MINUTES = 24 * 60;

function stopKind(name: string): StopKind {
  if (airportPattern.test(name)) return "airport";
  if (hotelPattern.test(name)) return "hotel";
  return "sight";
}

/** 「樂天世界(含門票)」→ 名稱「樂天世界」、備註「含門票」。 */
function splitNote(raw: string): { name: string; note: string } {
  const notes: string[] = [];
  const name = raw
    .replace(/[（(]([^（）()]*)[)）]/g, (_, inner: string) => {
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
    .filter(Boolean);
  if (parts.length < 2) return [];
  return parts.map((part) => {
    const { name, note } = splitNote(part);
    return { name, note, kind: stopKind(name) };
  });
}

export function dayRoute(day: Pick<TripDay, "title">, minutes: number[] | undefined): DayRoute {
  const stops = parseDayStops(day.title);
  const legs = stops.slice(1).map((stop, index): RouteLeg => {
    const from = stops[index];
    const mode = from.kind === "airport" && stop.kind === "airport" ? "flight" : "drive";
    const value = minutes?.[index] ?? 0;
    return { mode, minutes: Number.isFinite(value) && value > 0 ? Math.round(value) : 0 };
  });
  return { stops, legs };
}

/** 當天加總的車程（不含飛行）；有任何一段車程沒填就回傳 null，寧可不顯示也不要少算。 */
export function dayDriveTotal(route: DayRoute): number | null {
  const drives = route.legs.filter((leg) => leg.mode === "drive");
  if (!drives.length || drives.some((leg) => !leg.minutes)) return null;
  return drives.reduce((sum, leg) => sum + leg.minutes, 0);
}

/**
 * 當天的節奏。門檻是業務經驗值的猜測（3 小時內算輕鬆、4.5 小時內適中），之後可依客人回饋調整。
 */
export function dayPace(route: DayRoute): DayPace {
  if (route.legs.length && route.legs.every((leg) => leg.mode === "flight")) return "flight";
  const total = dayDriveTotal(route);
  if (total === null) return "unknown";
  if (total <= 180) return "easy";
  if (total <= 270) return "moderate";
  return "long";
}

export const paceLabel: Record<DayPace, string> = {
  flight: "飛行日",
  easy: "輕鬆",
  moderate: "適中",
  long: "拉車較長",
  unknown: "",
};

export function formatMinutes(minutes: number) {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (!hours) return `${rest} 分`;
  return rest ? `${hours} 小時 ${rest} 分` : `${hours} 小時`;
}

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

/** 存檔前清理：只留 1–40 天、每天最多 20 段、每段 0–1440 分鐘；整天都沒填就不存。 */
export function normalizeDriveMinutes(value: unknown): TripDriveMinutes {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const result: TripDriveMinutes = {};
  for (const [key, list] of Object.entries(value as Record<string, unknown>)) {
    const day = Number(key);
    if (!Number.isInteger(day) || day < 1 || day > 40 || !Array.isArray(list)) continue;
    const minutes = list.slice(0, 20).map((item) => {
      const number = typeof item === "number" ? item : Number(item);
      return Number.isFinite(number) && number > 0 ? Math.min(Math.round(number), MAX_LEG_MINUTES) : 0;
    });
    while (minutes.length && !minutes[minutes.length - 1]) minutes.pop();
    if (minutes.length) result[String(day)] = minutes;
  }
  return result;
}
