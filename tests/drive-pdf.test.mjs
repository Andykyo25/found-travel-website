import assert from "node:assert/strict";
import test from "node:test";
import {
  applyDrivePdfs,
  autoLinkPlan,
  drivePathKey,
  drivePlanKey,
  drivePlanStatus,
  driveTime,
  findReplacement,
  holdVanishedFolders,
  fingerprintMatch,
  conflictsWithPdfSource,
  flattenDriveTree,
  isDraftPath,
  resolveBySiblings,
  siteDocumentTime,
  suggestDriveFile,
  uploadedAtFromKey,
  staleDrivePdfKeys,
} from "../lib/drive-pdf.ts";
import { readFile } from "node:fs/promises";

// 仿照業務系統 /api/itineraries-tree 的回應；檔名與編號是虛構的。
const tree = {
  id: "root0000000000",
  name: "11.韓國",
  path: "11.韓國",
  files: [],
  subfolders: [
    {
      id: "folder00000001",
      name: "2.釜山",
      path: "11.韓國 > 2.釜山",
      files: [
        { id: "busanTR0000001", name: "「釜慶邱」釜山五日.pdf", url: "https://drive.google.com/file/d/busanTR0000001/view", modifiedTime: "2026/11/27 17:01:53" },
        { id: "busanDoc000001", name: "報名須知.docx", modifiedTime: "2026/11/01 10:00:00" },
      ],
      subfolders: [],
    },
    {
      id: "folder00000002",
      name: "5.高=釜山",
      path: "11.韓國 > 5.高=釜山",
      files: [{ id: "busanKH0000001", name: "「釜慶邱」釜山五日.pdf", modifiedTime: "2026/11/20 09:00:00" }],
      subfolders: [
        {
          id: "folder00000003",
          name: "待修中",
          path: "11.韓國 > 5.高=釜山 > 待修中",
          files: [{ id: "busanDraft0001", name: "釜山「親子」五日.pdf", modifiedTime: "2026/11/25 16:32:41" }],
          subfolders: [],
        },
      ],
    },
  ],
};

test("flattens the folder tree into PDFs with Taipei times converted to UTC", () => {
  const files = flattenDriveTree(tree);
  assert.deepEqual(
    files.map((file) => [file.id, file.path, file.modified]),
    [
      ["busanTR0000001", "11.韓國 > 2.釜山", "2026-11-27T09:01:53.000Z"],
      ["busanKH0000001", "11.韓國 > 5.高=釜山", "2026-11-20T01:00:00.000Z"],
      ["busanDraft0001", "11.韓國 > 5.高=釜山 > 待修中", "2026-11-25T08:32:41.000Z"],
    ],
  );
  assert.equal(driveTime("not a date"), "");
  assert.deepEqual(flattenDriveTree({ files: [{ id: "../../etc", name: "x.pdf" }] }), []);
});

const files = flattenDriveTree(tree);

test("a read-only audit and the next sync agree on savings; a duplicate PDF resolves only through its sibling", async (t) => {
  const { S3Client } = await import("@aws-sdk/client-s3");
  const { previewDriveFingerprintImpact, syncDrivePdfs } = await import("../lib/drive-pdf-sync.ts");
  const { defaultSiteContent } = await import("../lib/site-content.ts");
  t.mock.property(process, "env", { ...process.env, FOUND_DESIGN_PREVIEW: "0", BUCKET_NAME: "test", BUCKET_ENDPOINT: "https://example.invalid",
    BUCKET_ACCESS_KEY_ID: "test", BUCKET_SECRET_ACCESS_KEY: "test", TOUR_FEED_EMAIL: "a", TOUR_FEED_PASSWORD: "b",
    TOUR_FEED_API_KEY: "c", TOUR_FEED_API_URL: "https://feed.example" });
  const bytes = (suffix) => Buffer.from("%PDF-" + suffix);
  const drive = new Map([["example000001", bytes("a")], ["example000002", bytes("b")], ["example000003", bytes("b")], ["example000004", bytes("d")]]);
  const site = new Map();
  const trip = { ...defaultSiteContent.trips[0], id: "sample", region: "大阪", badge: "日本", days: "5日", plans: [] };
  const state = { syncedAt: "2026-12-01T00:00:00Z", plans: {} };
  for (const [i, suffix, oldStatus] of [[1, "a", "ambiguous"], [2, "b", "ambiguous"], [3, "d", "unmatched"], [4, "b", "ambiguous"]]) {
    const key = "trip-pdfs/1780000000000-00000000-0000-0000-0000-00000000000" + i + ".pdf";
    const url = "/api/trip-pdf?key=" + key;
    site.set(key, bytes(suffix));
    trip.plans.push({ ...defaultSiteContent.trips[0].plans[0], id: "p" + i, airline: "長榮", title: "台北出發", documentType: "pdf", documentUrl: url,
      ...(i === 4 ? { driveFileId: "example000002", driveSourceUrl: url } : {}) });
    state.plans["sample:p" + i] = { baseUrl: url, problem: oldStatus, linkedBy: "", driveId: "", pdfKey: "", driveVersion: "" };
  }
  const stored = new Map([["drive-pdf/files.json", { fetchedAt: state.syncedAt, files: [] }], ["drive-pdf/state.json", state],
    ["drive-pdf/links.json", {}], ["content/site-content.json", { ...defaultSiteContent, trips: [trip] }]]);
  const writes = [];
  t.mock.method(S3Client.prototype, "send", async (command) => {
    const key = command.input.Key;
    if (command.constructor.name === "PutObjectCommand") {
      writes.push(key); stored.set(key, JSON.parse(command.input.Body)); return {};
    }
    if (command.constructor.name === "HeadObjectCommand") return { ContentLength: site.get(key).length, Metadata: { filename: "local.pdf" } };
    if (site.has(key)) return { Body: { transformToByteArray: async () => site.get(key) } };
    return { ETag: "test", Body: { transformToString: async () => JSON.stringify(stored.get(key)) } };
  });
  t.mock.method(globalThis, "fetch", async (url, init) => {
    url = new URL(url);
    if (url.hostname === "identitytoolkit.googleapis.com") return Response.json({ idToken: "test" });
    if (url.pathname === "/api/sales-files") return Response.json([{ id: "jp", name: "日本" }]);
    if (url.pathname === "/api/itineraries-tree") return Response.json({ path: "大阪", files:
      [...drive.keys()].map((id) => ({ id, name: id + ".pdf", modifiedTime: "2026/12/01 10:00:00" })) });
    const data = drive.get(url.searchParams.get("id"));
    if (!data) throw Error("Unexpected request");
    return init.headers?.Range ? new Response(data.slice(0, 1), { status: 206, headers: { "Content-Range": "bytes 0-0/" + data.length } }) : new Response(data);
  });
  const audit = await previewDriveFingerprintImpact();
  assert.deepEqual(writes, []);
  assert.deepEqual([audit.reviewedBefore, audit.reviewedAfter, audit.clearedByHash, audit.formerlyMissing], [3, 0, 3, 1]);
  await syncDrivePdfs();
  assert.deepEqual(writes, ["drive-pdf/files.json", "drive-pdf/state.json"]);
  const saved = stored.get("drive-pdf/state.json");
  assert.deepEqual(saved.fingerprintImpact, { reviewedBefore: 3, reviewedAfter: 0, clearedByHash: 3, formerlyMissing: 1 });
  // 兩個 Drive 檔內容相同：p4 匯入時指定了 example000002，剩下的 example000003 才是 p2 的；內容已相同，不必換檔。
  assert.equal(saved.plans["sample:p2"].driveId, "example000003");
  assert.equal(saved.plans["sample:p2"].verifiedBy, "sha256");
  assert.equal(saved.plans["sample:p2"].pdfKey, "");
  assert.equal(saved.plans["sample:p4"].verifiedBy, "import");
  await syncDrivePdfs();
  assert.equal(stored.get("drive-pdf/state.json").fingerprintImpact.clearedByHash, 0);
});

test("fingerprints require unique complete evidence even for renamed PDFs", () => {
  const a = { id: "a", sha256: "equal", size: 42 }, b = { id: "b", size: 42 };
  assert.equal(fingerprintMatch("equal", 42, [a, { ...b, size: 50 }]).file, a);
  assert.equal(fingerprintMatch("equal", 42, [a, b]).file, undefined);
  assert.equal(fingerprintMatch("equal", 42, [a, { ...b, sha256: "equal" }]).file, undefined);
  assert.equal(fingerprintMatch("equal", 42, [a, { ...b, sha256: "equal" }], "a").file, a);
  assert.equal(fingerprintMatch("different", 42, [a], "a").file, undefined);
  const trip = { days: "5日", region: "大阪", badge: "日本" };
  const plan = { departureAirport: "桃園", title: "台北出發", airline: "長榮航空" };
  for (const path of ["高雄出發", "大阪 > 華航", "大阪 > 六日", "韓國 > 釜山", "28.高/大阪"]) {
    assert.equal(conflictsWithPdfSource(trip, plan, { path, name: "新版.pdf" }), true, path);
  }
  // 「江南」的南不是台南出發；「濟州」是地名不是濟州航空；資料夾寫五天但檔名寫 6D4N 時看檔名。
  const china = { days: "6日", region: "江南", badge: "" };
  for (const path of ["02.大陸A > 2.江南／六 > 0.快閃6日", "02.大陸A > 3-5.江南＝CI > 1.江南"]) {
    assert.equal(conflictsWithPdfSource(china, { ...plan, airline: "中華航空" }, { path, name: "快閃江南CI六日遊.pdf" }), false, path);
  }
  assert.equal(conflictsWithPdfSource({ days: "5日", region: "濟州", badge: "韓國" }, { ...plan, airline: "易斯達航空" },
    { path: "11.韓國 > 1.濟州", name: "特惠濟州五日.pdf" }), false);
  assert.equal(conflictsWithPdfSource({ days: "6日", region: "吉隆坡", badge: "" }, { ...plan, airline: "亞洲航空" },
    { path: "05.新馬 > 2.吉隆坡 > 1.亞航五天", name: "精彩吉隆坡6D4N-亞航.pdf" }), false);
  // 讀不到內容的檔：大小不明又跟這份無關就不擋；同大小或檔名是候選才算不完整。
  const broken = { id: "x" };
  assert.equal(fingerprintMatch("equal", 42, [a, broken]).file, a);
  assert.equal(fingerprintMatch("equal", 42, [a, broken], undefined, ["x"]).file, undefined);
  assert.equal(fingerprintMatch("equal", 42, [a, { ...broken, size: 42 }]).file, undefined);
});
const plan = (overrides = {}) => ({ id: "p1", airline: "易斯達航空", title: "台北出發", departureAirport: "桃園", ...overrides });

test("links a site PDF to the Drive file with the same name, ignoring width and spaces", () => {
  const extra = [...files, { id: "seoul00000001", name: "首爾「冰柱節」六日.pdf", path: "10.首爾", modified: "" }];
  const found = autoLinkPlan(plan(), "首爾「冰柱節」 六日.PDF", extra);
  assert.equal("file" in found && found.file.id, "seoul00000001");
  // 旅展資料夾的檔名多了排序用的前綴，Drive 上沒有。
  const loose = autoLinkPlan(plan(), "更1.首爾「冰柱節」六日.pdf", extra);
  assert.equal("file" in loose && loose.file.id, "seoul00000001");
  // 批次匯入存的檔名帶著旅展資料夾的路徑。
  const withFolder = autoLinkPlan(plan(), "旅展行程/5.韓國 A/首爾/更1.首爾「冰柱節」六日.pdf", extra);
  assert.equal("file" in withFolder && withFolder.file.id, "seoul00000001");
  assert.deepEqual(autoLinkPlan(plan(), "沒有這個檔.pdf", extra), { problem: "unmatched" });
});

test("picks between same-named files by departure city, otherwise asks staff", () => {
  const fromKaohsiung = autoLinkPlan(plan({ title: "高雄出發", departureAirport: "高雄" }), "「釜慶邱」釜山五日.pdf", files);
  assert.equal("file" in fromKaohsiung && fromKaohsiung.file.id, "busanKH0000001");
  const fromTaipei = autoLinkPlan(plan(), "「釜慶邱」釜山五日.pdf", files);
  assert.equal("file" in fromTaipei && fromTaipei.file.id, "busanTR0000001");

  const twins = [
    { id: "twinA00000001", name: "精彩五日.pdf", path: "13.大阪 > 1.AK亞航", modified: "" },
    { id: "twinB00000001", name: "精彩五日.pdf", path: "13.大阪 > 2.VZ泰越捷", modified: "" },
  ];
  const unclear = autoLinkPlan(plan({ airline: "長榮航空" }), "精彩五日.pdf", twins);
  assert.equal("problem" in unclear && unclear.problem, "ambiguous");
  const byAirline = autoLinkPlan(plan({ airline: "泰國亞洲航空" }), "精彩五日.pdf", twins);
  assert.equal("file" in byAirline && byAirline.file.id, "twinA00000001");
});

test("uses words from the plan name to pick between same-named files, then the sibling's leftover", () => {
  const twins = [
    { id: "busanEarly0001", name: "「巨濟島」釜山五日.pdf", path: "11.韓國 > 2.釜山 > 早去晚回五天 > 一站(彩妝)", modified: "" },
    { id: "busanRegular01", name: "「巨濟島」釜山五日.pdf", path: "11.韓國 > 3.釜山=正航 > 一站(彩妝)", modified: "" },
  ];
  const early = autoLinkPlan(plan({ title: "台北出發・早去晚回" }), "「巨濟島」釜山五日.pdf", twins);
  assert.equal("file" in early && early.file.id, "busanEarly0001");
  const plain = autoLinkPlan(plan({ title: "台北出發" }), "「巨濟島」釜山五日.pdf", twins);
  assert.equal("problem" in plain && plain.problem, "ambiguous");
  assert.equal(resolveBySiblings(["busanEarly0001", "busanRegular01"], ["busanEarly0001"]), "busanRegular01");
  assert.equal(resolveBySiblings(["busanEarly0001", "busanRegular01"], []), null);
  assert.equal(resolveBySiblings(["a", "b", "c"], ["a"]), null);
});

test("dates the site's PDF by its 行程更新日 (end of that Taipei day), else by upload time", () => {
  const key = "trip-pdfs/1787791025337-37e1657f-5b3c-436b-89fe-d9c651eb6044.pdf";
  assert.equal(new Date(siteDocumentTime({ documentUpdatedAt: "2026-11-04" }, key)).toISOString(), "2026-11-04T15:59:59.000Z");
  assert.equal(siteDocumentTime({ documentUpdatedAt: "" }, key), 1787791025337);
  assert.equal(siteDocumentTime({}, key), 1787791025337);
});

test("suggests the closest Drive file only when days, bracket name and grade agree", () => {
  const drive = [
    { id: "vietnamStd0001", name: "1. (--)精彩北越5日-星宇.pdf", path: "07.河內 > 1.河內=JX", modified: "" },
    { id: "vietnamSix0001", name: "1. (--)精彩北越6日-越捷-台北出發.pdf", path: "07.河內 > 2.河內=VJ", modified: "" },
    { id: "seoulSkiTR0001", name: "(TR)首爾「滑雪」五日-AQUAFIELD高陽汗蒸幕.pdf", path: "10.首爾", modified: "" },
  ];
  assert.equal(suggestDriveFile("旅展行程/4.河內/10. (午晚)精彩北越5日-星宇.pdf", drive)?.id, "vietnamStd0001");
  // 快閃與精彩是不同等級、賞楓與滑雪是不同行程：名稱再像也不建議。
  assert.equal(suggestDriveFile("1. 快閃北越6日-越捷-台北出發.pdf", drive), null);
  assert.equal(suggestDriveFile("(TR)首爾「賞楓」五日-AQUAFIELD高陽汗蒸幕.pdf", drive), null);
  assert.equal(suggestDriveFile("東京河口湖溫泉螃蟹五日.pdf", drive), null);
});

test("finds a re-uploaded file with the same name in the same folder", () => {
  const previous = { driveName: "「釜慶邱」釜山五日.pdf", drivePath: "11.韓國 > 2.釜山" };
  assert.equal(findReplacement(previous, files)?.id, "busanTR0000001");
  assert.equal(findReplacement({ ...previous, drivePath: "11.韓國 > 9.別的" }, files), null);
  // 業務系統把資料夾名稱的空白從半形換成全形：還是同一個資料夾。
  assert.equal(findReplacement({ ...previous, drivePath: "11.韓　國 > 2. 釜山" }, files)?.id, "busanTR0000001");
});

const folder = (root, count, extra = {}) =>
  Array.from({ length: count }, (_, i) => ({ id: `${root.replace(/\W/g, "x")}file${String(i).padStart(6, "0")}`, name: `${i}.pdf`,
    path: `${root} > 1台北出發`, modified: "2026-12-01T00:00:00.000Z", ...extra }));

test("a folder renamed only in its spacing is not treated as vanished", () => {
  const before = [...folder("01.國  旅", 6), ...folder("11.韓國", 6)];
  const now = [...folder("01.國　旅", 6).map((file, i) => ({ ...file, id: `renamed${String(i).padStart(7, "0")}` })), ...folder("11.韓國", 6)];
  const result = holdVanishedFolders(now, before, "2026-12-08T07:43:00.000Z");
  assert.deepEqual(result.held, []);
  assert.equal(result.files, now);
  assert.equal(drivePathKey("01.國  旅 > 1台北出發"), drivePathKey("01.國　旅 > 1台北出發"));
});

test("keeps the last list of an unreadable folder for a week while the others sync", () => {
  const before = [...folder("01.國  旅", 6), ...folder("11.韓國", 6), ...folder("99.少", 3)];
  const now = folder("11.韓國", 6);
  const at = "2026-12-08T07:43:00.000Z";
  const first = holdVanishedFolders(now, before, at);
  assert.deepEqual(first.held, [{ root: "01.國  旅", since: at, files: 6 }]);
  assert.equal(first.files.length, 12);
  assert.ok(first.files.slice(6).every((file) => file.heldSince === at && file.path.startsWith("01.國  旅")));
  // 不到 5 個檔的資料夾不見了，照常當成拿掉。
  assert.ok(!first.files.some((file) => file.path.startsWith("99.少")));

  // 下一輪還是讀不到：從第一次讀不到的時間起算。
  const later = holdVanishedFolders(now, first.files, "2026-12-14T07:43:00.000Z");
  assert.deepEqual(later.held, [{ root: "01.國  旅", since: at, files: 6 }]);
  // 超過 7 天就不再沿用。
  assert.deepEqual(holdVanishedFolders(now, first.files, "2026-12-15T08:00:00.000Z"), { files: now, held: [] });
  // 原本的檔搬到別的資料夾（編號沒變）：是搬家不是不見。
  const moved = [...now, ...folder("01.國  旅", 6).map((file) => ({ ...file, path: "20.國內 > 台北" }))];
  assert.deepEqual(holdVanishedFolders(moved, before, at).held, []);
});

test("a sync with one unreadable folder still updates the rest", async (t) => {
  const { S3Client } = await import("@aws-sdk/client-s3");
  const { syncDrivePdfs } = await import("../lib/drive-pdf-sync.ts");
  const { defaultSiteContent } = await import("../lib/site-content.ts");
  t.mock.property(process, "env", { ...process.env, FOUND_DESIGN_PREVIEW: "0", BUCKET_NAME: "test", BUCKET_ENDPOINT: "https://example.invalid",
    BUCKET_ACCESS_KEY_ID: "test", BUCKET_SECRET_ACCESS_KEY: "test", TOUR_FEED_EMAIL: "a", TOUR_FEED_PASSWORD: "b",
    TOUR_FEED_API_KEY: "c", TOUR_FEED_API_URL: "https://feed.example" });
  const siteKey = "trip-pdfs/1780000000000-00000000-0000-0000-0000-000000000001.pdf";
  const url = "/api/trip-pdf?key=" + siteKey;
  const domestic = folder("01.國  旅", 6);
  const korea = { id: "koreaFile00001", name: "釜山五日.pdf", path: "11.韓國 > 2.釜山", modified: "2026-12-01T00:00:00.000Z" };
  const trip = { ...defaultSiteContent.trips[0], id: "sample", plans: [{ ...defaultSiteContent.trips[0].plans[0], id: "p1", documentType: "pdf", documentUrl: url }] };
  const tracked = (file) => ({ baseUrl: url, driveId: file.id, driveName: file.name, drivePath: file.path, linkedBy: "auto", driveVersion: file.modified, pdfKey: "" });
  const content = { ...defaultSiteContent, trips: [trip, { ...trip, id: "other" }] };
  const state = { syncedAt: "2026-12-04T06:38:00Z", plans: { "sample:p1": tracked(domestic[0]), "other:p1": tracked(korea) } };
  const stored = new Map([["drive-pdf/files.json", { fetchedAt: state.syncedAt, files: [...domestic, korea] }], ["drive-pdf/state.json", state],
    ["drive-pdf/links.json", {}], ["content/site-content.json", content]]);
  const fresh = Buffer.from("%PDF-new");
  t.mock.method(S3Client.prototype, "send", async (command) => {
    const key = command.input.Key;
    if (command.constructor.name === "PutObjectCommand") {
      stored.set(key, key.endsWith(".json") ? JSON.parse(command.input.Body) : command.input.Body);
      return {};
    }
    if (command.constructor.name === "HeadObjectCommand") return { ContentLength: 8, Metadata: { filename: "local.pdf" } };
    return { ETag: "test", Body: { transformToString: async () => JSON.stringify(stored.get(key) ?? null), transformToByteArray: async () => fresh } };
  });
  t.mock.method(globalThis, "fetch", async (input) => {
    const target = new URL(input);
    if (target.hostname === "identitytoolkit.googleapis.com") return Response.json({ idToken: "test" });
    if (target.pathname === "/api/sales-files") return Response.json([{ id: "kr", name: "１１＊韓國" }, { id: "tw", name: "０１＊國旅" }]);
    // 國旅的資料夾樹這次是空的；韓國那份 Drive 上有新版。
    if (target.pathname === "/api/itineraries-tree") {
      return Response.json(target.searchParams.get("fileName") === "１１＊韓國"
        ? { path: "11.韓國 > 2.釜山", files: [{ id: korea.id, name: korea.name, modifiedTime: "2026/12/07 10:00:00" }] }
        : { path: "01.國　旅", files: [], subfolders: [] });
    }
    if (target.searchParams.get("id") === korea.id) {
      downloads.push(korea.id);
      return new Response(fresh);
    }
    throw Error("Unexpected request " + target);
  });
  const downloads = [];
  t.mock.method(console, "error", () => {});
  const result = await syncDrivePdfs();
  assert.deepEqual(result.heldFolders, ["01.國  旅"]);
  const saved = stored.get("drive-pdf/state.json");
  assert.equal(saved.error, undefined);
  assert.deepEqual(saved.heldFolders.map((held) => held.root), ["01.國  旅"]);
  // 韓國照常同步：Drive 上的新版有去下載（單元測試環境換檔會在擷取每日行程時失敗，不影響這裡要驗的事）。
  assert.deepEqual(downloads, [korea.id]);
  const savedFiles = stored.get("drive-pdf/files.json").files;
  assert.equal(savedFiles.find((file) => file.id === korea.id).modified, "2026-12-07T02:00:00.000Z");
  // 國旅沿用上次的清單：方案照舊，不會變成「Drive 上沒有」。
  assert.equal(savedFiles.length, 7);
  assert.deepEqual(saved.plans["sample:p1"], state.plans["sample:p1"]);
});

test("recognises draft folders and upload times from storage keys", () => {
  assert.equal(isDraftPath("01.國  旅 > 4高雄出發 > 1日 > 待修中 > 封面&DM"), true);
  assert.equal(isDraftPath("11.韓國 > 2.釜山"), false);
  assert.equal(uploadedAtFromKey("trip-pdfs/1787791025337-37e1657f-5b3c-436b-89fe-d9c651eb6044.pdf"), 1787791025337);
  assert.equal(uploadedAtFromKey("elsewhere.pdf"), 0);
});

const oldUrl = "/api/trip-pdf?key=trip-pdfs%2F1787791025337-37e1657f-5b3c-436b-89fe-d9c651eb6044.pdf";
const newKey = "trip-pdfs/1795000000000-0f8fad5b-d9cb-469f-a165-70867728950e.pdf";
const content = {
  trips: [
    { id: "busan", plans: [{ id: "p1", documentType: "pdf", documentUrl: oldUrl }, { id: "p2", documentType: "pdf", documentUrl: oldUrl }] },
    { id: "other", plans: [{ id: "p1", documentType: "pdf", documentUrl: oldUrl }] },
  ],
};
const entry = (overrides = {}) => ({
  baseUrl: oldUrl,
  driveId: "busanTR0000001",
  driveName: "「釜慶邱」釜山五日.pdf",
  drivePath: "11.韓國 > 2.釜山",
  linkedBy: "auto",
  driveVersion: "2026-11-27T09:01:53.000Z",
  pdfKey: newKey,
  ...overrides,
});

test("shows the newer Drive PDF to visitors only for the plan it was synced for", () => {
  const state = { syncedAt: "2026-11-27T10:00:00.000Z", plans: { [drivePlanKey("busan", "p1")]: entry() } };
  const result = applyDrivePdfs(content, state, {});
  assert.equal(result.trips[0].plans[0].documentUrl, `/api/trip-pdf?key=${encodeURIComponent(newKey)}`);
  // 同一個行程的另一個方案、別的行程裡同名的方案 ID，都不受影響。
  assert.equal(result.trips[0].plans[1].documentUrl, oldUrl);
  assert.equal(result.trips[1], content.trips[1]);
});

test("stops overriding once staff upload another PDF or turn syncing off", () => {
  const key = drivePlanKey("busan", "p1");
  const replacedByStaff = { syncedAt: "x", plans: { [key]: entry({ baseUrl: "/api/trip-pdf?key=trip-pdfs%2Fsomething-else.pdf" }) } };
  assert.equal(applyDrivePdfs(content, replacedByStaff, {}), content);
  const state = { syncedAt: "x", plans: { [key]: entry() } };
  assert.equal(applyDrivePdfs(content, state, { [key]: "none" }), content);
  assert.equal(applyDrivePdfs(content, null, {}), content);
  // 原本的 PDF 就是最新的（沒有下載新檔）時也不換。
  assert.equal(applyDrivePdfs(content, { syncedAt: "x", plans: { [key]: entry({ pdfKey: "" }) } }, {}), content);
});

test("summarises each plan's state for the studio", () => {
  const key = drivePlanKey("busan", "p1");
  const plan1 = content.trips[0].plans[0];
  assert.equal(drivePlanStatus("busan", plan1, null, {}), "unchecked");
  assert.equal(drivePlanStatus("busan", plan1, { syncedAt: "x", plans: { [key]: entry() } }, {}), "replaced");
  assert.equal(drivePlanStatus("busan", plan1, { syncedAt: "x", plans: { [key]: entry({ pdfKey: "" }) } }, {}), "current");
  assert.equal(drivePlanStatus("busan", plan1, { syncedAt: "x", plans: { [key]: entry({ problem: "missing" }) } }, {}), "missing");
  assert.equal(drivePlanStatus("busan", plan1, { syncedAt: "x", plans: { [key]: entry({ baseUrl: "elsewhere" }) } }, {}), "changed-on-site");
  assert.equal(drivePlanStatus("busan", plan1, null, { [key]: "none" }), "off");
});

test("removes a Drive PDF only once nothing shows it any more", () => {
  const pdf = (n) => `trip-pdfs/17${String(n).padStart(11, "0")}-123e4567-e89b-12d3-a456-426614174000.pdf`;
  const entry = (pdfKey) => ({ baseUrl: "", driveId: "", driveName: "", drivePath: "", linkedBy: "auto", driveVersion: "", pdfKey });
  const previous = { plans: { "t1:p1": entry(pdf(1)), "t1:p2": entry(pdf(2)), "t2:p1": entry(pdf(3)), "t3:p1": entry("") } };

  // p1 換成新版、t2 不再同步（下架或關掉連動）、p2 沒變。
  const next = { plans: { "t1:p1": entry(pdf(4)), "t1:p2": entry(pdf(2)), "t3:p1": entry("") } };
  assert.deepEqual(staleDrivePdfKeys(previous, next, new Set()), { keys: [pdf(1), pdf(3)], tooMany: false });

  // 官網內容自己也用到的檔不刪；第一次同步沒有上次紀錄，也沒有要刪的。
  assert.deepEqual(staleDrivePdfKeys(previous, next, new Set([pdf(3)])).keys, [pdf(1)]);
  assert.deepEqual(staleDrivePdfKeys(null, next, new Set()).keys, []);
});

test("skips the cleanup when an unusual number of Drive PDFs would go at once", () => {
  const pdf = (n) => `trip-pdfs/17${String(n).padStart(11, "0")}-123e4567-e89b-12d3-a456-426614174000.pdf`;
  const entry = (pdfKey) => ({ baseUrl: "", driveId: "", driveName: "", drivePath: "", linkedBy: "auto", driveVersion: "", pdfKey });
  const many = (count) => ({ plans: Object.fromEntries(Array.from({ length: count }, (_, i) => [`t${i}:p`, entry(pdf(i))])) });

  // 讀不到內容、整份紀錄變空：不刪。
  assert.equal(staleDrivePdfKeys(many(100), { plans: {} }, new Set()).tooMany, true);
  // 少量（20 個以內）或不到一半：照常刪。
  assert.equal(staleDrivePdfKeys(many(20), { plans: {} }, new Set()).tooMany, false);
  const half = { plans: Object.fromEntries(Object.entries(many(100).plans).slice(0, 50)) };
  assert.equal(staleDrivePdfKeys(many(100), half, new Set()).tooMany, false);
});

test("Drive sync skips withdrawn trips and cleans up after saving its record", async () => {
  const sync = await readFile(new URL("../lib/drive-pdf-sync.ts", import.meta.url), "utf8");
  assert.match(sync, /function planJobs[\s\S]*?return listedTrips\(trips\)/);
  assert.match(sync, /if \(trip && isWithdrawnTrip\(trip\)\) throw new TourFeedError/);
  // 先存紀錄、再刪檔：紀錄永遠不會指向已刪掉的檔。
  assert.match(sync, /await saveDrivePdfState\(state\);[\s\S]*?removed: await removeStaleDrivePdfs\(previous, state, content\)/);
  assert.match(sync, /await saveDrivePdfState\(next\);\s*await removeStaleDrivePdfs\(latest, next, content\);/);
});
