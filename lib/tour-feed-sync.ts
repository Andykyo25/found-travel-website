import "server-only";
import { getSiteContentWithMeta } from "./site-content";
import { parseFeedFile } from "./tour-feed-parse";
import { buildFeedProducts, matchTrips } from "./tour-feed-match";
import { snapshotProduct, type FeedSnapshot } from "./tour-feed-overlay";
import { readTourFeedLinksFresh, saveTourFeedSnapshot } from "./tour-feed-store";
import { readDriveFiles, readDrivePdfStateFresh } from "./drive-pdf-store";
import { promoteSafeMatches } from "./tour-feed-review";
import { taipeiTodayTime } from "./trip-values";

/**
 * 從業務系統抓團期。業務系統用 Firebase 登入，所以先用專用帳號換一張短效憑證，
 * 再向它的後端要「動態檔清單」和每個檔的文字內容。
 *
 * 需要的環境變數（都只放在 Railway Variables）：
 * TOUR_FEED_EMAIL / TOUR_FEED_PASSWORD：專用帳號
 * TOUR_FEED_API_KEY：業務系統網頁用的 Firebase 金鑰
 * TOUR_FEED_API_URL：業務系統後端網址
 */
function feedConfig() {
  const email = process.env.TOUR_FEED_EMAIL?.trim();
  const password = process.env.TOUR_FEED_PASSWORD;
  const apiKey = process.env.TOUR_FEED_API_KEY?.trim();
  const apiUrl = process.env.TOUR_FEED_API_URL?.trim().replace(/\/+$/, "");
  return email && password && apiKey && apiUrl?.startsWith("https://") ? { email, password, apiKey, apiUrl } : null;
}

export function isTourFeedConfigured() {
  return feedConfig() !== null;
}

const requestTimeoutMs = 30_000;

/** 同步失敗的原因。訊息會顯示在後台給業務看，所以不放帳號、密碼或憑證。 */
export class TourFeedError extends Error {}

async function request(step: string, url: string, init: RequestInit): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(url, { ...init, signal: AbortSignal.timeout(requestTimeoutMs), cache: "no-store" });
  } catch {
    throw new TourFeedError(`${step}：連不上業務系統`);
  }
  if (response.ok) return response;
  // Google 登入失敗時會回一個錯誤代碼（例如 INVALID_LOGIN_CREDENTIALS），只取那個代碼。
  const detail = await response.text().then((body) => /"message":\s*"([A-Z_]{3,60})/.exec(body)?.[1] ?? "", () => "");
  throw new TourFeedError(`${step}：業務系統回應 ${response.status}${detail ? `（${detail}）` : ""}`);
}

async function fetchJson(step: string, url: string, init: RequestInit): Promise<unknown> {
  const response = await request(step, url, init);
  try {
    return await response.json();
  } catch {
    throw new TourFeedError(`${step}：回應格式不是預期的樣子`);
  }
}

async function signIn(config: NonNullable<ReturnType<typeof feedConfig>>) {
  // 這把金鑰是給業務系統的網頁用的，可能限定來源網址，所以帶上和網頁相同的來源。
  const origin = process.env.TOUR_FEED_ORIGIN?.trim() || "https://chrome-unity-464501-j7.web.app";
  const result = (await fetchJson(
    "登入",
    `https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${encodeURIComponent(config.apiKey)}`,
    {
      method: "POST",
      headers: { "content-type": "application/json", origin, referer: `${origin}/` },
      body: JSON.stringify({ email: config.email, password: config.password, returnSecureToken: true }),
    },
  )) as { idToken?: unknown };
  if (typeof result.idToken !== "string") throw new TourFeedError("登入：沒有拿到憑證");
  return result.idToken;
}

/**
 * 登入業務系統，回傳只能「讀取」的請求函式（團期同步與行程 PDF 同步共用）。
 * 官網對業務系統只讀不寫：這裡刻意只提供 GET。
 */
export async function openFeedSession() {
  const config = feedConfig();
  if (!config) throw new TourFeedError("尚未設定業務系統的連線資訊");
  const headers = { Authorization: `Bearer ${await signIn(config)}` };
  return {
    getJson: (step: string, path: string) => fetchJson(step, `${config.apiUrl}${path}`, { headers }),
    getText: async (step: string, path: string) => (await request(step, `${config.apiUrl}${path}`, { headers })).text(),
  };
}

/** 業務系統的動態檔清單（檔案編號與名稱）。 */
export async function listFeedFiles(session: Awaited<ReturnType<typeof openFeedSession>>) {
  const list = (await session.getJson("讀取檔案清單", "/api/sales-files")) as { id?: unknown; name?: unknown }[];
  if (!Array.isArray(list)) throw new TourFeedError("讀取檔案清單：回應格式不是預期的樣子");
  return list.flatMap((entry) => (typeof entry.id === "string" && typeof entry.name === "string" ? [{ id: entry.id, name: entry.name }] : []));
}

let running: Promise<FeedSnapshot> | null = null;

async function runSync(): Promise<FeedSnapshot> {
  const session = await openFeedSession();
  const list = await listFeedFiles(session);

  const now = new Date();
  const files: Parameters<typeof buildFeedProducts>[0] = [];
  for (const entry of list) {
    // 檔案內容是純文字，不是 JSON。
    const text = await session.getText("讀取動態檔", `/api/file-content/${encodeURIComponent(entry.id)}`);
    // 原始文字含旅客姓名與利潤：解析完就丟，只留日期、售價、狀態。
    files.push({ name: entry.name, groups: parseFeedFile(entry.name, text, now) });
  }

  const products = buildFeedProducts(files, taipeiTodayTime(now));
  // 一次抓不到半個團多半是對方改了格式或登入出問題；寧可沿用上一次的結果，也不要把官網團期清空。
  if (products.length === 0) throw new TourFeedError("動態檔裡讀不到任何團期，可能是格式改了");
  const { content } = await getSiteContentWithMeta();
  const snapshot: FeedSnapshot = {
    syncedAt: now.toISOString(),
    products: products.map(snapshotProduct),
    matches: matchTrips(content.trips, products),
  };
  // 名稱與地區不夠確定的，用行程 PDF 在 Drive 的位置再確認一次（規則見 lib/tour-feed-review.ts）。
  // PDF 同步的紀錄讀不到就照原本的配對，不影響團期同步。
  try {
    const [links, { state }, drive] = await Promise.all([readTourFeedLinksFresh(), readDrivePdfStateFresh(), readDriveFiles()]);
    if (state && drive) {
      snapshot.matches = promoteSafeMatches({ trips: content.trips, snapshot, links, pdf: { state, files: drive.files }, todayTime: taipeiTodayTime(now) });
    }
  } catch (error) {
    console.error("Unable to confirm tour feed matches with Drive PDFs", error);
  }
  await saveTourFeedSnapshot(snapshot);
  return snapshot;
}

/** 同一時間只跑一次；排程和後台的「立即同步」撞在一起時共用同一次結果。 */
export function syncTourFeed(): Promise<FeedSnapshot> {
  running ??= runSync().finally(() => {
    running = null;
  });
  return running;
}
