/**
 * 團期「待確認」：哪些可以在不配錯的前提下改成自動套用（團期同步時呼叫，也給唯讀試算用）。
 *
 * 一個待確認行程要全部過關才自動套用：
 * 1. 門檻：名稱對得上；地區對得上，或行程 PDF 放在同一個動態檔的資料夾（Drive「17.長程B」＝動態檔「１７＊長程Ｂ」）
 *    且路徑寫了商品名；看得出航空；商品還有未來的團，依方案（出發地、航空、適用日期）過濾後也還有團。
 * 2. 佐證（跟名稱無關的證據）：PDF 位置如上，或官網既有團期過半同日同價。
 * 3. 候選裡只剩一個過門檻的商品；PDF 路徑沒有同時寫到另一個候選。
 * 4. 商品沒有套用在別的行程上。被好幾個待確認行程搶的商品（例如「江西」同時是精彩江西、江西賞楓、江西賞花的首選），
 *    要每個行程都過 1–3，而且依方案分到的團不完全一樣，才一起套用；每個行程只拿自己方案收的團（賞楓只拿楓葉季的）。
 */
import type { Trip } from "./site-content";
import type { DriveFile, DrivePdfLinks, DrivePdfState } from "./drive-pdf";
import { conflictsWithPdfSource, drivePlanKey, findReplacement } from "./drive-pdf";
import { feedAirlineAliases, type TripMatch } from "./tour-feed-match";
import { planWindow } from "./plan-window";
import {
  departuresForPlans,
  feedAirlineCodes,
  pdfEvidenceReason,
  resolveFeedLinks,
  type FeedLinks,
  type FeedSnapshot,
  type FeedSnapshotProduct,
} from "./tour-feed-overlay";

export { pdfEvidenceReason };

export type ReviewVerdict = "safe" | "review";

export type ReviewRow = {
  tripId: string;
  title: string;
  /** 為什麼原本進待確認。 */
  why: string;
  verdict: ReviewVerdict;
  key: string;
  evidence: string[];
  blockers: string[];
};

/** main 目前的套用規則（人工指定優先，其餘只套 auto）。試算比較用。 */
export function mainResolvedFeedLinks(snapshot: FeedSnapshot, links: FeedLinks) {
  const known = new Set(snapshot.products.map((product) => product.key));
  const resolved = new Map<string, string>();
  for (const match of snapshot.matches) if (match.status === "auto" && !(match.tripId in links)) resolved.set(match.tripId, match.candidates[0].key);
  for (const [tripId, key] of Object.entries(links)) {
    if (key !== "none" && known.has(key)) resolved.set(tripId, key);
    else resolved.delete(tripId);
  }
  return resolved;
}

const dayTime = (date: string) => {
  const [year, month, day] = date.slice(0, 10).split("/").map(Number);
  return Date.UTC(year, month - 1, day);
};

function airlineCodesIn(text: string) {
  const words = new Set(text.normalize("NFKC").toUpperCase().match(/(?<![A-Z0-9])[A-Z0-9]{2}(?![A-Z0-9])/g) ?? []);
  return feedAirlineCodes.filter((code) => words.has(code) || feedAirlineAliases(code).some((alias) => text.includes(alias)));
}

const label = (product: FeedSnapshotProduct) => product.name.split("·")[0].replace(/[A-Za-z]+$/, "").replace(/[\s　、，,／/・+＋&＆]/g, "");
const gradeWords = ["超值", "精彩", "豪華", "特惠", "尊爵", "樂活", "歡樂", "親子", "快閃", "全覽", "經典"];
const squash = (text: string) => text.normalize("NFKC").replace(/[\s　]/g, "").toUpperCase();

function inOrder(name: string, text: string) {
  let from = 0;
  for (const char of name) {
    const at = text.indexOf(char, from);
    if (at === -1) return false;
    from = at + 1;
  }
  return true;
}

/** Drive 第一層資料夾（「12.東京」）就是動態檔的檔名（「１２＊東京」）。 */
function sameFeedFile(path: string, product: FeedSnapshotProduct) {
  const folder = /^(\d+)[.．、]?\s*([^>/]+?)\s*(?:>|\/|$)/.exec(path.normalize("NFKC").trim());
  const file = /^(\d+)\*(.+)$/.exec(squash(product.file));
  return Boolean(folder && file && Number(folder[1]) === Number(file[1]) && squash(folder[2]) === file[2]);
}

/** Drive 路徑有沒有寫到這個商品：名稱出現在資料夾或檔名；簡寫（雪+墨）只看檔名、要依序出現；等級用語要連地區一起出現。 */
function pathNames(path: string, product: FeedSnapshotProduct) {
  const name = squash(label(product));
  if (!name) return false;
  const text = squash(path);
  const fileName = squash(path.slice(path.lastIndexOf("/") + 1));
  if (gradeWords.includes(name)) return text.includes(name) && text.includes(squash(product.region.replace(/全覽$/, "")));
  return text.includes(name) || (name.length >= 2 && inOrder(name, fileName));
}

const proven = (reasons: string[]) => reasons.some((reason) => Number(/^已有團期吻合 (\d+)%/.exec(reason)?.[1] ?? 0) >= 50);

/** 用 matchTrips 的條件重判：如果不是被「兩個行程同時認領」降級，它本來會是 auto。 */
function wouldBeAuto(match: TripMatch) {
  const [best, second] = match.candidates;
  if (!best) return false;
  return (best.reasons.includes("地區") || proven(best.reasons)) && best.score >= 6 && best.score - (second?.score ?? -Infinity) >= 1;
}

function whyReview(match: TripMatch | undefined, claimedTwice: boolean) {
  const [best, second] = match?.candidates ?? [];
  if (!best) return "沒有候選";
  if (claimedTwice) return "多個行程搶同一商品";
  if (!best.reasons.includes("地區") && !proven(best.reasons)) return "地區沒對上";
  if (best.score < 6) return "分數不足";
  if (second && best.score - second.score < 1) return "前兩名太接近";
  return "其他";
}

type Input = {
  trips: Trip[];
  snapshot: FeedSnapshot;
  links: FeedLinks;
  pdf: { state: DrivePdfState | null; files: DriveFile[] };
  todayTime: number;
};

type Pick1 = { key: string; evidence: string[]; codes: Set<string>; seasonal: boolean; blockers: string[] };

export function reviewFeedMatches(input: Input): { rows: ReviewRow[]; appliedNow: number } {
  const { trips, snapshot, links, pdf, todayTime } = input;
  const products = new Map(snapshot.products.map((product) => [product.key, product]));
  const matches = new Map(snapshot.matches.map((match) => [match.tripId, match]));
  const resolved = resolveFeedLinks(snapshot, links, trips);
  const files = new Map(pdf.files.map((file) => [file.id, file]));
  const rawClaims = new Map<string, number>();
  // 每個商品是哪些行程的首選或已套用。
  const owners = new Map<string, Set<string>>();
  const own = (key: string, tripId: string) => owners.set(key, (owners.get(key) ?? new Set<string>()).add(tripId));
  for (const match of snapshot.matches) {
    if (match.status !== "none" && match.candidates[0] && links[match.tripId] !== "none") own(match.candidates[0].key, match.tripId);
    if (wouldBeAuto(match)) rawClaims.set(match.candidates[0].key, (rawClaims.get(match.candidates[0].key) ?? 0) + 1);
  }
  for (const [tripId, key] of resolved) own(key, tripId);

  const pending = trips.filter((trip) => !resolved.has(trip.id) && !(trip.id in links) && !trip.feedProductKey && matches.get(trip.id)?.status === "review");

  // 第一輪：每個行程各自看，挑出唯一過門檻、有佐證的商品。
  const picks = new Map<string, Pick1>();
  const rows = new Map<string, ReviewRow>();
  for (const trip of pending) {
    const match = matches.get(trip.id)!;
    const paths = trip.plans.flatMap((plan) => {
      const entry = pdf.state?.plans[drivePlanKey(trip.id, plan.id)];
      if (!entry?.driveId || entry.baseUrl !== plan.documentUrl || !entry.linkedBy) return [];
      const file = files.get(entry.driveId);
      return [`${file?.path ?? entry.drivePath}/${file?.name ?? entry.driveName}`];
    });
    const planCodes = new Set(trip.plans.flatMap((plan) => airlineCodesIn(plan.airline)));
    const pathCodes = new Set(paths.flatMap(airlineCodesIn));
    // 「正班機」「航班詳見行程」的方案什麼航空都收：這時要靠 PDF 路徑寫的航空把關。
    const vaguePlan = trip.plans.some((plan) => airlineCodesIn(plan.airline).length === 0);
    const seasonal = trip.plans.every((plan) => planWindow(plan.title) !== null);
    const evaluate = (key: string, reasons: string[]) => {
      const product = products.get(key);
      const blockers: string[] = [];
      const evidence: string[] = [];
      if (!product) return { blockers: ["商品已不在動態檔"], evidence, codes: new Set<string>(), strong: false, product };
      const future = product.departures.filter((departure) => dayTime(departure.date) >= todayTime);
      const datesProven = proven(reasons);
      const pdfPlaced = paths.some((path) => sameFeedFile(path, product) && pathNames(path, product));
      const named = reasons.includes("名稱") || reasons.includes("名稱簡寫");
      if (!named && !datesProven && !pdfPlaced) blockers.push("名稱只是相近或只對上標記");
      if (!reasons.includes("地區") && !datesProven && !pdfPlaced) blockers.push("地區沒對上");
      const mine = departuresForPlans(trip.plans, future);
      if (vaguePlan) {
        const known = new Set([...planCodes, ...pathCodes]);
        if (pathCodes.size === 0) blockers.push("有方案看不出航空，PDF 路徑也沒寫");
        else if (mine.some((departure) => !known.has(departure.airline))) blockers.push("有方案看不出航空，商品有 PDF 沒寫的航空");
      }
      if (future.length === 0) blockers.push("沒有未來團期");
      else if (mine.length === 0) blockers.push("依方案（出發地、航空、日期）過濾後沒有團");
      else evidence.push(mine.length === future.length ? `${mine.length} 團全部符合方案` : `依方案分到 ${mine.length}/${future.length} 團`);
      if (pdfPlaced) evidence.push("PDF 在同一動態檔資料夾且寫了商品名");
      if (datesProven) evidence.push("既有團期過半吻合");
      if (reasons.includes("起價相同")) evidence.push("起價相同");
      const codes = new Set(mine.map((departure) => `${departure.code}|${departure.date}`));
      return { blockers, evidence, codes, strong: pdfPlaced || datesProven, product };
    };

    const evaluated = match.candidates.map((candidate) => ({ candidate, ...evaluate(candidate.key, candidate.reasons) }));
    const passing = evaluated.filter((item) => item.blockers.length === 0 && item.strong);
    const best = evaluated[0];
    const why = whyReview(match, (rawClaims.get(best?.candidate.key ?? "") ?? 0) > 1);
    const base = { tripId: trip.id, title: trip.title, why };
    if (passing.length !== 1) {
      const blockers = passing.length > 1 ? ["不只一個候選過門檻"] : best?.blockers.length ? best.blockers : best ? ["沒有跟名稱無關的佐證"] : ["沒有候選"];
      rows.set(trip.id, { ...base, verdict: "review", key: best?.candidate.key ?? "", evidence: best?.evidence ?? [], blockers });
      continue;
    }
    const chosen = passing[0];
    const blockers = evaluated.some((item) => item !== chosen && item.product && paths.some((path) => pathNames(path, item.product!)))
      ? ["PDF 路徑也寫了另一個候選"] : [];
    picks.set(trip.id, { key: chosen.candidate.key, evidence: chosen.evidence, codes: chosen.codes, seasonal, blockers });
    rows.set(trip.id, { ...base, verdict: blockers.length ? "review" : "safe", key: chosen.candidate.key, evidence: chosen.evidence, blockers });
  }

  // 第二輪：商品被別的行程用掉或搶的。全部是待確認、各自都過關、分到的團不完全一樣，才一起套用。
  const firstPass = new Map(rows);
  for (const [tripId, pick] of picks) {
    const row = firstPass.get(tripId)!;
    if (row.verdict !== "safe") continue;
    const others = [...(owners.get(pick.key) ?? [])].filter((id) => id !== tripId);
    if (others.length === 0) continue;
    const blocked = (reason: string) => rows.set(tripId, { ...row, verdict: "review", blockers: [reason] });
    if (others.some((id) => resolved.has(id))) { blocked("商品已套用在別的行程"); continue; }
    if (others.some((id) => picks.get(id)?.key !== pick.key || firstPass.get(id)?.verdict !== "safe")) { blocked("商品也是別的行程的首選"); continue; }
    // 動態檔分不出同一團屬於哪個行程，所以分到的團不能重疊；
    // 唯一例外是季節限定（每個方案都寫了適用日期）的行程，它的團完全落在另一個行程裡（賞楓 ⊂ 精彩江西）。
    // 兩邊團完全一樣、或兩邊都是季節限定，就分不出誰是誰。
    const within = (inner: Pick1, outer: Pick1) => inner.seasonal && !outer.seasonal && inner.codes.size < outer.codes.size &&
      [...inner.codes].every((code) => outer.codes.has(code));
    const clash = others.some((id) => {
      const other = picks.get(id)!;
      const overlap = [...pick.codes].some((code) => other.codes.has(code));
      return overlap && !within(pick, other) && !within(other, pick);
    });
    if (clash) { blocked("跟別的行程分到重疊的團（不是季節限定）"); continue; }
    rows.set(tripId, { ...row, evidence: [...row.evidence, `與 ${others.length} 個行程依方案分配`] });
  }
  // 群組裡只要有一個沒過，整組都不套（不然沒過的那個行程會少了它該有的團，留給人一起看）。
  for (const [tripId, pick] of picks) {
    const row = rows.get(tripId)!;
    if (row.verdict !== "safe") continue;
    const others = [...(owners.get(pick.key) ?? [])].filter((id) => id !== tripId);
    if (others.some((id) => rows.get(id)?.verdict !== "safe")) rows.set(tripId, { ...row, verdict: "review", blockers: ["同商品的其他行程還要人確認"] });
  }
  return { rows: pending.map((trip) => rows.get(trip.id)!), appliedNow: resolved.size };
}

/**
 * 團期同步用：把判定「安全」的待確認改成自動套用。
 * 選中的商品排到候選第一位（套用時看第一位），並標上佐證：overlay 看到這個標記就依方案過濾團期。
 */
export function promoteSafeMatches(input: Input): TripMatch[] {
  const safe = new Map(reviewFeedMatches(input).rows.filter((row) => row.verdict === "safe").map((row) => [row.tripId, row.key]));
  return input.snapshot.matches.map((match) => {
    const key = safe.get(match.tripId);
    if (!key) return match;
    const chosen = match.candidates.find((candidate) => candidate.key === key)!;
    return {
      tripId: match.tripId,
      status: "auto",
      candidates: [{ ...chosen, reasons: [...chosen.reasons, pdfEvidenceReason] }, ...match.candidates.filter((candidate) => candidate !== chosen)],
    };
  });
}

/**
 * 這個分支合併後，正式站會有哪些變化（試算腳本用）：
 * 團期：跟 main 比，哪些行程換了或少了商品、哪些因 Drive 佐證改成自動套用。
 * PDF：既有的自動綁定照舊沿用；列出路徑看起來有矛盾的（只提醒，不會動）以及檔案編號換掉、可用同資料夾同名檔接回的。
 */
export function branchImpact(input: Input & { pdf: { links: DrivePdfLinks } }) {
  const { trips, snapshot, links, pdf, todayTime } = input;
  const before = mainResolvedFeedLinks(snapshot, links);
  const promoted = { ...snapshot, matches: promoteSafeMatches(input) };
  const after = resolveFeedLinks(promoted, links, trips);
  const tag = (trip: Trip, key: string) => ({ tripId: trip.id, title: trip.title, key });
  const feedLost = trips.filter((trip) => before.has(trip.id) && after.get(trip.id) !== before.get(trip.id)).map((trip) => tag(trip, before.get(trip.id)!));
  const feedGained = trips.filter((trip) => !before.has(trip.id) && after.has(trip.id)).map((trip) => tag(trip, after.get(trip.id)!));
  // 後台「待確認」分頁的算法（app/studio/tour-feed/page.tsx）：沒有套用、狀態待確認、沒有設成不套用。
  const studioReview = (applied: Map<string, string>, matches: TripMatch[]) => {
    const status = new Map(matches.map((match) => [match.tripId, match.status]));
    return trips.filter((trip) => !applied.has(trip.id) && links[trip.id] !== "none" && (trip.feedProductKey || status.get(trip.id) === "review")).length;
  };
  const reviewBefore = studioReview(before, snapshot.matches);
  const reviewAfter = studioReview(after, promoted.matches);
  void todayTime;

  const files = new Map(pdf.files.map((file) => [file.id, file]));
  const pdfConflicts: { title: string; path: string }[] = [];
  let vanished = 0, recovered = 0;
  for (const trip of trips) for (const plan of trip.plans) {
    const key = drivePlanKey(trip.id, plan.id);
    const entry = pdf.state?.plans[key];
    if (!entry || entry.baseUrl !== plan.documentUrl || entry.linkedBy !== "auto" || pdf.links[key]) continue;
    const file = files.get(entry.driveId);
    if (!file) {
      vanished++;
      if (findReplacement(entry, pdf.files)) recovered++;
      continue;
    }
    if (conflictsWithPdfSource(trip, plan, file)) pdfConflicts.push({ title: `${trip.title}／${plan.airline} ${plan.title}`, path: `${file.path}/${file.name}` });
  }
  return { feedLost, feedGained, reviewBefore, reviewAfter, pdfConflicts, pdfAutoLinkVanished: vanished, pdfAutoLinkRecovered: recovered };
}
