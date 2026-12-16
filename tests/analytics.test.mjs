import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { gaMeasurementId, isAnalyticsExcludedPath } from "../lib/analytics.ts";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

test("only a well-formed GA4 measurement ID turns analytics on", () => {
  assert.equal(gaMeasurementId("G-AB12CD34EF"), "G-AB12CD34EF");
  assert.equal(gaMeasurementId("  g-ab12cd34ef \n"), "G-AB12CD34EF");
  for (const value of [undefined, "", "   ", "UA-12345678-1", "G-", "AW-123456789", 'G-1"><script>']) {
    assert.equal(gaMeasurementId(value), null, String(value));
  }
});

test("the studio is never counted, public pages are", () => {
  for (const path of ["/studio", "/studio/import", "/studio/trips/abc", null, undefined, ""]) {
    assert.equal(isAnalyticsExcludedPath(path), true, String(path));
  }
  for (const path of ["/", "/trips/guilin-value-8d", "/privacy", "/studios"]) {
    assert.equal(isAnalyticsExcludedPath(path), false, path);
  }
});

test("GA loads only with an ID, and the privacy policy says so only then", async () => {
  const [layout, privacy, dockerfile, inquiry] = await Promise.all([
    read("app/layout.tsx"),
    read("app/privacy/page.tsx"),
    read("Dockerfile"),
    read("lib/inquiry-events.ts"),
  ]);
  assert.match(layout, /measurementId \? <GoogleAnalytics measurementId=\{measurementId\} \/> : null/);
  // 有裝 GA 才寫 Google Analytics；沒裝維持「未使用分析 Cookie」。
  assert.match(privacy, /policySections\(content\.companyName, gaMeasurementId\(\) !== null\)/);
  assert.match(privacy, /analytics \? <>[\s\S]*Google Analytics[\s\S]*gaoptout[\s\S]*<\/> : <p>本網站目前未使用第三方廣告追蹤或分析 Cookie/);
  // NEXT_PUBLIC_ 變數在建置時寫入，Railway 只把 ARG 宣告的變數帶進建置。
  assert.match(dockerfile, /ARG NEXT_PUBLIC_GA_MEASUREMENT_ID[\s\S]*RUN npm run build/);
  assert.match(inquiry, /window\.gtag\?\.\("event", "generate_lead", \{ method: kind \}\)/);
});
