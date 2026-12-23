import assert from "node:assert/strict";
import test from "node:test";
import { S3Client } from "@aws-sdk/client-s3";
import {
  clearPublicContentCache,
  defaultSiteContent,
  getSiteContent,
  getSiteContentIfAvailable,
  saveSiteContent,
} from "../lib/site-content.ts";
import { saveTourFeedLink, saveTourFeedSnapshot } from "../lib/tour-feed-store.ts";
import { tripDestinations } from "../lib/destinations.ts";
import { edgeCacheHeaders, edgeCachedPaths, edgeCacheSeconds } from "../lib/edge-cache.ts";

// 假的 Bucket：記下讀取次數，可以改內容、讓它失敗，或讓讀取停在半路。
function fakeBucket(t) {
  t.mock.property(process, "env", { ...process.env, BUCKET_NAME: "test", BUCKET_ENDPOINT: "https://example.invalid", BUCKET_ACCESS_KEY_ID: "test", BUCKET_SECRET_ACCESS_KEY: "test" });
  t.mock.timers.enable({ apis: ["Date"], now: Date.UTC(2026, 10, 10) });
  t.mock.method(console, "error", () => {});
  clearPublicContentCache();
  t.after(clearPublicContentCache);
  const bucket = { reads: 0, trips: defaultSiteContent.trips, brand: "第一版", down: false, gate: null };
  t.mock.method(S3Client.prototype, "send", async (command) => {
    if (command.constructor.name !== "GetObjectCommand") return { ETag: '"saved"' };
    // 團期與行程 PDF 同步的結果另外存放，這裡只數發布內容的讀取；假 Bucket 裡沒有同步結果。
    if (/^(tour-feed|drive-pdf)\//.test(String(command.input?.Key))) throw Object.assign(new Error("missing"), { name: "NoSuchKey" });
    bucket.reads += 1;
    const brand = bucket.brand;
    if (bucket.gate) await bucket.gate;
    if (bucket.down) throw new Error("simulated storage outage");
    // 和真的 Bucket 一樣：內容不同，ETag 就不同。
    return { ETag: `"${brand}"`, Body: { transformToString: async () => JSON.stringify({ ...defaultSiteContent, trips: bucket.trips, brandName: brand }) } };
  });
  return bucket;
}
const settle = () => new Promise((resolve) => setImmediate(resolve));

test("visitors see days with a unit even when the studio only has a number", async (t) => {
  const bucket = fakeBucket(t);
  const [first, second] = defaultSiteContent.trips;
  // 後台天數只填「5」：原本行程頁、首頁卡片與團期表都會少一個「日」（「大阪 5團體行程」）。
  bucket.trips = [{ ...first, days: "5" }, { ...second, days: "6天4夜" }];
  assert.deepEqual((await getSiteContent()).trips.map((trip) => trip.days), ["5日", "6天4夜"]);
});

test("unchanged content is assembled once, and a new version, a new day or new feed data replaces it", async (t) => {
  const bucket = fakeBucket(t);
  const [first] = defaultSiteContent.trips;
  const dates = [{ id: "a", date: "2026/11/10", price: "10,000" }, { id: "b", date: "2026/12/01", price: "20,000" }];
  bucket.trips = [{ ...first, days: "5日", priceMode: "auto", departures: dates }];
  const start = await getSiteContent();
  assert.equal(await getSiteContent(), start, "同一份內容直接沿用");
  assert.equal(tripDestinations(start.trips), tripDestinations((await getSiteContent()).trips), "目的地分組也只算一次");
  assert.match(start.trips[0].price, /10,000/);

  // 重讀到同一版：仍然沿用。
  t.mock.timers.tick(31_000);
  await getSiteContent(); await settle();
  assert.equal(bucket.reads, 2);
  assert.equal(await getSiteContent(), start);

  // 換新版：馬上換掉。
  bucket.brand = "第二版";
  t.mock.timers.tick(31_000);
  await getSiteContent(); await settle();
  assert.equal((await getSiteContent()).brandName, "第二版");

  // 內容沒變、日期換了：已出發的團不能再拿來算起價。
  t.mock.timers.tick(24 * 60 * 60_000);
  const nextDay = await getSiteContent();
  assert.match(nextDay.trips[0].price, /20,000/);
  assert.equal(tripDestinations(nextDay.trips)[0].lowestPrice, 20000);

  // 業務系統同步了新團期：馬上套用；同一天內同步停擺超過 72 小時：馬上停用。
  t.after(async () => { await saveTourFeedLink(first.id, null).catch(() => {}); await saveTourFeedSnapshot({ syncedAt: new Date(0).toISOString(), products: [], matches: [] }).catch(() => {}); });
  const product = { key: "p", file: "f", region: first.region, name: "x", days: 5, departures: [{ code: "X1", date: "2026/12/20", price: 33000, status: "open", airline: "CI", from: "" }] };
  await saveTourFeedLink(first.id, "p");
  await saveTourFeedSnapshot({ syncedAt: new Date(Date.now() - 71 * 60 * 60_000).toISOString(), products: [product], matches: [] });
  assert.match((await getSiteContent()).trips[0].price, /33,000/);
  t.mock.timers.tick(2 * 60 * 60_000);
  assert.match((await getSiteContent()).trips[0].price, /20,000/);
});

test("visitors within 30 seconds share one bucket read", async (t) => {
  const bucket = fakeBucket(t);
  assert.equal((await getSiteContent()).brandName, "第一版");
  t.mock.timers.tick(29_000);
  await getSiteContent(); await getSiteContentIfAvailable();
  assert.equal(bucket.reads, 1);
});

test("a visitor after 30 seconds is answered at once and the refresh happens behind them", async (t) => {
  const bucket = fakeBucket(t);
  await getSiteContent();
  bucket.brand = "第二版";
  let open; bucket.gate = new Promise((resolve) => { open = resolve; });
  t.mock.timers.tick(31_000);
  // Bucket 還沒回應，這位訪客已經拿到內容（舊的那份）。
  assert.equal((await getSiteContent()).brandName, "第一版");
  assert.equal((await getSiteContent()).brandName, "第一版");
  assert.equal(bucket.reads, 2, "同時間只重讀一次");
  open(); await settle();
  assert.equal((await getSiteContent()).brandName, "第二版");
  assert.equal(bucket.reads, 2);
});

test("content older than ten minutes is never served without re-reading", async (t) => {
  const bucket = fakeBucket(t);
  await getSiteContent();
  bucket.brand = "第二版";
  t.mock.timers.tick(10 * 60_000 + 1);
  assert.equal((await getSiteContent()).brandName, "第二版");
});

test("a save shows at once and a refresh that started earlier cannot undo it", async (t) => {
  const bucket = fakeBucket(t);
  await getSiteContent();
  let open; bucket.gate = new Promise((resolve) => { open = resolve; });
  t.mock.timers.tick(31_000);
  await getSiteContent(); // 背景重讀開始，讀到的會是儲存前的「第一版」
  await saveSiteContent({ ...defaultSiteContent, brandName: "剛存好" }, "staff@example.test", '"v"', null);
  assert.equal((await getSiteContent()).brandName, "剛存好");
  open(); await settle();
  assert.equal((await getSiteContent()).brandName, "剛存好");
});

test("during an outage pages keep the last content but the finder reports it unavailable", async (t) => {
  const bucket = fakeBucket(t);
  await getSiteContent();
  bucket.down = true;
  t.mock.timers.tick(31_000);
  assert.equal((await getSiteContentIfAvailable())?.brandName, "第一版", "重讀還沒失敗前照常");
  await settle();
  assert.equal(await getSiteContentIfAvailable(), null);
  assert.equal((await getSiteContent()).brandName, "第一版");
  await settle(); // 上一行順手觸發的背景重讀（仍在故障中）先結束
  bucket.down = false; bucket.brand = "恢復後";
  assert.equal((await getSiteContentIfAvailable())?.brandName, "恢復後");
});

test("a cold start with the bucket down fails the finder without throwing", async (t) => {
  const bucket = fakeBucket(t);
  bucket.down = true;
  assert.equal(await getSiteContentIfAvailable(), null);
});

test("edge cache headers cover public pages only and skip RSC requests", () => {
  const rules = edgeCacheHeaders();
  assert.deepEqual(rules.map((rule) => rule.source), edgeCachedPaths);
  for (const blocked of ["/studio", "/api", "/contact"]) assert.ok(!edgeCachedPaths.some((path) => path.startsWith(blocked)), blocked);
  for (const rule of rules) {
    assert.deepEqual(rule.missing, [{ type: "header", key: "rsc" }]);
    assert.deepEqual(rule.headers, [{ key: "Cloudflare-CDN-Cache-Control", value: `public, max-age=${edgeCacheSeconds}, stale-while-revalidate=${edgeCacheSeconds}` }]);
  }
  assert.ok(edgeCacheSeconds > 0 && edgeCacheSeconds <= 300, "存檔後前台要在幾分鐘內更新");
});
