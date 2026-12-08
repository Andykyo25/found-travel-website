"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { recordFinderEvent } from "@/lib/finder-events";
import { finderAiKey, finderWish, requestFinderAi, shouldAskFinderAi, type FinderAiResult } from "@/lib/finder-ai";
import type { Trip } from "@/lib/site-content";
import { basisLabels, companionLabel, companionOptions, destinationOptions, emptyNeeds, findTravel, maxStyles, monthLabel, monthOptions, needsSummary, relaxOptions, styleLabels, styleOptions, validateNeeds, type TravelNeeds, type TravelCandidate } from "@/lib/travel-finder";
import { departureAirport, priceBasis } from "@/lib/travel-facts";
import { publishedTripPlans, tripPlanSummary } from "@/lib/trip-plans";
import { tripPath } from "@/lib/trip-values";
import { ContactForm } from "./ContactForm";
import { TravelImage } from "./TravelImage";

const questions = ["心裡有想去的地方嗎？", "這趟旅行，和誰一起去？", "想要什麼樣的旅行？", "什麼時候出發？預算抓多少？"];
const stepLabels = ["想去哪裡", "和誰去", "旅行風格", "時間與預算"];
const lastStep = questions.length - 1;
const companionIcons: Record<string, string> = { solo: "🎒", couple: "💞", friends: "🎉", kids: "🧸", elders: "🍵", company: "🏢" };
// 旅行方式在聯絡步驟才問：網站上的行程都是現成的團，配對不看這一項，交給 Yui 參考。
const serviceChoices = [
  { id: "group", label: "跟團，和其他旅客一起出發" },
  { id: "custom", label: "自組包團，只有自己人" },
  { id: "partial", label: "只要機票、機加酒或包車" },
  { id: "undecided", label: "還沒決定" },
] as const;
// 一次列出幾張卡；把沒有團期的行程也納入後，不設限的結果會有上百個。
const pageSize = 12;
const firstPage = { dated: pageSize, open: pageSize };
const commonAirports = ["桃園", "松山", "台中", "高雄"];
// AI 推薦最多等多久，之後不管有沒有挑好都先列出全部行程。
const aiListWaitMs = 15_000;

function ChoiceCard({ candidate: c, departureId, selected, disabled, compact, aiReason, onSelect, onDate }: {
  candidate: TravelCandidate; departureId: string; selected: boolean; disabled: boolean; compact?: boolean; aiReason?: string;
  onSelect: () => void; onDate: (id: string) => void;
}) {
  // 還沒公布團期的行程沒有出發日可選，卡片改成提示洽詢。
  const d = c.departures.find(d => d.id === departureId) || c.departures[0];
  const price = d?.price || c.plan.price || c.trip.price || "價格洽詢";
  const summary = tripPlanSummary(c.plan);
  return <article className={`finder-postcard${selected ? " is-picked" : ""}${compact ? " compact" : ""}`}>
    {!compact && <div className="finder-postcard-image">{c.trip.image ? <TravelImage src={c.trip.image} alt="" /> : <span aria-hidden="true">旅</span>}<span className="finder-stamp">{[c.trip.days, c.trip.region].filter(Boolean).join(" · ")}</span></div>}
    <div className="finder-postcard-body">
      <h3>{c.trip.title}</h3><p className="finder-airline">{[c.plan.airline, c.plan.title].filter(Boolean).join(" · ")}</p>
      <p className="finder-price">{price}<small>{basisLabels[priceBasis(c.plan, price)]}</small></p>
      {!compact && summary && <p>{summary}</p>}
      <dl className="finder-facts">{(departureAirport(c.plan) || c.plan.flight) && <div><dt>🛫 出發／航班</dt><dd>{[departureAirport(c.plan), c.plan.flight].filter(Boolean).join(" · ")}</dd></div>}<div><dt>🌙 住宿／天數</dt><dd>{[c.plan.accommodation, c.trip.days].filter(Boolean).join(" · ")}</dd></div></dl>
      {d ? <label className="field"><span>想選哪一天？</span><select aria-label={`${c.trip.title} ${c.plan.title}出發日${compact ? "（比較）" : ""}`} value={d.id} onChange={e => onDate(e.target.value)}>{c.departures.map(date => <option key={date.id} value={date.id}>{date.date} · {date.price || c.plan.price || c.trip.price}{priceBasis(c.plan, date.price || c.plan.price || c.trip.price) !== "unknown" ? `（${basisLabels[priceBasis(c.plan, date.price || c.plan.price || c.trip.price)]}）` : ""}</option>)}</select></label>
        : <p className="finder-note">團期尚未公布，出發日由 Yui 幫你確認。{c.moreVersions > 0 && `另有 ${c.moreVersions} 個版本，可到行程頁比較。`}</p>}
      {d?.note && <p className="finder-note">團期備註：{d.note}</p>}
      {aiReason && <p className="finder-ai-reason"><strong>為什麼推薦：</strong>{aiReason}</p>}
      {c.reasons.length > 0 && <p className="finder-match">{c.reasons.join(" · ")}</p>}
      {c.unconfirmed.length > 0 && <p className="finder-pending">還要確認：{c.unconfirmed.join("、")}</p>}
      <div className="finder-actions"><button type="button" className="button button-secondary" aria-pressed={selected} disabled={disabled} onClick={onSelect}>{selected ? "✓ 已收藏，點此移除" : "♡ 放進比較清單"}</button><Link className="button" href={`${tripPath(c.trip)}#plan-${encodeURIComponent(c.plan.id)}`}>看看這趟旅行怎麼玩 →</Link><a href={c.plan.documentUrl} target="_blank" rel="noreferrer">{c.plan.documentType === "pdf" ? "開啟行程 PDF ↗" : "開啟行程文件 ↗"}</a></div>
    </div>
  </article>;
}

export function TravelFinder({ trips, lineUrl, today }: { trips: Trip[]; lineUrl: string; today: number }) {
  const [needs, setNeeds] = useState<TravelNeeds>(emptyNeeds);
  const [step, setStep] = useState(0);
  const [stage, setStage] = useState<"needs" | "results" | "contact">("needs");
  // 從第一題的捷徑直接到聯絡步驟時還沒有清單，返回鍵要回到小問題。
  const [seenResults, setSeenResults] = useState(false);
  const [chosen, setChosen] = useState<Record<string, string>>({});
  const [dates, setDates] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [shown, setShown] = useState(firstPage);
  const heading = useRef<HTMLHeadingElement>(null);
  const started = useRef(false);
  // AI 推薦：依 finderAiKey 快取（不含聯絡步驟才填的旅行方式與人數），改回同樣的回答不必再問一次；失敗也記成 null，不重複打。
  const [ai, setAi] = useState<{ forNeeds: string; result: FinderAiResult | null; loading: boolean } | null>(null);
  const aiCache = useRef(new Map<string, FinderAiResult | null>());
  const aiRequest = useRef<AbortController | null>(null);
  useEffect(() => { recordFinderEvent("view"); }, []);
  const { dated, open } = useMemo(() => {
    const result = findTravel(trips, needs, today);
    return { dated: [...result.candidates, ...result.pendingCandidates], open: result.openCandidates };
  }, [trips, needs, today]);
  const allCandidates = [...dated, ...open];
  // 有團期的行程每個版本各一張卡，旅客看到的「幾個行程」要算不重複的行程。
  const tripCount = new Set(allCandidates.map(c => c.trip.id)).size;
  const selected = allCandidates.filter(c => c.key in chosen).map(candidate => ({ candidate, departureId: chosen[candidate.key] }));
  // 只顯示這組回答的推薦；推薦的行程要在目前的清單裡找得到才出卡片。
  const aiNow = ai && ai.forNeeds === finderAiKey(needs) ? ai : null;
  const aiPicks = (aiNow?.result?.picks ?? []).flatMap(pick => {
    const candidate = allCandidates.find(c => c.key === pick.key);
    return candidate ? [{ candidate, reason: pick.reason }] : [];
  });
  // 有心願時 AI 沒挑到也要說一聲；沒寫心願時是依回答推薦，沒挑到就不顯示。
  const hasWish = finderWish(needs).length > 0;
  // AI 還在挑的時候先不列全部行程，不然旅客往下滑就錯過推薦。等太久（API 逾時加重試可能超過半分鐘）
  // 或旅客按「先看全部行程」就照常列出。
  const aiLoadingKey = aiNow?.loading ? aiNow.forNeeds : "";
  const [listShownFor, setListShownFor] = useState("");
  const waitingForAi = Boolean(aiLoadingKey) && listShownFor !== aiLoadingKey;
  useEffect(() => {
    if (!aiLoadingKey) return;
    const timer = setTimeout(() => setListShownFor(aiLoadingKey), aiListWaitMs);
    return () => clearTimeout(timer);
  }, [aiLoadingKey]);
  const aiResult = aiNow?.result && (hasWish || aiPicks.length > 0) ? aiNow.result : null;
  const summary = needsSummary(needs, selected, aiResult ? { understanding: aiResult.understanding, picks: aiPicks } : undefined);
  const relax = useMemo(() => dated.length + open.length ? [] : relaxOptions(trips, needs, today), [dated, open, trips, needs, today]);
  const destinations = useMemo(() => destinationOptions(trips, today), [trips, today]);
  const months = useMemo(() => monthOptions(today), [today]);
  const activeGroup = destinations.find(o => o.group === needs.destination || o.regions.some(r => r.name === needs.destination));
  const subRegions = activeGroup?.regions.filter(r => r.name !== activeGroup.group) ?? [];
  // 出發地只列行程資料裡真的有的。
  const listed = [...new Set(trips.flatMap(t => publishedTripPlans(t).map(departureAirport).filter(Boolean)))];
  const airports = [...new Set([...commonAirports.filter(a => !listed.length || listed.includes(a)), ...listed])];
  const monthsText = !needs.months.length ? "出發月份未定" : needs.months.length > 3 ? `${monthLabel(needs.months[0])} 等 ${needs.months.length} 個月` : needs.months.map(monthLabel).join("、");

  function focusHeading() { requestAnimationFrame(() => { heading.current?.focus(); heading.current?.scrollIntoView({ block: "nearest" }); }); }
  function markStarted() { if (!started.current) { started.current = true; recordFinderEvent("start"); } }
  function change<K extends keyof TravelNeeds>(key: K, value: TravelNeeds[K]) {
    markStarted();
    setNeeds(n => ({ ...n, [key]: value })); setChosen({}); setDates({}); setShown(firstPage); setError("");
  }
  // 聯絡步驟的旅行方式與人數不影響配對，改了也保留已收藏的行程。
  function changeContact<K extends "service" | "people">(key: K, value: TravelNeeds[K]) { setNeeds(n => ({ ...n, [key]: value })); }
  function toggleStyle(id: string) { change("styles", needs.styles.includes(id) ? needs.styles.filter(s => s !== id) : [...needs.styles, id].slice(0, maxStyles)); }
  function toggleMonth(value: string) { change("months", needs.months.includes(value) ? needs.months.filter(m => m !== value) : [...needs.months, value].sort()); }
  function askAi(next: TravelNeeds, candidateCount: number) {
    const forNeeds = finderAiKey(next);
    if (ai?.loading && ai.forNeeds === forNeeds) return;
    aiRequest.current?.abort();
    if (!shouldAskFinderAi(next, candidateCount)) { setAi(null); return; }
    if (aiCache.current.has(forNeeds)) { setAi({ forNeeds, result: aiCache.current.get(forNeeds) ?? null, loading: false }); return; }
    const controller = new AbortController();
    aiRequest.current = controller;
    setAi({ forNeeds, result: null, loading: true });
    void requestFinderAi(next, controller.signal).then(result => {
      if (controller.signal.aborted) return;
      aiCache.current.set(forNeeds, result);
      setAi({ forNeeds, result, loading: false });
      if (result?.picks.length) recordFinderEvent("ai_shown");
    });
  }
  function relaxNeeds(patch: Partial<TravelNeeds>, count: number) {
    const next = { ...needs, ...patch };
    setNeeds(next); setChosen({}); setDates({}); setShown(firstPage); setError(""); focusHeading();
    askAi(next, count);
  }
  function navigate(next: typeof stage) { setStage(next); setError(""); focusHeading(); }
  function goStep(next: number) { setStep(next); setError(""); focusHeading(); }
  function contactDirectly() { markStarted(); setNeeds(n => ({ ...n, service: "partial" })); navigate("contact"); }
  function advance(event: FormEvent) {
    event.preventDefault();
    const issue = step === lastStep ? validateNeeds({ ...needs, people: "" }) : "";
    if (issue) { setError(issue); return; }
    if (step < lastStep) { goStep(step + 1); return; }
    recordFinderEvent("complete"); if (!allCandidates.length) recordFinderEvent("no_results");
    setSeenResults(true); navigate("results");
    askAi(needs, allCandidates.length);
  }
  function toggle(c: TravelCandidate) {
    setError("");
    setChosen(current => {
      const copy = { ...current };
      if (c.key in copy) delete copy[c.key];
      else if (Object.keys(copy).length < 3) copy[c.key] = dates[c.key] || c.departures[0]?.id || "";
      return copy;
    });
  }
  function card(c: TravelCandidate, compact = false, aiReason?: string) {
    return <ChoiceCard key={c.key} candidate={c} compact={compact} aiReason={aiReason} departureId={chosen[c.key] || dates[c.key] || c.departures[0]?.id || ""} selected={c.key in chosen} disabled={!(c.key in chosen) && selected.length >= 3} onSelect={() => toggle(c)} onDate={id => { setDates(current => ({ ...current, [c.key]: id })); if (c.key in chosen) setChosen(current => ({ ...current, [c.key]: id })); }} />;
  }
  function more(list: "dated" | "open", total: number) {
    const rest = total - shown[list];
    return rest > 0 && <button type="button" className="button button-secondary finder-more" onClick={() => setShown(current => ({ ...current, [list]: current[list] + pageSize }))}>再看 {Math.min(pageSize, rest)} 個（還有 {rest} 個）</button>;
  }
  return <div className="finder-panel finder-playful">
    <div className="finder-guide"><span className="finder-guide-icon" aria-hidden="true">↗</span><div><strong>一起找到，喜歡的旅行。</strong><small>{stage === "needs" ? `回答 ${questions.length} 個小問題，AI 會從網站上的行程先幫你挑 3 個；每一題都可以跳過。` : "把喜歡的留下來，其他細節我們一起確認。"}</small></div></div>
    {stage === "needs" && <ol className="finder-progress" aria-label="需求進度">{stepLabels.map((label, i) => <li key={label} className={i === step ? "current" : i < step ? "done" : ""}><button type="button" disabled={i > step} aria-current={i === step ? "step" : undefined} onClick={() => goStep(i)}><span>{i < step ? "✓" : i + 1}</span>{label}</button></li>)}</ol>}
    <p className="finder-kicker">{stage === "needs" ? `小問題 ${step + 1} / ${questions.length}` : stage === "results" ? "你的旅行靈感清單" : "最後一步，交給我們"}</p>
    <h2 ref={heading} tabIndex={-1}>{stage === "needs" ? questions[step] : stage === "results" ? "有沒有讓你心動的選擇？" : "把想法留給 Yui，把期待留給旅行。"}</h2>
    {stage === "needs" && <form onSubmit={advance}>
      <div className="finder-question" key={step}>
        {step === 0 && <><p>選個大方向就好；還沒決定的話，AI 會從全部行程裡挑。</p>
          <div className="finder-chips" role="group" aria-label="目的地"><button type="button" aria-pressed={!needs.destination} onClick={() => change("destination", "")}>還沒決定／其他地方</button>{destinations.map(o => <button key={o.group} type="button" aria-pressed={activeGroup?.group === o.group} onClick={() => change("destination", o.group)}>{o.group}<small>{o.count}</small></button>)}</div>
          {activeGroup && subRegions.length > 1 && <div className="finder-chips finder-subchips" role="group" aria-label={`${activeGroup.group}的地區`}><button type="button" aria-pressed={needs.destination === activeGroup.group} onClick={() => change("destination", activeGroup.group)}>{activeGroup.group}都可以</button>{subRegions.map(r => <button key={r.name} type="button" aria-pressed={needs.destination === r.name} onClick={() => change("destination", r.name)}>{r.name}<small>{r.count}</small></button>)}</div>}
          {destinations.length > 0 && <p className="finder-note">數字是目前可以參考的行程數。</p>}
          <button type="button" className="finder-shortcut" onClick={contactDirectly}>只需要機票、機加酒或包車？直接告訴 Yui →</button></>}
        {step === 1 && <><p>選一個最接近的，AI 會挑適合的行程；不想選可以直接下一題。</p>
          <div className="finder-companions" role="group" aria-label="和誰去">{companionOptions.map(o => <button key={o.id} type="button" className="finder-companion" aria-pressed={needs.companion === o.id} onClick={() => change("companion", needs.companion === o.id ? "" : o.id)}><span className="finder-companion-icon" aria-hidden="true">{companionIcons[o.id]}</span><strong>{o.label}</strong><small>{o.text}</small></button>)}</div></>}
        {step === 2 && <><p>最多選 {maxStyles} 個，AI 會照這些挑行程。</p>
          <div className="finder-chips" role="group" aria-label="想要的旅行">{styleOptions.map(o => { const on = needs.styles.includes(o.id); return <button key={o.id} type="button" aria-pressed={on} disabled={!on && needs.styles.length >= maxStyles} onClick={() => toggleStyle(o.id)}>{o.label}</button>; })}</div>
          <label className="field field-wide"><span>還有什麼小心願？（選填）</span><textarea maxLength={600} value={needs.details} placeholder="例如：想住有溫泉的飯店、媽媽膝蓋不好不想走太多路、想看櫻花。" onChange={e => change("details", e.target.value)} /><small>AI 會參考這段話挑行程，也會完整交給 Yui。</small></label></>}
        {step === 3 && <>
          <p className="finder-field-label" id="finder-months-label">想在哪幾個月出發？（可複選）</p>
          <div className="finder-chips finder-months" role="group" aria-labelledby="finder-months-label"><button type="button" aria-pressed={!needs.months.length} onClick={() => change("months", [])}>還沒決定</button>{months.map(m => <button key={m.value} type="button" aria-pressed={needs.months.includes(m.value)} onClick={() => toggleMonth(m.value)}>{m.label}</button>)}</div>
          <p className="finder-note">還沒公布團期的行程也會列出來，日期由 Yui 幫你確認。</p>
          <p className="finder-field-label" id="finder-budget-label">每人預算抓多少？</p>
          <div className="finder-chips" role="group" aria-labelledby="finder-budget-label">{["", "30000", "50000", "80000"].map(b => <button key={b} type="button" aria-pressed={needs.budget === b} onClick={() => change("budget", b)}>{b ? `${Number(b).toLocaleString()} 元內` : "先不設限"}</button>)}</div>
          <div className="field-grid"><label className="field"><span>或填寫自己的金額（台幣／人）</span><input type="number" min="1" step="1" value={needs.budget} placeholder="例如 45000" onChange={e => change("budget", e.target.value)} /></label><label className="field"><span>從哪裡出發？</span><select value={needs.airport} onChange={e => change("airport", e.target.value)}><option value="">都可以／還沒決定</option>{airports.map(a => <option key={a}>{a}</option>)}</select></label></div>
          <p className="finder-note">卡片顯示行程參考價格，完整費用請查看行程頁與文件。</p></>}
      </div>
      {error && <p className="finder-error" role="alert">{error}</p>}
      <div className="finder-question-footer">{step > 0 ? <button type="button" className="button button-secondary" onClick={() => goStep(step - 1)}>← 上一題</button> : <span>不需登入，也不用先留電話</span>}<button className="button" type="submit">{step === lastStep ? "請 AI 幫我挑 →" : "下一題 →"}</button></div>
    </form>}
    {stage === "results" && <>
      <div className="finder-recap"><span>{needs.destination || "目的地不限"}</span>{needs.companion && <span>{companionLabel(needs.companion)}</span>}{needs.styles.length > 0 && <span>{styleLabels(needs.styles).join("・")}</span>}<span>{monthsText}</span><span>{needs.budget ? `每人 ${Number(needs.budget).toLocaleString()} 元內` : "預算未定"}</span>{needs.airport && <span>{needs.airport}出發</span>}<button type="button" onClick={() => { goStep(0); navigate("needs"); }}>修改我的想法 ↺</button></div>
      <p>先看看符合的行程，收藏最多 3 個版本一起比較。團位、最終報價與同行者需求，再由 Yui 協助確認。</p>
      {!allCandidates.length && <div className="finder-empty"><span aria-hidden="true">🌱</span><h3>這幾個條件放在一起，目前沒有行程。</h3><p>{relax.length ? "放寬其中一項就找得到，也可以不改條件，直接把需求交給 Yui。" : "不用重新填寫，我們會把你的需求交給 Yui。"}</p>{relax.length > 0 && <div className="finder-relax" role="group" aria-label="放寬條件">{relax.map(o => <button key={o.label} type="button" className="button button-secondary" onClick={() => relaxNeeds(o.patch, o.count)}>{o.label}<small>{o.count} 個行程</small></button>)}</div>}</div>}
      {aiNow?.loading && <div className="finder-ai-loading" role="status"><p>✨ AI 正在依你的回答{hasWish ? "和心願" : ""}，從符合條件的 {tripCount} 個行程裡挑選…</p>{waitingForAi && <p>挑好之後，下面會接著列出全部行程。<button type="button" onClick={() => setListShownFor(aiLoadingKey)}>不等了，先看全部行程</button></p>}</div>}
      {aiResult && <section className="finder-ai" aria-labelledby="finder-ai-title">
        <p className="finder-kicker">AI 推薦</p>
        <h3 id="finder-ai-title">{aiPicks.length ? `依你的${hasWish ? "心願" : "回答"}，AI 先挑了這 ${aiPicks.length} 個` : "目前的行程裡，沒有特別貼近這些心願的"}</h3>
        {aiResult.understanding && <p className="finder-ai-understanding">我們讀到的需求：{aiResult.understanding}</p>}
        {aiPicks.length > 0 ? <div className="finder-results">{aiPicks.map(({ candidate, reason }) => card(candidate, false, reason))}</div> : <p>下面是符合條件的全部行程；也可以直接把需求交給 Yui，她會幫你找找看。</p>}
        <p className="finder-note">由 AI 依網站上的行程資料挑選，僅供參考；團位、報價與行程細節以 Yui 確認為準。</p>
      </section>}
      {!waitingForAi && <div className="finder-all">
        {aiResult && aiPicks.length > 0 && dated.length > 0 && <h3 className="finder-all-title">符合條件的全部行程</h3>}
        {dated.length > 0 && <div className="finder-results">{dated.slice(0, shown.dated).map(c => card(c))}</div>}
        {more("dated", dated.length)}
        {open.length > 0 && <section className="finder-open"><h3>{dated.length ? "還有" : "有"} {open.length} 個行程，團期洽詢</h3><p>這些行程還沒公布出發日。喜歡的話一樣可以收藏，日期與報價由 Yui 確認。</p><div className="finder-results">{open.slice(0, shown.open).map(c => card(c))}</div>{more("open", open.length)}</section>}
      </div>}
      {selected.length > 0 && <section className="finder-comparison"><p className="finder-kicker">MY TRAVEL SHORTLIST</p><h3>放在一起，看看更喜歡哪一個。</h3><p>已收藏 {selected.length} / 3。日期、航空、住宿和價格各自列在卡片上。不同價格基準不直接比高低。</p><div className="finder-shortlist">{selected.map(({ candidate }) => card(candidate, true))}</div></section>}
      <div className="finder-footer"><span>{selected.length ? `♡ 已收藏 ${selected.length} 個版本` : "還沒選到也沒關係，Yui 可以幫忙。"}</span><button type="button" className="button" onClick={() => navigate("contact")}>帶著想法，找 Yui 聊聊 →</button></div>
    </>}
    <div className="finder-contact" hidden={stage !== "contact"}>
      <button type="button" className="button button-secondary" onClick={() => navigate(seenResults ? "results" : "needs")}>{seenResults ? "← 返回我的清單" : "← 回到小問題"}</button>
      <div className="finder-contact-needs">
        <p className="finder-field-label" id="finder-service-label">想跟團，還是自組包團？</p>
        <div className="finder-chips" role="group" aria-labelledby="finder-service-label">{serviceChoices.map(s => <button key={s.id} type="button" aria-pressed={needs.service === s.id} onClick={() => changeContact("service", s.id)}>{s.label}</button>)}</div>
        <label className="field finder-people"><span>大概幾個人？（選填）</span><input inputMode="numeric" value={needs.people} placeholder="例如 4" onChange={e => changeContact("people", e.target.value.replace(/\D/g, "").replace(/^0+/, "").slice(0, 3))} /></label>
      </div>
      <p>確認下面的需求摘要，再留下方便聯絡的方式；想出發的日期、天數可以寫在諮詢內容。</p>
      <ContactForm lineUrl={lineUrl} contextMessage={summary} initialMessage="請 Yui 依上述需求協助確認行程。" />
    </div>
  </div>;
}
