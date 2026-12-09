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

// 每日行程的座標與車程全自動查：景點名稱用 Google Places 找座標，兩點之間用 Google Routes 算開車時間。
// 結果存在 Bucket（trip-route/），key 是行程內容的雜湊，同一份行程只查一次；PDF 換了內容才會重查。
// 沒設定 GOOGLE_MAPS_API_KEY 就整個不做，行程頁只顯示時間軸，不顯示車程與地圖。
//
// 不猜的原則：
// - 「飯店」這種沒有名字的點不查（PDF 寫「A 或 B 或同級」，不知道住哪間）。
// - 查到的點離同行程其他景點太遠（> 350 公里），多半是同名的別處，丟掉。
// - 路線查不到（例如 Google 在韓國沒有開車路線）就留空，不用直線距離硬算。

const ROUTE_VERSION = 1;
const MAX_OUTLIER_KM = 350;
const MAX_LEG_MINUTES = 12 * 60;
const retryAfterMs = 10 * 60 * 1000;

const remembered = new Map<string, TripRouteGeo>();
const computing = new Set<string>();
const failedAt = new Map<string, number>();
// 本機預覽：TRIP_ROUTE_PREVIEW=1 時改讀 work/trip-route/<hash>.json，不必有 Google 金鑰。
const isDesignPreview = () => process.env.NODE_ENV === "development" && process.env.TRIP_ROUTE_PREVIEW === "1";
const apiKey = () => process.env.GOOGLE_MAPS_API_KEY?.trim() ?? "";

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
  if (!apiKey() || !isRailwayStorageConfigured()) return null;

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

export async function computeTripRouteGeo({ regionHint, titles }: RouteGeoInput): Promise<TripRouteGeo> {
  const key = apiKey();
  if (!key) throw new Error("GOOGLE_MAPS_API_KEY is not set");
  const daysStops = titles.map(parseDayStops);

  // 同一個名稱整趟只查一次。
  const located = new Map<string, GeoPoint | null>();
  for (const stop of daysStops.flat()) {
    if (!canLocate(stop)) continue;
    const name = searchName(stop);
    if (!located.has(name)) located.set(name, await searchPlace(key, name, regionHint));
  }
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
      if (!routeCache.has(cacheKey)) routeCache.set(cacheKey, await computeDrive(key, from, to));
      legs.push(routeCache.get(cacheKey) ?? null);
    }
    days.push({ points, legs });
  }
  return { days };
}

function distanceKm(a: GeoPoint, b: GeoPoint) {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

/** 景點離整趟行程景點的中位數位置太遠，多半是查到同名的別處：丟掉。機場不檢查（去程機場本來就在台灣）。 */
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

async function googleFetch(url: string, key: string, fieldMask: string, body: unknown) {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Goog-Api-Key": key, "X-Goog-FieldMask": fieldMask },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10_000),
  });
  // 金鑰錯、額度用完這類錯誤要整批重試，不能存成「查不到」。
  if (response.status === 401 || response.status === 403 || response.status === 429 || response.status >= 500) {
    throw new Error(`Google Maps ${response.status}: ${(await response.text()).slice(0, 200)}`);
  }
  if (!response.ok) return null;
  return (await response.json()) as unknown;
}

async function searchPlace(key: string, name: string, regionHint: string): Promise<GeoPoint | null> {
  const result = (await googleFetch("https://places.googleapis.com/v1/places:searchText", key, "places.location", {
    textQuery: [name, regionHint].filter(Boolean).join(" "),
    languageCode: "zh-TW",
    pageSize: 1,
  })) as { places?: { location?: { latitude?: number; longitude?: number } }[] } | null;
  const location = result?.places?.[0]?.location;
  if (typeof location?.latitude !== "number" || typeof location?.longitude !== "number") return null;
  return { lat: round(location.latitude), lng: round(location.longitude) };
}

async function computeDrive(key: string, from: GeoPoint, to: GeoPoint): Promise<GeoLeg | null> {
  const waypoint = (point: GeoPoint) => ({ location: { latLng: { latitude: point.lat, longitude: point.lng } } });
  const result = (await googleFetch(
    "https://routes.googleapis.com/directions/v2:computeRoutes",
    key,
    "routes.duration,routes.distanceMeters,routes.polyline.encodedPolyline",
    { origin: waypoint(from), destination: waypoint(to), travelMode: "DRIVE", languageCode: "zh-TW" },
  )) as { routes?: { duration?: string; distanceMeters?: number; polyline?: { encodedPolyline?: string } }[] } | null;
  const route = result?.routes?.[0];
  const seconds = Number.parseInt(route?.duration ?? "", 10);
  if (!route || !Number.isFinite(seconds) || typeof route.distanceMeters !== "number") return null;
  const minutes = Math.round(seconds / 60);
  if (minutes <= 0 || minutes > MAX_LEG_MINUTES) return null;
  const path = route.polyline?.encodedPolyline ? simplify(decodePolyline(route.polyline.encodedPolyline), 160) : [];
  return { minutes, meters: route.distanceMeters, path };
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
