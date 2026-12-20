// 旅伴測驗的統計：開始、完成（哪一種人格）、分享（哪個管道）。
// 只記事件種類、人格與分享管道，不記暱稱、網址參數或任何個人資料；寫進伺服器紀錄（Railway logs）。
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

/** 前台呼叫：送出一筆，失敗就算了，不影響作答。 */
export function recordQuizEvent(event: QuizEvent, detail: QuizEventDetail = {}) {
  void fetch("/api/quiz-events", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ event, ...detail }),
    keepalive: true,
  }).catch(() => {});
}
