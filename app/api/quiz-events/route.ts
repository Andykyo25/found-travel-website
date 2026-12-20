import { NextRequest, NextResponse } from "next/server";
import { parseQuizEvent } from "@/lib/quiz-events";
import { isSameOriginRequest } from "@/lib/studio-auth";

// 旅伴測驗的營運計數（開始、完成、分享），寫進伺服器紀錄；不是不重複訪客數。
let windowStart = Date.now();
let count = 0;
export async function POST(request: NextRequest) {
  if (!isSameOriginRequest(request)) return new NextResponse(null, { status: 403 });
  if (Date.now() - windowStart > 60000) { windowStart = Date.now(); count = 0; }
  if (++count > 300) return new NextResponse(null, { status: 429 });
  const raw = await request.text();
  if (raw.length > 200) return new NextResponse(null, { status: 400 });
  try {
    const event = parseQuizEvent(JSON.parse(raw));
    if (!event) return new NextResponse(null, { status: 400 });
    console.info(JSON.stringify({ metric: "travel_quiz", ...event, at: new Date().toISOString() }));
    return new NextResponse(null, { status: 204 });
  } catch {
    return new NextResponse(null, { status: 400 });
  }
}
