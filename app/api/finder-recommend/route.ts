import { createHash } from "node:crypto";
import Anthropic from "@anthropic-ai/sdk";
import { NextRequest, NextResponse } from "next/server";
import { finderAiPrompt, finderAiSchema, finderAiSystemPrompt, finderDirection, finderWish, noWishPicks, parseFinderAiOutput, parseFinderNeeds, shouldAskFinderAi, spreadPicks } from "@/lib/finder-ai";
import { getSiteContentIfAvailable } from "@/lib/site-content";
import { isSameOriginRequest } from "@/lib/studio-auth";
import { findTravel, finderTrips } from "@/lib/travel-finder";
import { taipeiTodayTime } from "@/lib/trip-values";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// 公開端點，每次呼叫都花錢：同一來源 10 分鐘 10 次，全站每小時 60 次（單機記憶體）。
// 真正的花費上限請在 Anthropic Console 設定每月額度。
const ipWindowMs = 10 * 60 * 1000;
const maxPerIp = 10;
const siteWindowMs = 60 * 60 * 1000;
const maxPerSite = 60;

type Attempt = { count: number; windowStartedAt: number };
type Store = { perIp: Map<string, Attempt>; site: Attempt; client?: Anthropic };
const globalStore = globalThis as typeof globalThis & { foundTravelFinderAi?: Store };
const store: Store = globalStore.foundTravelFinderAi ?? { perIp: new Map(), site: { count: 0, windowStartedAt: 0 } };
globalStore.foundTravelFinderAi = store;

function clientKey(request: NextRequest) {
  const ip = request.headers.get("cf-connecting-ip") ?? request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  return createHash("sha256").update(ip).digest("base64url");
}

function isRateLimited(request: NextRequest) {
  const now = Date.now();
  for (const [key, attempt] of store.perIp) if (now - attempt.windowStartedAt > ipWindowMs) store.perIp.delete(key);
  const key = clientKey(request);
  const current = store.perIp.get(key) ?? { count: 0, windowStartedAt: now };
  if (now - store.site.windowStartedAt > siteWindowMs) store.site = { count: 0, windowStartedAt: now };
  if (current.count >= maxPerIp || store.site.count >= maxPerSite) return true;
  current.count += 1;
  store.perIp.set(key, current);
  store.site.count += 1;
  return false;
}

export async function POST(request: NextRequest) {
  if (!isSameOriginRequest(request)) return NextResponse.json({ error: "無效的來源" }, { status: 403 });
  // 沒設定金鑰時回 204（不算錯誤，瀏覽器主控台不會出現紅字），前台只顯示程式篩選的結果。
  if (!process.env.ANTHROPIC_API_KEY) return new NextResponse(null, { status: 204 });

  const raw = await request.text();
  if (raw.length > 4000) return NextResponse.json({ error: "需求內容過長" }, { status: 400 });
  let body: unknown;
  try { body = JSON.parse(raw); } catch { return NextResponse.json({ error: "格式不正確" }, { status: 400 }); }
  const needs = parseFinderNeeds(body);
  if (!needs) return NextResponse.json({ error: "需求格式不正確" }, { status: 400 });

  // 候選行程一律在伺服器重新篩選，不採用瀏覽器送來的行程資料，AI 只能推網站上真的有的行程。
  const content = await getSiteContentIfAvailable();
  if (!content) return NextResponse.json({ error: "行程資料暫時無法載入" }, { status: 503 });
  const today = taipeiTodayTime();
  const result = findTravel(finderTrips(content.trips, today), needs, today);
  const candidates = [...result.candidates, ...result.pendingCandidates, ...result.openCandidates];
  if (!shouldAskFinderAi(needs, candidates.length)) return NextResponse.json({ understanding: "", picks: [] });

  if (isRateLimited(request)) return NextResponse.json({ error: "使用次數過多，請稍後再試" }, { status: 429 });

  const prompt = finderAiPrompt(needs, candidates, content.trips);
  const started = Date.now();
  store.client ??= new Anthropic({ timeout: 20_000, maxRetries: 1 });
  try {
    const response = await store.client.messages.create({
      model: "claude-haiku-5-5",
      max_tokens: 4000,
      system: finderAiSystemPrompt,
      output_config: { effort: "low", format: { type: "json_schema", schema: finderAiSchema } },
      messages: [{ role: "user", content: prompt.text }],
    });
    const text = response.content.flatMap(block => block.type === "text" ? [block.text] : []).join("");
    const wish = Boolean(finderWish(needs));
    let parsed = response.stop_reason === "end_turn" ? parseFinderAiOutput(text, prompt, wish ? undefined : noWishPicks) : null;
    if (parsed && !wish) {
      // 沒寫心願：從 AI 排好的 5 個選出方向不同的 3 個。目的地沒選時看國家，選了看地區。
      const byKey = new Map(candidates.map(c => [c.key, c]));
      const groupOf = (key: string) => { const trip = byKey.get(key)?.trip; return trip ? finderDirection(needs, trip) : key; };
      parsed = { understanding: "", picks: spreadPicks(parsed.picks, groupOf) };
    }
    // 只記數量與用量，不記旅客寫的內容（wish 只記有沒有寫，prefs 記有沒有選同行對象或旅行風格）。
    console.info(JSON.stringify({ metric: "finder_ai", wish, prefs: Boolean(needs.companion || needs.styles.length), trips: prompt.tripCount, candidates: candidates.length, picks: parsed?.picks.length ?? null, stop: response.stop_reason, input_tokens: response.usage.input_tokens, output_tokens: response.usage.output_tokens, ms: Date.now() - started }));
    if (!parsed) return NextResponse.json({ error: "暫時無法產生推薦" }, { status: 502 });
    return NextResponse.json(parsed);
  } catch (error) {
    // API 的錯誤訊息（例如額度不足、金鑰無效）不含旅客內容，記下來方便查原因。
    const detail = error instanceof Anthropic.APIError ? `${error.status ?? ""} ${error.message.slice(0, 200)}` : "";
    console.error("Finder AI request failed", error instanceof Error ? error.name : "unknown", detail);
    return NextResponse.json({ error: "暫時無法產生推薦" }, { status: 502 });
  }
}
