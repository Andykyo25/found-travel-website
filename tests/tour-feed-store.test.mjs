import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { S3Client } from "@aws-sdk/client-s3";
import { getTourFeedState, getTourFeedStateFresh } from "../lib/tour-feed-store.ts";

test("the studio reads feed links from storage even when this server's memory is older", async (t) => {
  t.mock.property(process, "env", {
    ...process.env,
    BUCKET_NAME: "test",
    BUCKET_ENDPOINT: "https://example.invalid",
    BUCKET_ACCESS_KEY_ID: "test",
    BUCKET_SECRET_ACCESS_KEY: "test",
  });
  const snapshot = { syncedAt: "2026-12-02T06:08:26.958Z", products: [], matches: [] };
  const objects = new Map([
    ["tour-feed/snapshot.json", snapshot],
    ["tour-feed/links.json", { lofoten: "１７＊長程Ｂ｜芬蘭｜極光｜15" }],
  ]);
  let down = false;
  t.mock.method(S3Client.prototype, "send", async (command) => {
    if (down) throw new Error("simulated storage outage");
    assert.equal(command.constructor.name, "GetObjectCommand");
    const value = objects.get(command.input.Key);
    if (!value) throw Object.assign(new Error(), { name: "NoSuchKey" });
    return { Body: { transformToString: async () => JSON.stringify(value) } };
  });

  assert.equal((await getTourFeedStateFresh()).links.lofoten, "１７＊長程Ｂ｜芬蘭｜極光｜15");
  // 另一台伺服器（例如部署時還沒下線的舊伺服器）把來源改掉了。
  objects.set("tour-feed/links.json", { lofoten: "１７＊長程Ｂ｜北歐｜羅浮敦｜15" });
  assert.equal((await getTourFeedState()).links.lofoten, "１７＊長程Ｂ｜芬蘭｜極光｜15", "the public site keeps its 5-minute memory");
  assert.equal((await getTourFeedStateFresh()).links.lofoten, "１７＊長程Ｂ｜北歐｜羅浮敦｜15");
  assert.equal((await getTourFeedState()).links.lofoten, "１７＊長程Ｂ｜北歐｜羅浮敦｜15", "a fresh read also refreshes memory");

  // Bucket 暫時讀不到：後台照樣打得開，用記憶體裡最後一份。
  down = true;
  assert.equal((await getTourFeedStateFresh()).links.lofoten, "１７＊長程Ｂ｜北歐｜羅浮敦｜15");
});

test("every studio page that shows feed data reads it fresh", async () => {
  const pages = ["../app/studio/tour-feed/page.tsx", "../app/studio/page.tsx", "../app/studio/import/page.tsx"];
  for (const page of pages) {
    const source = await readFile(new URL(page, import.meta.url), "utf8");
    assert.match(source, /getTourFeedStateFresh\(\)/, page);
    assert.doesNotMatch(source, /getTourFeedState\(\)/, page);
  }
});
