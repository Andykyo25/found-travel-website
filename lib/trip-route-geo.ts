import "server-only";

import { createHash } from "node:crypto";
import { isRailwayStorageConfigured, readTripRouteObject, writeTripRouteObject } from "@/lib/railway-storage";
import {
  legMode,
  parseDayStops,
  readTripRouteGeo,
  type GeoDay,
  type GeoLeg,
  type GeoPoint,
  type RouteStop,
  type TripRouteGeo,
} from "@/lib/trip-route";

// 每日行程的座標與車程全自動查，全部用免費的 OpenStreetMap 圖資：
// - 座標：Nominatim 先用 PDF 上的中文名稱查；查不到就請 Claude 去掉宣傳字（「毛茸茸可愛小狐狸★北見狐狸村」→「北見狐狸村」）
//   並翻成英文，兩個再各查一次。
// - 車程：FOSSGIS 的 OSRM 路線服務（routing.openstreetmap.de，韓國也查得到）。
// 結果存在 Bucket（trip-route/），key 是行程內容的雜湊，同一份行程只查一次；PDF 換了內容才會重查。
// 公開伺服器的使用規則：每秒最多一次、帶可辨識的 User-Agent、結果要存起來不重複查，這裡都照做。
// 設 TRIP_ROUTE_DISABLED=1 可整個關掉（行程頁只顯示時間軸）。
//
// 不猜的原則：
// - 「飯店」這種沒有名字的點不查（PDF 寫「A 或 B 或同級」，不知道住哪間）。
// - 查到的點不在這趟行程主要的國家，或離其他景點太遠（> 350 公里），多半是同名的別處，丟掉。
// - 路線查不到就留空，不用直線距離硬算。

// 改了查詢規則就加 1，舊結果會在下一次有人看行程頁時重查。
const ROUTE_VERSION = 2;
const MAX_OUTLIER_KM = 350;
const MAX_LEG_MINUTES = 12 * 60;
const retryAfterMs = 10 * 60 * 1000;

const remembered = new Map<string, TripRouteGeo>();
const computing = new Set<string>();
const failedAt = new Map<string, number>();
// 本機預覽：TRIP_ROUTE_PREVIEW=1 時改讀 work/trip-route/<hash>.json，不必有 Google 金鑰。
const isDesignPreview = () => process.env.NODE_ENV === "development" && process.env.TRIP_ROUTE_PREVIEW === "1";
const disabled = () => process.env.TRIP_ROUTE_DISABLED === "1";
const nominatimUrl = () => process.env.OSM_GEOCODE_URL?.trim() || "https://nominatim.openstreetmap.org";
const routingUrl = () => process.env.OSM_ROUTING_URL?.trim() || "https://routing.openstreetmap.de/routed-car";
const userAgent = () => `FoundTravelItinerary/1.0 (+${process.env.SITE_URL?.trim() || "https://github.com/Andykyo25/found-travel-website"})`;

export type RouteGeoInput = { regionHint: string; titles: string[] };

export function tripRouteHash({ regionHint, titles }: RouteGeoInput) {
  return createHash("sha256")
    .update(JSON.stringify({ v: ROUTE_VERSION, regionHint, titles }))
    .digest("hex")
    .slice(0, 32);
}

/** 行程頁用：有存好的結果就回傳；還沒查過就在回應送出後背景查，下一位訪客就看得到。 */
export async function getTripRouteGeo(input: RouteGeoInput): Promise<TripRouteGeo | null> {
  if (!input.titles.some((title) => parseDayStops(title).length)) return null;
  const hash = tripRouteHash(input);
  const cached = remembered.get(hash);
  if (cached) return cached;
  if (isDesignPreview()) return readPreview(hash);
  if (disabled() || !isRailwayStorageConfigured()) return null;

  try {
    const stored = readTripRouteGeo(await readTripRouteObject(hash));
    if (stored) {
      remember(hash, stored);
      return stored;
    }
  } catch (error) {
    console.error("Unable to read trip route", hash, error);
    return null;
  }
  if (!computing.has(hash) && Date.now() - (failedAt.get(hash) ?? 0) > retryAfterMs) {
    // 動態載入：測試直接跑這個檔時不必帶 Next 的執行環境。
    const { after } = await import("next/server");
    after(() => storeTripRouteGeo(input));
  }
  return null;
}

function remember(hash: string, geo: TripRouteGeo) {
  if (remembered.size >= 300) remembered.delete(remembered.keys().next().value!);
  remembered.set(hash, geo);
}

async function readPreview(hash: string) {
  const { readFile } = await import("node:fs/promises");
  try {
    return readTripRouteGeo(JSON.parse(await readFile(`${process.cwd()}/work/trip-route/${hash}.json`, "utf8")));
  } catch {
    return null;
  }
}

export async function storeTripRouteGeo(input: RouteGeoInput) {
  const hash = tripRouteHash(input);
  if (computing.has(hash)) return;
  computing.add(hash);
  try {
    const geo = await computeTripRouteGeo(input);
    await writeTripRouteObject(hash, { version: ROUTE_VERSION, createdAt: new Date().toISOString(), ...geo });
    remember(hash, geo);
    failedAt.delete(hash);
  } catch (error) {
    failedAt.set(hash, Date.now());
    console.error("Unable to compute trip route", hash, error);
  } finally {
    computing.delete(hash);
  }
}

/** 「晨靜樹木園+星光花園」這種兩個點寫在一起的，用第一個查座標。 */
const searchName = (stop: RouteStop) => stop.name.split(/[+＋&、]/)[0].trim();
const canLocate = (stop: RouteStop) => stop.kind !== "hotel" && searchName(stop).length >= 2;

type Candidate = GeoPoint & { country: string };
export type RouteProviders = {
  search: (query: string) => Promise<Candidate[]>;
  /** 回傳每個名稱整理過的地名與英文名稱；不是特定地點（例如「免稅店」）就不回傳。 */
  translate: (names: string[], regionHint: string) => Promise<Map<string, { place: string; english: string }>>;
  drive: (from: GeoPoint, to: GeoPoint) => Promise<GeoLeg | null>;
};

export async function computeTripRouteGeo(
  { regionHint, titles }: RouteGeoInput,
  providers: RouteProviders = osmProviders(),
): Promise<TripRouteGeo> {
  const daysStops = titles.map(parseDayStops);
  const names = [...new Set(daysStops.flat().filter(canLocate).map(searchName))];

  // 第一輪用 PDF 上的中文名稱查；查不到的整批請 Claude 整理名稱並翻成英文，再查一次。
  const candidates = new Map<string, Candidate[]>();
  for (const name of names) candidates.set(name, await providers.search(name));
  const missing = names.filter((name) => !candidates.get(name)?.length);
  if (missing.length) {
    const cleaned = await providers.translate(missing, regionHint).catch((error) => {
      console.error("Unable to translate stop names", error);
      return new Map<string, { place: string; english: string }>();
    });
    for (const name of missing) {
      const { place = "", english = "" } = cleaned.get(name) ?? {};
      for (const query of [place, english]) {
        if (!query.trim() || query.trim() === name) continue;
        const found = await providers.search(query.trim());
        if (found.length) {
          candidates.set(name, found);
          break;
        }
      }
    }
  }

  const located = pickCandidates(candidates, daysStops);
  dropOutliers(located, daysStops);

  const routeCache = new Map<string, GeoLeg | null>();
  const days: GeoDay[] = [];
  for (const stops of daysStops) {
    const points = stops.map((stop) => (canLocate(stop) ? (located.get(searchName(stop)) ?? null) : null));
    const legs: (GeoLeg | null)[] = [];
    for (let index = 1; index < stops.length; index++) {
      const from = points[index - 1];
      const to = points[index];
      if (!from || !to || legMode(stops[index - 1], stops[index]) !== "drive") {
        legs.push(null);
        continue;
      }
      const cacheKey = `${from.lat},${from.lng};${to.lat},${to.lng}`;
      if (!routeCache.has(cacheKey)) routeCache.set(cacheKey, await providers.drive(from, to));
      legs.push(routeCache.get(cacheKey) ?? null);
    }
    days.push({ points, legs });
  }
  return { days };
}

/**
 * 同名地點很多（例如「明洞」），先找出這趟行程景點最常落在的國家，每個名稱只採用那個國家的結果。
 * 機場不受限（去程機場本來就在台灣）。
 */
export function pickCandidates(candidates: Map<string, Candidate[]>, daysStops: RouteStop[][]) {
  const sightNames = new Set(daysStops.flat().filter((stop) => stop.kind === "sight").map(searchName));
  const votes = new Map<string, number>();
  for (const [name, list] of candidates) {
    if (!sightNames.has(name)) continue;
    // 每個名稱只用最像的第一筆投票，同名的其他國家地點不算。
    const country = list[0]?.country;
    if (country) votes.set(country, (votes.get(country) ?? 0) + 1);
  }
  const main = [...votes].sort((a, b) => b[1] - a[1])[0]?.[0];
  const located = new Map<string, GeoPoint | null>();
  for (const [name, list] of candidates) {
    const pick = sightNames.has(name) && main ? list.find((item) => item.country === main) : list[0];
    located.set(name, pick ? { lat: pick.lat, lng: pick.lng } : null);
  }
  return located;
}

function distanceKm(a: GeoPoint, b: GeoPoint) {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

/** 景點離整趟行程景點的中位數位置太遠，多半是查到同名的別處：丟掉。機場不檢查。 */
export function dropOutliers(located: Map<string, GeoPoint | null>, daysStops: RouteStop[][]) {
  const sightNames = new Set(daysStops.flat().filter((stop) => stop.kind === "sight").map(searchName));
  const sights = [...located].filter(([name, point]) => point && sightNames.has(name)).map(([, point]) => point!);
  if (sights.length < 3) return;
  const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
  const center = { lat: median(sights.map((point) => point.lat)), lng: median(sights.map((point) => point.lng)) };
  for (const [name, point] of located) {
    if (point && sightNames.has(name) && distanceKm(point, center) > MAX_OUTLIER_KM) located.set(name, null);
  }
}

// 公開伺服器每秒最多一次：所有對外查詢排隊，間隔至少 1.1 秒。
let nextSlot = 0;
async function politely<T>(task: () => Promise<T>): Promise<T> {
  const wait = Math.max(0, nextSlot - Date.now());
  nextSlot = Math.max(Date.now(), nextSlot) + 1100;
  if (wait) await new Promise((resolve) => setTimeout(resolve, wait));
  return task();
}

async function getJson(url: string): Promise<unknown> {
  // 被限流、伺服器出錯或連線逾時：等一下重試一次；還是失敗就整批之後再查，不能存成「查不到」。
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await politely(() =>
        fetch(url, { headers: { "User-Agent": userAgent(), Accept: "application/json" }, signal: AbortSignal.timeout(15_000) }),
      );
      if (response.status === 429 || response.status === 403 || response.status >= 500) {
        throw new Error(`OSM ${response.status} ${url.split("?")[0]}`);
      }
      if (!response.ok) return null;
      return (await response.json()) as unknown;
    } catch (error) {
      if (attempt >= 2) throw error;
      await new Promise((resolve) => setTimeout(resolve, 5_000));
    }
  }
}

export function osmProviders(): RouteProviders {
  return {
    async search(query) {
      const params = new URLSearchParams({ q: query, format: "jsonv2", limit: "5", addressdetails: "1", "accept-language": "zh-TW,en" });
      const result = (await getJson(`${nominatimUrl()}/search?${params}`)) as
        | { lat?: string; lon?: string; address?: { country_code?: string } }[]
        | null;
      return (result ?? []).flatMap((item) => {
        const lat = Number(item.lat);
        const lng = Number(item.lon);
        return Number.isFinite(lat) && Number.isFinite(lng) ? [{ lat: round(lat), lng: round(lng), country: item.address?.country_code ?? "" }] : [];
      });
    },
    translate: translateWithClaude,
    async drive(from, to) {
      const coordinates = `${from.lng},${from.lat};${to.lng},${to.lat}`;
      const result = (await getJson(`${routingUrl()}/route/v1/driving/${coordinates}?overview=simplified&geometries=polyline`)) as {
        code?: string;
        routes?: { duration?: number; distance?: number; geometry?: string }[];
      } | null;
      const route = result?.code === "Ok" ? result.routes?.[0] : undefined;
      if (!route || typeof route.duration !== "number" || typeof route.distance !== "number") return null;
      const minutes = Math.round(route.duration / 60);
      if (minutes <= 0 || minutes > MAX_LEG_MINUTES) return null;
      return { minutes, meters: Math.round(route.distance), path: route.geometry ? simplify(decodePolyline(route.geometry), 160) : [] };
    },
  };
}

/** 整理景點名稱並翻成英文，讓地圖查得到。沒設 ANTHROPIC_API_KEY 就不做。 */
async function translateWithClaude(names: string[], regionHint: string): Promise<Map<string, { place: string; english: string }>> {
  if (!process.env.ANTHROPIC_API_KEY?.trim()) return new Map();
  const { default: Anthropic } = await import("@anthropic-ai/sdk");
  const client = new Anthropic({ timeout: 30_000, maxRetries: 1 });
  const response = await client.messages.create({
    model: "claude-haiku-5-5",
    max_tokens: 4000,
    output_config: {
      effort: "low",
      format: {
        type: "json_schema",
        schema: {
          type: "object",
          properties: {
            names: {
              type: "array",
              items: {
                type: "object",
                properties: { source: { type: "string" }, place: { type: "string" }, english: { type: "string" } },
                required: ["source", "place", "english"],
                additionalProperties: false,
              },
            },
          },
          required: ["names"],
          additionalProperties: false,
        },
      },
    },
    messages: [
      {
        role: "user",
        content: [
          `以下是旅行團行程 PDF 裡的停靠點文字（地區：${regionHint || "不明"}），常夾著宣傳字，例如「毛茸茸可愛小狐狸★北見狐狸村」。`,
          "請為每一個回傳：",
          "- place：文字裡真正的地點名稱（中文），去掉形容詞、符號、括號說明，例如「北見狐狸村」。有好幾個地點時只取第一個。",
          "- english：這個地點在 OpenStreetMap 上最可能查得到的英文名稱，只要地名本身。",
          "如果文字不是一個特定地點（例如「免稅店」「人氣彩妝保養品名店」「市區觀光」），或你認不出來，兩個都回傳空字串，不要猜。",
          "",
          ...names.map((name) => `- ${name}`),
        ].join("\n"),
      },
    ],
  });
  const text = response.content.find((block) => block.type === "text")?.text ?? "{}";
  const parsed = JSON.parse(text) as { names?: { source?: string; place?: string; english?: string }[] };
  return new Map(
    (parsed.names ?? [])
      .filter((item) => item.source && names.includes(item.source) && (item.place?.trim() || item.english?.trim()))
      .map((item) => [item.source!, { place: item.place?.trim() ?? "", english: item.english?.trim() ?? "" }]),
  );
}

const round = (value: number) => Math.round(value * 1e5) / 1e5;

/** Google 的 encoded polyline 轉成 [lat, lng] 陣列。 */
export function decodePolyline(encoded: string): [number, number][] {
  const points: [number, number][] = [];
  let index = 0;
  let lat = 0;
  let lng = 0;
  while (index < encoded.length) {
    for (const axis of [0, 1]) {
      let shift = 0;
      let result = 0;
      let byte: number;
      do {
        byte = encoded.charCodeAt(index++) - 63;
        result |= (byte & 0x1f) << shift;
        shift += 5;
      } while (byte >= 0x20 && index < encoded.length);
      const delta = result & 1 ? ~(result >> 1) : result >> 1;
      if (axis === 0) lat += delta;
      else lng += delta;
    }
    points.push([round(lat / 1e5), round(lng / 1e5)]);
  }
  return points;
}

/** 路線點太多會讓頁面變大：平均抽樣，頭尾保留。 */
function simplify(points: [number, number][], max: number) {
  if (points.length <= max) return points;
  const step = (points.length - 1) / (max - 1);
  return Array.from({ length: max }, (_, index) => points[Math.round(index * step)]);
}

/** 查座標時附上的地區提示，例如「韓國 KOREA SEOUL」，避免查到別國的同名景點。 */
export function routeGeoInput(trip: { badge?: string; region?: string }, days: { title: string }[]): RouteGeoInput {
  const regionHint = [trip.badge, trip.region]
    .map((value) => (value ?? "").replace(/[・·|/]/g, " ").trim())
    .filter(Boolean)
    .join(" ");
  return { regionHint, titles: days.map((day) => day.title) };
}
