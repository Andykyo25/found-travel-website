// 旅伴測驗的統計：開始、完成（哪一種人格）、分享（哪個管道）。
// 只記事件種類、人格與分享管道，不記暱稱、網址參數或任何個人資料。
// 寫進伺服器紀錄（Railway logs）；有裝 GA4 時另外送一筆同樣內容的 GA 事件（見 quizAnalyticsEvent）。
import { findPersona, quizEvents, quizShareChannels, type QuizEvent } from "@/lib/travel-quiz";

export type QuizEventDetail = { persona?: string; channel?: string };

/** 伺服器端檢查：事件、人格、管道都要在清單裡，否則整筆不收。 */
export function parseQuizEvent(raw: unknown): ({ event: QuizEvent } & QuizEventDetail) | null {
  if (!raw || typeof raw !== "object") return null;
  const { event, persona, channel } = raw as Record<string, unknown>;
  if (typeof event !== "string" || !(quizEvents as readonly string[]).includes(event)) return null;
  if (persona !== undefined && (typeof persona !== "string" || !findPersona(persona))) return null;
  if (channel !== undefined && (typeof channel !== "string" || !(quizShareChannels as readonly string[]).includes(channel))) return null;
  return { event: event as QuizEvent, ...(persona ? { persona } : {}), ...(channel ? { channel } : {}) };
}

/**
 * 對應到 GA4 的事件名稱與參數。分享用 GA 建議的 share 事件（method＝管道、content_type＝結果或邀請、item_id＝人格），
 * 開始與完成用自訂事件 quiz_start、quiz_complete（persona＝人格）。
 * persona 要在 GA 後台「自訂定義」登記成事件範圍的自訂維度，報表才看得到各人格的人數。
 */
export function quizAnalyticsEvent(event: QuizEvent, detail: QuizEventDetail = {}): [string, Record<string, string>] {
  const persona: Record<string, string> = detail.persona ? { persona: detail.persona } : {};
  switch (event) {
    case "start":
      return ["quiz_start", {}];
    case "complete":
      return ["quiz_complete", persona];
    case "share":
    case "invite":
      return [
        "share",
        {
          content_type: event === "share" ? "quiz_result" : "quiz_invite",
          ...(detail.channel ? { method: detail.channel } : {}),
          ...(detail.persona ? { item_id: detail.persona } : {}),
        },
      ];
  }
}

/** 前台呼叫：送出一筆，失敗就算了，不影響作答。 */
export function recordQuizEvent(event: QuizEvent, detail: QuizEventDetail = {}) {
  window.gtag?.("event", ...quizAnalyticsEvent(event, detail));
  void fetch("/api/quiz-events", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ event, ...detail }),
    keepalive: true,
  }).catch(() => {});
}

/**
 * 邀請連結裡朋友的暱稱（?name=）只給伺服器畫頁面用。頁面一打開就用這段內嵌程式把它從網址列拿掉：
 * GA 是在頁面可互動後才載入，讀到的網址就不含暱稱（GA 的條款不允許送出姓名之類的個資），
 * 朋友再把網址轉傳出去也不會帶著別人的暱稱。
 */
export const hideNicknameScript = `try{var u=new URL(location.href);if(u.searchParams.has("name")){u.searchParams.delete("name");history.replaceState(history.state,"",u.pathname+u.search+u.hash)}}catch(e){}`;
