import "server-only";
import { createHash } from "node:crypto";
import { getSiteContentWithMeta, type SiteContent, type Trip, type TripPlan } from "./site-content";
import { deleteTripPdfs, isRailwayStorageConfigured, readTripPdfInfo, readTripPdfObject, uploadTripPdf } from "./railway-storage";
import { tripPdfKeyFromDocumentUrl, tripPdfKeysIn } from "./storage-keys";
import { isWithdrawnTrip, listedTrips } from "./withdrawn-trips";
import { isTourFeedConfigured, listFeedFiles, openFeedSession, TourFeedError } from "./tour-feed-sync";
import {
  autoLinkPlan,
  drivePlanKey,
  conflictsWithPdfSource,
  fingerprintMatch,
  findReplacement,
  drivePlanStatus,
  flattenDriveTree,
  holdVanishedFolders,
  isDraftPath,
  isDriveFileId,
  resolveBySiblings,
  siteDocumentTime,
  staleDrivePdfKeys,
  uploadedAtFromKey,
  type DriveFile,
  type DrivePdfLinks,
  type DrivePdfState,
  type DrivePlanState,
} from "./drive-pdf";
import { readDriveFiles, readDrivePdfStateFresh, saveDriveFiles, saveDrivePdfState } from "./drive-pdf-store";

/**
 * 行程 PDF 跟業務系統 Drive 連動（規則見 lib/drive-pdf.ts）。
 *
 * 對業務系統只讀：登入後讀動態檔清單與每個檔的行程資料夾樹。
 * PDF 本身從 Drive 的公開連結下載（業務系統給客人的行程連結也是這種），不需要 Drive 帳號。
 */

const maxPdfBytes = 25 * 1024 * 1024;
const downloadTimeoutMs = 60_000;
const concurrency = 4;

function driveDownloadUrl(id: string) {
  return `https://drive.usercontent.google.com/download?id=${encodeURIComponent(id)}&export=download&confirm=t`;
}

function looksLikePdf(bytes: Uint8Array) {
  const signature = [0x25, 0x50, 0x44, 0x46, 0x2d]; // %PDF-
  const limit = Math.min(bytes.length - signature.length, 1024);
  for (let start = 0; start <= limit; start++) {
    if (signature.every((value, offset) => bytes[start + offset] === value)) return true;
  }
  return false;
}

async function downloadDrivePdf(id: string): Promise<Uint8Array> {
  if (!isDriveFileId(id)) throw new Error("Invalid Drive file id");
  const response = await fetch(driveDownloadUrl(id), { signal: AbortSignal.timeout(downloadTimeoutMs), cache: "no-store" });
  if (!response.ok || !response.body) throw new Error(`Drive responded ${response.status}`);
  if (Number(response.headers.get("content-length") ?? 0) > maxPdfBytes) {
    await response.body.cancel();
    throw new Error("PDF is larger than 25 MB");
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxPdfBytes) {
      await reader.cancel();
      throw new Error("PDF is larger than 25 MB");
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  // 沒有開放連結的檔，Drive 會回一頁登入畫面（HTML），不是 PDF。
  if (!looksLikePdf(bytes)) throw new Error("Drive did not return a PDF");
  return bytes;
}

/** Drive 上檔案的大小：只要第一個位元組，從 Content-Range 讀總長度。讀不到回傳 0。 */
async function driveFileSize(id: string) {
  try {
    const response = await fetch(driveDownloadUrl(id), {
      headers: { Range: "bytes=0-0" },
      signal: AbortSignal.timeout(30_000),
      cache: "no-store",
    });
    await response.body?.cancel();
    const total = /^bytes 0-0\/(\d+)$/i.exec(response.headers.get("content-range") ?? "");
    return response.status === 206 && total ? Number(total[1]) : 0;
  } catch {
    return 0;
  }
}

async function eachLimit<T>(items: T[], limit: number, run: (item: T) => Promise<void>) {
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) await run(items[next++]);
    }),
  );
}

/** 讀全部動態檔的行程資料夾。MSC 與麗星輪共用一個資料夾，同一個檔只留一份。 */
async function fetchDriveFiles(): Promise<DriveFile[]> {
  const session = await openFeedSession();
  const byId = new Map<string, DriveFile>();
  for (const entry of await listFeedFiles(session)) {
    const tree = await session.getJson("讀取行程資料夾", `/api/itineraries-tree?${new URLSearchParams({ fileName: entry.name })}`);
    for (const file of flattenDriveTree(tree)) if (!byId.has(file.id)) byId.set(file.id, file);
  }
  return [...byId.values()];
}

/**
 * 一個 PDF 都沒讀到就停下來，沿用上次的結果。
 * 只有某幾個資料夾讀不到時，那幾個沿用上次的清單，其他照常同步（規則見 holdVanishedFolders）。
 */
function withHeldFolders(files: DriveFile[], previous: DriveFile[] | undefined, now: string) {
  if (files.length === 0) throw new TourFeedError("讀取行程資料夾：一個 PDF 都沒有讀到");
  return holdVanishedFolders(files, previous, now);
}

type PlanJob = { trip: Trip; plan: TripPlan; key: string; contentKey: string };

const digest = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");

function tracksExisting(job: PlanJob, previous: DrivePlanState | undefined, byId: Map<string, DriveFile>) {
  return previous?.baseUrl === job.plan.documentUrl && previous.linkedBy === "auto" && byId.has(previous.driveId) &&
    (!job.plan.driveFileId || (previous.driveId === job.plan.driveFileId && previous.verifiedBy === "import"));
}

/** 一個同步批次每份官網 PDF 只讀一次。Drive 只有相同 ID、相同已知版本才沿用指紋。 */
async function prepareFingerprints(jobs: PlanJob[], files: DriveFile[], cached: DriveFile[], state: DrivePdfState | null, links: DrivePdfLinks) {
  const byId = new Map(files.map((file) => [file.id, file]));
  const oldFiles = new Map(cached.map((file) => [file.id, file]));
  const targets = new Set<string>();
  for (const job of jobs) {
    if (links[job.key] || tracksExisting(job, state?.plans[job.key], byId)) continue;
    targets.add(job.contentKey);
  }
  const site = new Map<string, { hash: string; size: number }>();
  const sizes = new Set<number>();
  await eachLimit([...targets], concurrency, async (key) => {
    const bytes = await readTripPdfObject(key).catch(() => null);
    if (bytes?.length && bytes.length <= maxPdfBytes && looksLikePdf(bytes)) {
      site.set(key, { hash: digest(bytes), size: bytes.length });
      sizes.add(bytes.length);
    }
  });
  await eachLimit(files, concurrency, async (file) => {
    const cached = oldFiles.get(file.id);
    if (file.modified && file.modified === cached?.modified) {
      file.size = cached.size;
      file.sha256 = cached.sha256;
    }
    if (!sizes.size || file.sha256) return;
    file.size ||= await driveFileSize(file.id);
    if (file.size && !sizes.has(file.size)) return;
    const bytes = await downloadDrivePdf(file.id).catch(() => null);
    if (bytes) { file.size = bytes.length; file.sha256 = digest(bytes); }
  });
  return site;
}

/** 一次同步裡，同一份官網 PDF 只向 Bucket 問一次檔名與大小。 */
function infoReader() {
  const cache = new Map<string, Promise<{ filename: string; size: number } | null>>();
  return (pdfKey: string) => {
    if (!cache.has(pdfKey)) cache.set(pdfKey, readTripPdfInfo(pdfKey).catch(() => null));
    return cache.get(pdfKey)!;
  };
}

async function replaceWithDrive(file: DriveFile, now: string) {
  const bytes = await downloadDrivePdf(file.id);
  const pdfKey = await uploadTripPdf(bytes, file.name, "drive-sync");
  // 每日行程跟著新 PDF 重新整理；失敗只記錄，不影響換檔。
  const { storeTripPdfText } = await import("./trip-pdf-content");
  await storeTripPdfText(pdfKey, bytes);
  return { pdfKey, driveVersion: file.modified || now, replacedAt: now };
}

type PlanContext = {
  previous: DrivePlanState | undefined;
  link: string | undefined;
  files: DriveFile[];
  byId: Map<string, DriveFile>;
  info: ReturnType<typeof infoReader>;
  site: Map<string, { hash: string; size: number }>;
  now: string;
};

type Linked = { file: DriveFile; linkedBy: "auto" | "manual"; sourceName?: string; verifiedBy?: DrivePlanState["verifiedBy"] };
/** 第一步的結果：對到的檔，或已經可以定案的狀態（找不到、同名不只一個…）。 */
type Resolved = Linked | { settled: DrivePlanState };

function keptFrom(previous: DrivePlanState | undefined, sameBase: boolean) {
  return sameBase && previous
    ? { pdfKey: previous.pdfKey, driveVersion: previous.driveVersion, ...(previous.replacedAt ? { replacedAt: previous.replacedAt } : {}) }
    : { pdfKey: "", driveVersion: "" };
}

/** 人工綁定優先。新的自動綁定必須驗證內容，檔名只提供後台候選。 */
async function resolveFile(job: PlanJob, context: PlanContext): Promise<Resolved> {
  const { plan, contentKey } = job;
  const { previous, link, files, byId, info } = context;
  const sameBase = previous?.baseUrl === plan.documentUrl;
  const kept = keptFrom(previous, sameBase);
  const sourceName = sameBase && previous?.sourceName !== undefined ? previous.sourceName : undefined;
  const base = { baseUrl: plan.documentUrl, ...(sourceName !== undefined ? { sourceName } : {}) };

  if (link) {
    const file = byId.get(link);
    if (file) return { file, linkedBy: "manual", sourceName };
    const known = previous?.driveId === link;
    return {
      settled: {
        ...base,
        ...(known ? kept : { pdfKey: "", driveVersion: "" }),
        driveId: link,
        driveName: known ? previous.driveName : "",
        drivePath: known ? previous.drivePath : "",
        linkedBy: "manual",
        problem: "missing",
      },
    };
  }
  // 之前自動對到、已經在用的檔：照舊沿用（不重新挑毛病，免得官網退回舊 PDF）。
  if (previous && tracksExisting(job, previous, byId)) return { file: byId.get(previous.driveId)!, linkedBy: "auto", sourceName, verifiedBy: previous.verifiedBy };
  const specified = plan.driveFileId;
  const wasAuto = sameBase && previous?.linkedBy === "auto" && Boolean(previous.driveId) && !specified;
  // 原本的檔不見了：業務常是刪掉舊檔、在同一個資料夾放同名的新檔。
  const replacement = wasAuto ? findReplacement(previous!, files) : null;
  if (replacement) return { file: replacement, linkedBy: "auto", sourceName };

  const name = sourceName ?? ((await info(contentKey))?.filename || (/\.pdf$/i.test(plan.documentName) ? plan.documentName : ""));
  const found = autoLinkPlan(plan, name, files);
  const named = "file" in found ? [found.file.id] : found.problem === "ambiguous" ? found.candidates.map((f) => f.id) : [];
  const local = context.site.get(contentKey);
  const exact = fingerprintMatch(local?.hash ?? "", local?.size ?? 0, files, specified, named);
  const file = exact.file;
  if (file && !isDraftPath(file.path) && !conflictsWithPdfSource(job.trip, plan, file)) {
    // 兩邊已逐位元相同。本輪只綁來源，不再下載一次，也不必換官網文件。
    return { settled: { ...base, sourceName: name, driveId: file.id, driveName: file.name, drivePath: file.path, linkedBy: "auto",
      verifiedBy: specified ? "import" : "sha256", pdfKey: "", driveVersion: file.modified } };
  }
  // 檔名唯一對上、路徑沒有矛盾、內容比對也沒指向別的檔：照 main 的做法自動綁，之後由版本比較決定要不要換。
  if (!specified && "file" in found && (exact.candidates.length === 0 || exact.candidates.includes(found.file.id)) &&
      !conflictsWithPdfSource(job.trip, plan, found.file)) {
    return { file: found.file, linkedBy: "auto", sourceName: name };
  }
  const hints = specified ? (byId.has(specified) ? [specified] : []) : named;
  const candidates = [...new Set([...exact.candidates, ...hints])];
  const missing = specified || wasAuto;
  return {
    settled: {
      baseUrl: plan.documentUrl,
      sourceName: name,
      driveId: "",
      driveName: "",
      drivePath: "",
      linkedBy: "",
      // 之前自動對到的檔找不到或不確定時，官網繼續用之前換上的版本。
      ...(wasAuto ? kept : { pdfKey: "", driveVersion: "" }),
      problem: candidates.length ? "ambiguous" : missing ? "missing" : exact.incomplete ? "failed" : "unmatched",
      ...(candidates.length ? { candidates } : {}),
    },
  };
}

/**
 * 一個行程的方案一起處理：同名檔分不出來的，看同行程其他方案已經用掉哪個檔，
 * 剩一個就是它（台北出發、早去晚回各放一份同名檔的情況）。
 */
async function reconcileTrip(jobs: PlanJob[], contextFor: (job: PlanJob) => PlanContext) {
  const resolved = new Map<string, Resolved>();
  for (const job of jobs) resolved.set(job.key, await resolveFile(job, contextFor(job)));
  const usedBy = (key: string) => {
    const result = resolved.get(key)!;
    return "file" in result ? result.file.id : result.settled.driveId;
  };
  for (const job of jobs) {
    const current = resolved.get(job.key)!;
    if (!("settled" in current) || current.settled.problem !== "ambiguous" || job.plan.driveFileId) continue;
    const taken = jobs.filter((other) => other.key !== job.key).map((other) => usedBy(other.key)).filter(Boolean);
    const id = resolveBySiblings(current.settled.candidates ?? [], taken);
    const context = contextFor(job);
    const file = id ? context.byId.get(id) : undefined;
    if (!file || conflictsWithPdfSource(job.trip, job.plan, file)) continue;
    const local = context.site.get(job.contentKey);
    // 剩下的那個檔跟官網內容相同：只記來源，不必下載換檔。
    if (local?.hash && file.sha256 === local.hash && !isDraftPath(file.path)) {
      resolved.set(job.key, { settled: { baseUrl: job.plan.documentUrl, sourceName: current.settled.sourceName, driveId: file.id, driveName: file.name,
        drivePath: file.path, linkedBy: "auto", verifiedBy: "sha256", pdfKey: "", driveVersion: file.modified } });
    } else {
      resolved.set(job.key, { file, linkedBy: "auto", sourceName: current.settled.sourceName });
    }
  }
  return resolved;
}

/** 2. 對到檔之後，要不要換成 Drive 的版本。 */
async function settlePlan(job: PlanJob, linked: Linked, context: PlanContext): Promise<DrivePlanState> {
  const { plan, contentKey } = job;
  const { previous, info, now } = context;
  const { file, linkedBy } = linked;
  const sameBase = previous?.baseUrl === plan.documentUrl;
  const kept = keptFrom(previous, sameBase);
  const entry = {
    baseUrl: plan.documentUrl,
    ...(linked.sourceName !== undefined ? { sourceName: linked.sourceName } : {}),
    driveId: file.id,
    driveName: file.name,
    drivePath: file.path,
    linkedBy,
    ...(linked.verifiedBy ? { verifiedBy: linked.verifiedBy } : {}),
  };
  const sameFile = sameBase && previous?.driveId === file.id;
  const keptForFile = sameFile ? kept : { pdfKey: "", driveVersion: "" };
  if (isDraftPath(file.path)) return { ...entry, ...keptForFile, problem: "draft" };

  const replace = async (fallback: typeof kept): Promise<DrivePlanState> => {
    try {
      return { ...entry, ...(await replaceWithDrive(file, now)) };
    } catch (error) {
      console.error("Drive PDF replacement failed", file.id, error);
      return { ...entry, ...fallback, problem: "failed" };
    }
  };

  // 已經比過這個檔（官網顯示的就是對的版本）：只看 Drive 之後有沒有再改過。
  if (sameFile && previous?.driveVersion && previous.problem !== "site-newer") {
    if (file.modified && file.modified > previous.driveVersion) return replace(kept);
    return { ...entry, ...kept };
  }

  // 第一次跟這個檔比（上次判定「官網比較新」的也每次重新確認）：
  // Drive 改得比官網這份 PDF 的版本晚，就換成 Drive 的。官網版本的時間看「行程更新日」，沒有填才用上傳時間。
  // 官網這份比較新的話先比大小：一樣就是同一份；不一樣多半是業務自己做的版本，不自動蓋掉，交給業務決定。
  const shownKey = keptForFile.pdfKey || contentKey;
  const siteTime = keptForFile.pdfKey ? Date.parse(keptForFile.driveVersion) || uploadedAtFromKey(shownKey) : siteDocumentTime(plan, contentKey);
  const driveIsNewer = Boolean(file.modified) && Date.parse(file.modified) > siteTime;
  let differs = false;
  if (!driveIsNewer || linkedBy === "manual") {
    const [siteSize, driveSize] = await Promise.all([info(shownKey).then((value) => value?.size ?? 0), driveFileSize(file.id)]);
    differs = siteSize > 0 && driveSize > 0 && siteSize !== driveSize;
  }
  if (driveIsNewer || (linkedBy === "manual" && differs)) return replace(keptForFile);
  return {
    ...entry,
    pdfKey: keptForFile.pdfKey,
    driveVersion: file.modified || now,
    ...(sameBase && keptForFile.pdfKey && previous?.replacedAt ? { replacedAt: previous.replacedAt } : {}),
    ...(differs ? { problem: "site-newer" as const } : {}),
  };
}

/** 依行程分組；業務設定「不要連動」的方案不留紀錄。已下架的行程不同步，免得一直下載前台看不到的 PDF。 */
function planJobs(trips: Trip[], links: DrivePdfLinks): PlanJob[][] {
  return listedTrips(trips)
    .map((trip) =>
      trip.plans.flatMap((plan) => {
        if (plan.documentType !== "pdf") return [];
        const contentKey = tripPdfKeyFromDocumentUrl(plan.documentUrl);
        const key = drivePlanKey(trip.id, plan.id);
        return contentKey && links[key] !== "none" ? [{ trip, plan, key, contentKey }] : [];
      }),
    )
    .filter((jobs) => jobs.length > 0);
}

const reviewStatuses = new Set(["ambiguous", "site-newer", "failed"]);

/**
 * 紀錄存好之後，刪掉已經沒人用的「從 Drive 換上去的 PDF」（被新版取代、方案不再同步、行程下架）。
 * 官網內容提到的 PDF 一律保留。數量異常多時不刪；刪除失敗只記錄，不影響同步結果。
 */
async function removeStaleDrivePdfs(previous: Pick<DrivePdfState, "plans"> | null | undefined, next: Pick<DrivePdfState, "plans">, content: SiteContent) {
  const { keys, tooMany } = staleDrivePdfKeys(previous, next, tripPdfKeysIn(JSON.stringify(content)));
  if (!keys.length) return 0;
  if (tooMany) {
    console.error(`Drive PDF cleanup skipped: ${keys.length} replaced PDFs would be removed at once`);
    return 0;
  }
  try {
    await deleteTripPdfs(keys);
    return keys.length;
  } catch (error) {
    console.error("Drive PDF cleanup failed", error);
    return 0;
  }
}

function fingerprintImpact(jobs: PlanJob[], previous: DrivePdfState, state: DrivePdfState, links: DrivePdfLinks, verified: Set<string>) {
  let reviewedBefore = 0, reviewedAfter = 0, clearedByHash = 0, formerlyMissing = 0;
  for (const { key, trip, plan } of jobs) {
    if (previous.plans[key]?.baseUrl !== plan.documentUrl) continue;
    const before = drivePlanStatus(trip.id, plan, previous, links);
    const after = drivePlanStatus(trip.id, plan, state, links);
    if (reviewStatuses.has(before)) reviewedBefore++;
    if (reviewStatuses.has(after)) reviewedAfter++;
    if (after !== "current" || !verified.has(key)) continue;
    if (reviewStatuses.has(before)) clearedByHash++;
    if (before === "missing" || before === "unmatched") formerlyMissing++;
  }
  return { reviewedBefore, reviewedAfter, clearedByHash, formerlyMissing };
}

/** 離線試算前次同步的待審案件，唯讀取用 Bucket 與 Drive，不下載替換版本或寫入紀錄。 */
export async function previewDriveFingerprintImpact() {
  if (!isRailwayStorageConfigured()) throw new TourFeedError("需要唯讀的正式 Bucket 連線，才能取得同步基準");
  const [{ state, links }, cached, { content }] = await Promise.all([readDrivePdfStateFresh(), readDriveFiles(), getSiteContentWithMeta()]);
  if (!state || !cached) throw new TourFeedError("沒有上次同步的紀錄或 Drive 清單可供比較");
  const groups = planJobs(content.trips, links).map((tripJobs) => tripJobs.filter((job) => state.plans[job.key]?.baseUrl === job.plan.documentUrl && !links[job.key]));
  const jobs = groups.flat();
  const fetched = isTourFeedConfigured() ? await fetchDriveFiles() : cached.files.map((file) => ({ ...file }));
  const { files, held } = withHeldFolders(fetched, cached.files, new Date().toISOString());
  const byId = new Map(files.map((file) => [file.id, file]));
  const site = await prepareFingerprints(jobs, files, cached.files, state, links);
  const info = infoReader();
  const projected = { ...state, plans: { ...state.plans } };
  const verified = new Set<string>();
  // 對到檔、要再比版本的方案（會下載 Drive 檔）不在試算裡處理，沿用上次的狀態。
  const contextFor = (job: PlanJob): PlanContext => ({ previous: state.plans[job.key], files, byId, site, info, now: state.syncedAt, link: undefined });
  await eachLimit(groups, concurrency, async (tripJobs) => {
    for (const [key, result] of await reconcileTrip(tripJobs, contextFor)) {
      if (!("settled" in result)) continue;
      projected.plans[key] = result.settled;
      if (result.settled.verifiedBy) verified.add(key);
    }
  });
  return { baseline: state.syncedAt, catalogue: isTourFeedConfigured() ? "live" : cached.fetchedAt, compared: jobs.length,
    heldFolders: held.map((folder) => folder.root), ...fingerprintImpact(jobs, state, projected, links, verified) };
}

/** removed：這次刪掉的舊 PDF（被新版取代、或方案不再同步）。 */
export type DrivePdfSyncResult = { syncedAt: string; plans: number; replaced: number; removed: number; problems: number; heldFolders: string[] };

// 同步與後台的「改用 Drive 版本」都會改同一份紀錄，同一時間只做一件事。
// 排程（instrumentation）和後台頁面是分開打包的，各有一份這個模組；
// 「進行中」的記號放在整個程序共用的 globalThis，兩邊才看得到同一個。
const shared = globalThis as typeof globalThis & { drivePdfSyncBusy?: Promise<unknown> | null };

export function isDrivePdfSyncRunning() {
  return Boolean(shared.drivePdfSyncBusy);
}

function exclusive<T>(task: () => Promise<T>): Promise<T> {
  if (shared.drivePdfSyncBusy) return Promise.reject(new TourFeedError("PDF 同步進行中，請一兩分鐘後再試"));
  const run = task().finally(() => {
    shared.drivePdfSyncBusy = null;
  });
  shared.drivePdfSyncBusy = run;
  return run;
}

async function runSync(): Promise<DrivePdfSyncResult> {
  if (!isRailwayStorageConfigured()) throw new TourFeedError("檔案儲存空間尚未啟用");
  const { state: previous, links } = await readDrivePdfStateFresh();
  try {
    const cached = (await readDriveFiles())?.files;
    const now = new Date().toISOString();
    const { files, held } = withHeldFolders(await fetchDriveFiles(), cached, now);

    const { content } = await getSiteContentWithMeta();
    const byId = new Map(files.map((file) => [file.id, file]));
    const info = infoReader();
    const plans: Record<string, DrivePlanState> = {};
    const groups = planJobs(content.trips, links);
    const jobs = groups.flat();
    const site = await prepareFingerprints(jobs, files, cached ?? [], previous, links);
    await saveDriveFiles({ fetchedAt: now, files });
    const verified = new Set<string>();
    const contextFor = (job: PlanJob): PlanContext => ({ previous: previous?.plans[job.key], link: links[job.key], files, byId, site, info, now });
    await eachLimit(groups, concurrency, async (tripJobs) => {
      const resolved = await reconcileTrip(tripJobs, contextFor);
      for (const job of tripJobs) {
        const result = resolved.get(job.key)!;
        if ("settled" in result && result.settled.verifiedBy) verified.add(job.key);
        plans[job.key] = "settled" in result ? result.settled : await settlePlan(job, result, contextFor(job));
      }
    });
    const state: DrivePdfState = { syncedAt: now, plans };
    if (previous) state.fingerprintImpact = fingerprintImpact(jobs, previous, state, links, verified);
    if (held.length) state.heldFolders = held;
    await saveDrivePdfState(state);
    const entries = Object.values(plans);
    return {
      syncedAt: now,
      plans: entries.length,
      replaced: entries.filter((entry) => entry.replacedAt === now).length,
      removed: await removeStaleDrivePdfs(previous, state, content),
      problems: entries.filter((entry) => entry.problem).length,
      heldFolders: held.map((folder) => folder.root),
    };
  } catch (error) {
    // 記下失敗原因給後台看；上一次的結果照常套用。
    const reason = error instanceof TourFeedError ? error.message : "原因不明";
    await saveDrivePdfState({ ...previous, syncedAt: previous?.syncedAt ?? "", plans: previous?.plans ?? {}, error: reason, errorAt: new Date().toISOString() }).catch(
      (saveError) => console.error("Unable to record Drive PDF sync failure", saveError),
    );
    throw error;
  }
}

/** 排程與後台「立即同步」用。 */
export function syncDrivePdfs(): Promise<DrivePdfSyncResult> {
  return exclusive(runSync);
}

/**
 * 後台用：立刻把某個方案換成 Drive 上的版本（業務剛指定檔案，或確認要蓋掉官網自己的版本）。
 * 用上次同步讀到的檔案清單，不用重新登入業務系統。
 */
export function replacePlanWithDrive(tripId: string, planId: string): Promise<DrivePlanState> {
  return exclusive(async () => {
    const key = drivePlanKey(tripId, planId);
    const { content } = await getSiteContentWithMeta();
    const trip = content.trips.find((item) => item.id === tripId);
    if (trip && isWithdrawnTrip(trip)) throw new TourFeedError("這個行程已下架，PDF 不跟 Drive 同步");
    const plan = trip?.plans.find((item) => item.id === planId);
    if (!plan || plan.documentType !== "pdf" || !tripPdfKeyFromDocumentUrl(plan.documentUrl)) {
      throw new TourFeedError("找不到這個方案的 PDF，請重新整理後再試");
    }
    const { state, links } = await readDrivePdfStateFresh();
    const previous = state?.plans[key];
    const driveId = links[key] ?? plan.driveFileId ?? (previous?.baseUrl === plan.documentUrl ? previous.driveId : undefined);
    const file = (await readDriveFiles())?.files.find((item) => item.id === driveId);
    if (!file) throw new TourFeedError("Drive 檔案清單裡找不到這個檔，請先按「立即同步」");

    const now = new Date().toISOString();
    let replaced;
    try {
      replaced = await replaceWithDrive(file, now);
    } catch (error) {
      console.error("Drive PDF replacement failed", file.id, error);
      throw new TourFeedError("從 Drive 下載失敗，可能是檔案沒有開放連結，請稍後再試");
    }
    const entry: DrivePlanState = {
      baseUrl: plan.documentUrl,
      ...(previous?.baseUrl === plan.documentUrl && previous.sourceName !== undefined ? { sourceName: previous.sourceName } : {}),
      driveId: file.id,
      driveName: file.name,
      drivePath: file.path,
      linkedBy: links[key] && links[key] !== "none" ? "manual" : "auto",
      ...replaced,
    };
    const latest = (await readDrivePdfStateFresh()).state;
    const next = { ...(latest ?? { syncedAt: "" }), plans: { ...(latest?.plans ?? {}), [key]: entry } };
    await saveDrivePdfState(next);
    await removeStaleDrivePdfs(latest, next, content);
    return entry;
  });
}
