// 團期待確認試算（唯讀）。只呼叫 Bucket 的讀取（GetObject），不同步、不寫入任何配對。
// 用法：npm run sync:preview-feed [-- --save <資料夾>] [-- --from <資料夾>] [-- --csv <檔案>]
//  --save：把讀到的五份資料存到本機資料夾，之後用 --from 離線重算。
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { isRailwayStorageConfigured, readSiteContentObject, readTourFeedObject } from "../lib/railway-storage.ts";
import { normalizeSiteContent } from "../lib/site-content.ts";
import { taipeiTodayTime } from "../lib/trip-values.ts";
import { branchImpact, reviewFeedMatches } from "../lib/tour-feed-review.ts";

const arg = (name) => {
  const at = process.argv.indexOf(name);
  return at === -1 ? "" : process.argv[at + 1] ?? "";
};
const names = ["content", "snapshot", "links", "pdfState", "pdfLinks", "pdfFiles"];

async function load() {
  const from = arg("--from");
  if (from) return Object.fromEntries(await Promise.all(names.map(async (name) => [name, JSON.parse(await readFile(path.join(from, `${name}.json`), "utf8"))])));
  if (!isRailwayStorageConfigured()) throw new Error("沒有 Bucket 連線（.env.local 的 BUCKET_*）");
  const [content, ...rest] = await Promise.all([readSiteContentObject().then((result) => result?.value ?? null), ...names.slice(1).map((name) => readTourFeedObject(name))]);
  const data = Object.fromEntries(names.map((name, index) => [name, index === 0 ? content : rest[index - 1]]));
  const save = arg("--save");
  if (save) {
    await mkdir(save, { recursive: true });
    for (const name of names) await writeFile(path.join(save, `${name}.json`), JSON.stringify(data[name]));
  }
  return data;
}

try {
  const data = await load();
  if (!data.content || !data.snapshot) throw new Error("讀不到行程內容或團期快照");
  const trips = normalizeSiteContent(data.content).trips;
  const links = data.links ?? {};
  const pdf = { state: data.pdfState, links: data.pdfLinks ?? {}, files: data.pdfFiles?.files ?? [] };
  const { rows, appliedNow } = reviewFeedMatches({ trips, snapshot: data.snapshot, links, pdf, todayTime: taipeiTodayTime() });
  const count = (list, pick) => Object.entries(list.reduce((acc, row) => ({ ...acc, [pick(row)]: (acc[pick(row)] ?? 0) + 1 }), {})).sort((a, b) => b[1] - a[1]);
  const impact = branchImpact({ trips, snapshot: data.snapshot, links, pdf, todayTime: taipeiTodayTime() });
  console.log(JSON.stringify({
    snapshotSyncedAt: data.snapshot.syncedAt,
    trips: trips.length,
    appliedNow,
    pendingReview: rows.length,
    verdicts: count(rows, (row) => row.verdict),
    why: count(rows, (row) => row.why),
    blockers: count(rows.filter((row) => row.verdict === "review"), (row) => row.blockers[0] ?? "?"),
    afterMerge: {
      feedLost: impact.feedLost.length,
      feedGained: impact.feedGained.length,
      studioReview: `${impact.reviewBefore} → ${impact.reviewAfter}`,
      pdfConflictsKept: impact.pdfConflicts.length,
      pdfAutoLinkVanished: impact.pdfAutoLinkVanished,
      pdfAutoLinkRecovered: impact.pdfAutoLinkRecovered,
    },
  }, null, 2));
  const csv = arg("--csv");
  if (csv) {
    const cell = (value) => `"${String(value).replaceAll('"', '""')}"`;
    const lines = [["判定", "行程", "原因", "建議商品", "佐證", "擋下原因"].map(cell).join(",")];
    for (const row of [...rows].sort((a, b) => a.verdict.localeCompare(b.verdict)))
      lines.push([row.verdict, row.title, row.why, row.key, row.evidence.join("、"), row.blockers.join("、")].map(cell).join(","));
    lines.push("", [cell("合併後失去團期的行程"), cell("原本套用的商品")].join(","));
    for (const lost of impact.feedLost) lines.push([lost.title, lost.key].map(cell).join(","));
    lines.push("", [cell("合併後改成自動套用的行程"), cell("商品")].join(","));
    for (const gained of impact.feedGained) lines.push([gained.title, gained.key].map(cell).join(","));
    lines.push("", [cell("PDF 路徑看起來有矛盾（照舊沿用，只提醒）"), cell("Drive 路徑")].join(","));
    for (const item of impact.pdfConflicts) lines.push([item.title, item.path].map(cell).join(","));
    await writeFile(csv, "﻿" + lines.join("\n"));
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
