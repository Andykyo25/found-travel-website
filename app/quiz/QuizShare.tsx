"use client";

import { useEffect, useState, type MouseEvent } from "react";
import { cleanNickname, inviteText, quizShareText, type TravelPersona } from "@/lib/travel-quiz";
import { recordQuizEvent } from "@/lib/quiz-events";
import styles from "./quiz.module.css";

type Channel = "line" | "facebook" | "threads" | "copy" | "native" | "image";
type SharePersona = Pick<TravelPersona, "slug" | "animal" | "title" | "headline">;

const lineShare = (text: string) => `https://line.me/R/share?text=${encodeURIComponent(text)}`;
const facebookShare = (url: string) => `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`;
const threadsShare = (text: string) => `https://www.threads.net/intent/post?text=${encodeURIComponent(text)}`;

async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/** 分享結果與邀請朋友：LINE、Facebook、Threads、複製連結、手機的分享選單、存結果圖（IG 限動）。 */
export function QuizShare({ persona, url, origin }: { persona: SharePersona; url: string; origin: string }) {
  const [copied, setCopied] = useState<"result" | "invite" | "">("");
  const [canShare, setCanShare] = useState(false);
  const [nickname, setNickname] = useState("");
  const shareText = quizShareText(persona);
  const name = cleanNickname(nickname);
  const invite = new URL("/quiz", origin);
  invite.searchParams.set("from", persona.slug);
  if (name) invite.searchParams.set("name", name);
  const inviteUrl = invite.toString();
  const inviteMessage = inviteText(persona, name);
  const image = `/quiz/story/${persona.slug}.jpg`;

  // 手機才有系統分享選單；伺服器畫面先不顯示這顆按鈕。
  useEffect(() => {
    if (typeof navigator.share === "function") queueMicrotask(() => setCanShare(true));
  }, []);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(""), 2200);
    return () => window.clearTimeout(timer);
  }, [copied]);

  const track = (event: "share" | "invite", channel: Channel) => recordQuizEvent(event, { persona: persona.slug, channel });

  async function nativeShare(kind: "result" | "invite") {
    track(kind === "result" ? "share" : "invite", "native");
    try {
      await navigator.share(kind === "result" ? { title: "旅伴人格測驗", text: shareText, url } : { title: "旅伴人格測驗", text: inviteMessage, url: inviteUrl });
    } catch {
      // 使用者取消分享，不用處理。
    }
  }

  // 存結果圖：手機能分享檔案就直接叫出分享選單（可以選 IG 限動），不行就下載圖片。
  async function shareImage(event: MouseEvent<HTMLAnchorElement>) {
    track("share", "image");
    if (typeof navigator.canShare !== "function") return;
    try {
      const blob = await fetch(image).then((response) => response.blob());
      const file = new File([blob], `旅伴人格-${persona.animal}.jpg`, { type: "image/jpeg" });
      if (!navigator.canShare({ files: [file] })) return;
      event.preventDefault();
      await navigator.share({ files: [file], text: `${shareText} ${url}` });
    } catch {
      // 取消或不支援時，連結本身會下載圖片。
    }
  }

  return (
    <div className={styles.shareBox}>
      <div className={styles.shareGroup}>
        <h3>分享你的結果</h3>
        <p>丟到群組，看看大家同不同意。</p>
        <div className={styles.shareButtons}>
          <a className={styles.shareLine} href={lineShare(`${shareText}\n${url}`)} target="_blank" rel="noopener" onClick={() => track("share", "line")}>LINE</a>
          <a href={facebookShare(url)} target="_blank" rel="noopener" onClick={() => track("share", "facebook")}>Facebook</a>
          <a href={threadsShare(`${shareText} ${url}`)} target="_blank" rel="noopener" onClick={() => track("share", "threads")}>Threads</a>
          <button type="button" onClick={async () => { track("share", "copy"); if (await copyText(`${shareText} ${url}`)) setCopied("result"); }}>
            {copied === "result" ? "已複製" : "複製連結"}
          </button>
          {canShare ? <button type="button" onClick={() => nativeShare("result")}>更多…</button> : null}
        </div>
        <a className={styles.storyLink} href={image} download={`旅伴人格-${persona.animal}.jpg`} onClick={shareImage}>
          <span aria-hidden="true">↓</span> 存結果圖，發 IG 限動
        </a>
      </div>

      <div className={styles.shareGroup}>
        <h3>邀朋友來測速配度</h3>
        <p>朋友測完，會看到你們一起旅行的速配指數。</p>
        <label className={styles.nickname}>
          <span>你的暱稱（選填，會顯示在邀請頁）</span>
          <input value={nickname} onChange={(event) => setNickname(event.target.value)} maxLength={10} placeholder="例如：小美" autoComplete="nickname" />
        </label>
        <div className={styles.shareButtons}>
          <a className={styles.shareLine} href={lineShare(`${inviteMessage}\n${inviteUrl}`)} target="_blank" rel="noopener" onClick={() => track("invite", "line")}>用 LINE 邀請</a>
          <button type="button" onClick={async () => { track("invite", "copy"); if (await copyText(`${inviteMessage} ${inviteUrl}`)) setCopied("invite"); }}>
            {copied === "invite" ? "已複製邀請" : "複製邀請連結"}
          </button>
          {canShare ? <button type="button" onClick={() => nativeShare("invite")}>更多…</button> : null}
        </div>
      </div>
      <p className={styles.srOnly} role="status">{copied ? "已複製到剪貼簿" : ""}</p>
    </div>
  );
}
