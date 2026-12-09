import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { defaultSiteContent, normalizeSiteContent } from "../lib/site-content.ts";
import { faqJsonLd, tripJsonLd } from "../lib/structured-data.ts";
import { departureRows } from "../lib/trip-filters.ts";
import { listLines, parseItineraryText } from "../lib/trip-itinerary.ts";
import { validateContentDraft, validateTripSlugs } from "../lib/trip-validation.ts";
import { cleanTripSlug, findTripByPathKey, tripPath, typingTripSlug } from "../lib/trip-values.ts";

const origin = "https://www.example.com.tw";
const baseTrip = defaultSiteContent.trips[0];

test("trip URLs use the English slug when there is one and keep old IDs working", () => {
  const trips = [
    { id: "528876d5-016b-4866", slug: "norway-lofoten-aurora-15d" },
    { id: "tokyo-slow" },
  ];
  assert.equal(tripPath(trips[0]), "/trips/norway-lofoten-aurora-15d");
  assert.equal(tripPath(trips[1]), "/trips/tokyo-slow");
  assert.equal(findTripByPathKey(trips, "norway-lofoten-aurora-15d"), trips[0]);
  // 分享出去的舊連結（行程 ID）仍找得到同一個行程，頁面再轉到代稱網址。
  assert.equal(findTripByPathKey(trips, "528876d5-016b-4866"), trips[0]);
  assert.equal(findTripByPathKey(trips, "missing"), undefined);
});

test("slugs are typed freely but saved clean", () => {
  assert.equal(typingTripSlug("Hokkaido Ice_breaker-"), "hokkaido-ice-breaker-");
  assert.equal(typingTripSlug("北海道 6日"), "-6");
  assert.equal(cleanTripSlug(" -Hokkaido--6D- "), "hokkaido-6d");
  assert.equal(cleanTripSlug("北海道"), "");
});

test("slug validation blocks duplicates, unusable text and collisions with trip IDs", () => {
  const draft = (slugs) => ({ trips: slugs.map((slug, index) => ({ id: `id-${index}`, title: `行程${index}`, slug })) });
  assert.equal(validateTripSlugs(draft(["a-trip", "", "b-trip"])), null);
  assert.match(validateTripSlugs(draft(["same", "same"])), /行程0.*行程1.*same/);
  assert.match(validateTripSlugs(draft(["北海道"])), /只能用英文/);
  assert.match(validateTripSlugs(draft(["id-1", ""])), /系統編號/);
  // 完整檢查依序：團期 → 代稱 → 聯絡資訊。
  assert.match(validateContentDraft({ ...draft(["x", "x"]), trips: draft(["x", "x"]).trips.map((trip) => ({ ...trip, departures: [] })) }), /代稱/);
});

test("saved trips keep slugs, itinerary, costs and FAQs, and old trips stay unchanged", () => {
  const saved = normalizeSiteContent({
    ...defaultSiteContent,
    trips: [
      {
        ...baseTrip,
        slug: "Tokyo Slow-5D-",
        itinerary: [
          { id: "d1", title: "台北→東京", description: "抵達後入住", meals: "晚餐 自理", hotel: "新宿王子" },
          { id: "d1", title: "", description: "" },
          { title: "箱根", description: "", meals: "", hotel: "" },
        ],
        includes: " 機票\n住宿 ",
        faqs: [
          { id: "q", question: "幾月去最好？", answer: "4 月賞櫻。" },
          { id: "q2", question: "只有問題", answer: "" },
        ],
      },
      { ...baseTrip, id: "dup", slug: "tokyo-slow-5d" },
      { ...defaultSiteContent.trips[1] },
    ],
  });
  const [first, duplicate, untouched] = saved.trips;
  assert.equal(first.slug, "tokyo-slow-5d");
  assert.equal(duplicate.slug, "tokyo-slow-5d-2");
  assert.deepEqual(first.itinerary.map((day) => [day.id, day.title]), [["d1", "台北→東京"], ["day-3", "箱根"]]);
  assert.equal(first.includes, "機票\n住宿");
  assert.deepEqual(first.faqs.map((faq) => faq.question), ["幾月去最好？"]);
  // 沒填代稱的舊行程會自動產生代稱，其他新欄位不會憑空出現。
  assert.equal(untouched.slug, "hokkaido-flower-fields-7d");
  for (const key of ["slugManual", "previousSlugs", "itinerary", "includes", "excludes", "notes", "faqs"]) {
    assert.equal(key in untouched, false, `${key} should not be added to trips without it`);
  }
});

test("a pasted PDF itinerary is split into days with meals and hotels", () => {
  const days = parseItineraryText(`北海道破冰船6日
★ 行程特色（這段在第一天之前，會略過）
第1天 台北／新千歲機場→札幌
搭乘直飛班機前往北海道。
早餐：— 午餐：機上 晚餐：螃蟹吃到飽
住宿：札幌京王廣場酒店或同級
DAY 2：小樽運河．北一硝子
漫步小樽運河
宿泊：小樽 NOT A HOTEL
D3
網走流冰破冰船
第 四 日 回程`);
  assert.deepEqual(days, [
    { title: "台北／新千歲機場→札幌", description: "搭乘直飛班機前往北海道。", meals: "早餐：— 午餐：機上 晚餐：螃蟹吃到飽", hotel: "札幌京王廣場酒店或同級" },
    { title: "小樽運河．北一硝子", description: "漫步小樽運河", meals: "", hotel: "小樽 NOT A HOTEL" },
    { title: "網走流冰破冰船", description: "", meals: "", hotel: "" },
    { title: "回程", description: "", meals: "", hotel: "" },
  ]);
  assert.deepEqual(parseItineraryText("沒有任何天數標記的文字\nDior 專櫃"), []);
  assert.deepEqual(listLines("• 機票\n・ 住宿\n- 保險\n\n※ 小費"), ["機票", "住宿", "保險", "小費"]);
});

test("trip structured data lists each day and uses the slug URL; FAQs become a FAQPage", () => {
  const trip = {
    ...baseTrip,
    slug: "tokyo-slow-5d",
    itinerary: [
      { id: "a", title: "台北→東京", description: "抵達", meals: "", hotel: "" },
      { id: "b", title: "", description: "自由活動", meals: "", hotel: "" },
    ],
  };
  const data = tripJsonLd(trip, defaultSiteContent, origin, Date.UTC(2026, 10, 5));
  assert.equal(data.url, `${origin}/trips/tokyo-slow-5d`);
  assert.deepEqual(
    data.itinerary.itemListElement.map((item) => [item.position, item.name]),
    [[1, "第 1 天：台北→東京"], [2, "第 2 天"]],
  );
  const faq = faqJsonLd([{ question: "幾月去最好？", answer: "4 月。" }], data.url);
  assert.equal(faq["@type"], "FAQPage");
  assert.equal(faq.mainEntity[0].acceptedAnswer.text, "4 月。");
});

test("every public link to a trip goes through tripPath, and old /dates/<id> links redirect", async () => {
  const rows = departureRows([{ ...baseTrip, slug: "tokyo-slow-5d", departures: [{ id: "d", date: "2027/01/01", price: "1000" }] }]);
  assert.equal(rows[0].tripPath, "/trips/tokyo-slow-5d");

  const files = await Promise.all(
    [
      "../app/components/PackageCard.tsx",
      "../app/components/JourneyAtlas.tsx",
      "../app/components/DepartureBoard.tsx",
      "../app/components/TravelFinder.tsx",
      "../app/sitemap.ts",
      "../app/dates/[tripId]/page.tsx",
      "../app/trips/[slug]/page.tsx",
      "../next.config.ts",
    ].map((file) => readFile(new URL(file, import.meta.url), "utf8")),
  );
  for (const source of files.slice(0, 5)) assert.doesNotMatch(source, /\/dates\/\$\{/);
  assert.match(files[5], /permanentRedirect\(tripPath\(trip\)\)/);
  assert.match(files[6], /permanentRedirect\(tripPath\(trip\)\)/);
  assert.match(files[6], /<TripItinerary itinerary=\{itinerary\} routeGeo=\{routeGeo\} mapSource=\{`\$\{tripPath\(trip\)\}\/route-map`\} \/>/);
  // 常見問題是「自動問答 + 業務寫的問答」合起來，所以傳進去的不是原本的 trip。
  assert.match(files[6], /<TripNotes trip=\{\{ notes: trip\.notes, faqs \}\} \/>/);
  assert.match(files[7], /"\/trips\/:path\*"/);
});

test("duplicated summaries are rewritten once and staff edits are left alone", async () => {
  const { applySummaryRewrites, summaryFingerprint } = await import("../lib/summary-rewrites.ts");
  const generic = "每日行程、餐食與住宿請見下方說明或行程 PDF，出發日期與團費歡迎洽詢。";
  assert.equal(summaryFingerprint(generic), summaryFingerprint(`  ${generic.replace("，", "，\n")} `));
  const trip = (slug, summary) => ({ ...baseTrip, id: slug, slug, summary });
  const content = { trips: [
    trip("jeju-flight-hotel-5d", generic),
    // 業務已經自己改過：不動。
    trip("okinawa-flight-hotel-4d", "沖繩四日自由行，我們幫你訂好機票與飯店。"),
    // 不在改寫名單上的行程，就算摘要是那句通用說明也不動。
    trip("some-other-trip", generic),
  ] };
  const { content: next, changed } = applySummaryRewrites(content);
  assert.equal(changed, 1);
  assert.match(next.trips[0].summary, /^濟州五日機加酒自由行/);
  assert.equal(next.trips[1], content.trips[1]);
  assert.equal(next.trips[2], content.trips[2]);
  // 換過之後再跑一次：什麼也不做。
  const again = applySummaryRewrites(next);
  assert.equal(again.changed, 0);
  assert.equal(again.content, next);
});

test("every rewritten summary is unique, free of prices and within the length the site keeps", async () => {
  const source = await readFile(new URL("../lib/summary-rewrites.ts", import.meta.url), "utf8");
  const rows = [...source.matchAll(/^  \["([^"]+)", "([0-9a-f]{12})", "([^"]+)"\],$/gm)].map((match) => ({ slug: match[1], summary: match[3] }));
  assert.equal(rows.length, 55);
  assert.equal(new Set(rows.map((row) => row.slug)).size, 55);
  assert.equal(new Set(rows.map((row) => row.summary)).size, 55);
  for (const { slug, summary } of rows) {
    assert.ok(summary.length >= 50 && summary.length <= 110, `${slug}: ${summary.length}`);
    assert.doesNotMatch(summary, /NT\$|\d{2},\d{3}|元起|[☀-➿]/u, slug);
  }
});

test("the startup rewrite saves through the normal path, keeps history and does nothing the second time", async (t) => {
  const { S3Client } = await import("@aws-sdk/client-s3");
  const { runSummaryRewrites } = await import("../lib/summary-rewrite-run.ts");
  const { clearPublicContentCache } = await import("../lib/site-content.ts");
  t.mock.property(process, "env", { ...process.env, BUCKET_NAME: "test", BUCKET_ENDPOINT: "https://example.invalid", BUCKET_ACCESS_KEY_ID: "test", BUCKET_SECRET_ACCESS_KEY: "test" });
  t.mock.method(console, "error", () => {});
  clearPublicContentCache();
  t.after(clearPublicContentCache);
  const generic = "每日行程、餐食與住宿請見下方說明或行程 PDF，出發日期與團費歡迎洽詢。";
  let stored = JSON.stringify({ ...defaultSiteContent, _updatedAt: "2026-11-01T00:00:00.000Z", _updatedBy: "staff@example.com", trips: [
    { ...baseTrip, id: "a", slug: "jeju-flight-hotel-5d", title: "濟州機+酒五日", summary: generic },
    { ...baseTrip, id: "b", slug: "kept", title: "別的行程", summary: "業務寫的摘要。" },
  ] });
  let exists = true;
  const puts = [];
  t.mock.method(S3Client.prototype, "send", async (command) => {
    const key = String(command.input.Key);
    if (command.constructor.name === "PutObjectCommand") {
      puts.push({ key, ifMatch: command.input.IfMatch, body: String(command.input.Body) });
      if (!key.startsWith("content-history/")) stored = String(command.input.Body);
      return { ETag: '"next"' };
    }
    if (key.startsWith("tour-feed/") || !exists) throw Object.assign(new Error("missing"), { name: "NoSuchKey" });
    return { ETag: '"v1"', Body: { transformToString: async () => stored } };
  });

  assert.equal(await runSummaryRewrites(), 1);
  assert.equal(puts.length, 2);
  // 先把改之前的內容留進歷史，再帶著 etag 寫入新的。
  assert.match(puts[0].key, /^content-history\//);
  assert.ok(puts[0].body.includes(generic));
  assert.equal(puts[1].ifMatch, '"v1"');
  const saved = JSON.parse(puts[1].body);
  assert.match(saved.trips[0].summary, /^濟州五日機加酒自由行/);
  assert.equal(saved.trips[1].summary, "業務寫的摘要。");
  assert.equal(saved._updatedBy, "系統（行程摘要改寫）");

  assert.equal(await runSummaryRewrites(), 0);
  assert.equal(puts.length, 2);

  // Bucket 裡還沒有發布內容：不能把預設範例存進去。
  exists = false;
  assert.equal(await runSummaryRewrites(), 0);
  assert.equal(puts.length, 2);
});

test("day titles become a route; visit type only comes from the PDF wording", async () => {
  const { dayRoute, dayDriveSummary, parseDayStops, parseMeals } = await import("../lib/trip-route.ts");
  const title = "飯店→樂天世界(含門票)→採草莓體驗(每人一杯約 300G)→南山塔(外觀)→清溪川(車覽)→飯店";
  assert.deepEqual(
    parseDayStops(title).map((stop) => [stop.name, stop.kind, stop.visit, stop.note]),
    [
      ["飯店", "hotel", null, ""],
      ["樂天世界", "sight", "inside", "含門票"],
      // 「體驗」沒寫入內與否，不標。
      ["採草莓體驗", "sight", null, "每人一杯約 300G"],
      ["南山塔", "sight", "photo", "外觀"],
      ["清溪川", "sight", "window", "車覽"],
      ["飯店", "hotel", null, ""],
    ],
  );
  const leg = (minutes) => ({ minutes, meters: minutes * 800, path: [] });
  const geo = { points: [], legs: [null, leg(50), leg(70), leg(20), null] };
  // 只缺往返飯店：顯示合計並註明。
  assert.deepEqual(dayDriveSummary(dayRoute({ title }, geo)), { minutes: 140, complete: false, hotelOnlyMissing: true });
  // 缺景點之間的段落：hotelOnlyMissing 為 false，前台不顯示合計。
  assert.equal(dayDriveSummary(dayRoute({ title }, { points: [], legs: [null, leg(50), null, leg(20), null] })).hotelOnlyMissing, false);
  // 沒有任何查到的資料：不顯示。
  assert.equal(dayDriveSummary(dayRoute({ title }, undefined)), null);
  assert.equal(dayRoute({ title: "高雄國際機場→金浦國際機場" }, undefined).legs[0].mode, "flight");
  assert.deepEqual(parseDayStops("自由活動"), []);

  assert.deepEqual(parseMeals("早：— 午：— 晚：—").map((meal) => meal.included), [false, false, false]);
  assert.deepEqual(
    parseMeals("早：飯店內用 午：方便遊玩 敬請自理 晚：春川炒雞排+金玉炒飯").map((meal) => [meal.label, meal.text, meal.included]),
    [
      ["早餐", "飯店內用", true],
      ["午餐", "方便遊玩 敬請自理", false],
      ["晚餐", "春川炒雞排+金玉炒飯", true],
    ],
  );
  assert.deepEqual(parseMeals("螃蟹吃到飽"), []);
});

test("route geo is looked up automatically and drops what it cannot trust", async () => {
  const { computeTripRouteGeo, decodePolyline, routeGeoInput } = await import("../lib/trip-route-geo.ts");
  assert.deepEqual(decodePolyline("_p~iF~ps|U_ulLnnqC_mqNvxq`@"), [
    [38.5, -120.2],
    [40.7, -120.95],
    [43.252, -126.453],
  ]);
  const input = routeGeoInput({ badge: "韓國", region: "SEOUL・GANGWON" }, [
    { title: "高雄國際機場→金浦國際機場" },
    { title: "飯店→樂天世界→景福宮→北村韓屋村→明洞→南怡島→毛茸茸可愛小狐狸★北見狐狸村→免稅店→返回飯店休息" },
    { title: "布拉格→293km→維也納" },
  ]);
  assert.equal(input.regionHint, "韓國 SEOUL GANGWON");

  const kr = (lat, lng) => ({ lat, lng, country: "kr" });
  const places = {
    高雄國際機場: [{ lat: 22.577, lng: 120.35, country: "tw" }],
    金浦國際機場: [kr(37.558, 126.794)],
    樂天世界: [kr(37.511, 127.098)],
    景福宮: [kr(37.5796, 126.977)],
    // 同名的中國地點排第一：要選行程主要國家（韓國）的那一個。
    北村韓屋村: [{ lat: 31.2, lng: 121.4, country: "cn" }, kr(37.5826, 126.983)],
    // 中文查不到，英文查得到。
    "Myeong-dong": [kr(37.5636, 126.9826)],
    // 中文、英文都查不到：不顯示。
    // 宣傳字去掉後的名稱查得到。
    北見狐狸村: [kr(37.6, 127.0)],
  };
  const searched = [];
  const routed = [];
  const providers = {
    search: async (query) => (searched.push(query), places[query] ?? []),
    translate: async (names) =>
      new Map(
        names.flatMap((name) =>
          name === "明洞"
            ? [[name, { place: "明洞", english: "Myeong-dong" }]]
            : name === "南怡島"
              ? [[name, { place: "南怡島", english: "Namiseom" }]]
              : name.includes("北見狐狸村")
                ? [[name, { place: "北見狐狸村", english: "Kitakitsune Farm" }]]
                : [],
        ),
      ),
    drive: async (from, to) => {
      routed.push([from.lat, to.lat]);
      // 景福宮→北村 查不到路線：留空，不用直線硬算。
      if (from.lat === 37.5796) return null;
      return { minutes: 15, meters: 2000, path: [] };
    },
  };
  const geo = await computeTripRouteGeo(input, providers);
  // 飯店不查。
  assert.equal(searched.includes("飯店"), false);
  // 名稱一樣的（明洞）不重查；整理後的名稱先查，查不到才查英文。
  assert.ok(searched.includes("Myeong-dong") && searched.includes("Namiseom") && searched.includes("北見狐狸村"));
  assert.equal(searched.includes("Kitakitsune Farm"), false);
  assert.deepEqual(geo.days[1].points.map((point) => point && point.lat), [null, 37.511, 37.5796, 37.5826, 37.5636, null, 37.6, null, null]);
  assert.deepEqual(geo.days[1].legs.map((leg) => leg && leg.minutes), [null, 15, null, 15, null, null, null, null]);
  // 「293km」不是停靠點。
  assert.equal(geo.days[2].points.length, 2);
  // 飛行段不查路線。
  assert.deepEqual(geo.days[0].legs, [null]);
  assert.equal(routed.length, 3);
  // 返回飯店休息算住宿，不查。
  assert.equal(searched.includes("返回飯店休息"), false);
});
