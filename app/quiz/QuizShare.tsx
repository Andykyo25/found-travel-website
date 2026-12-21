"use client";

import { useEffect, useState } from "react";
import { cleanNickname, inviteText, quizShareText, type QuizShareChannel, type TravelPersona } from "@/lib/travel-quiz";
import { recordQuizEvent } from "@/lib/quiz-events";
import styles from "./quiz.module.css";

type SharePersona = Pick<TravelPersona, "slug" | "animal" | "title" | "headline">;

const lineShare = (text: string) => `https://line.me/R/share?text=${encodeURIComponent(text)}`;

async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/**
 * 分享結果：結果圖直接放在頁面上（手機長按存圖，電腦有下載連結），連結走手機的分享選單，
 * 裡面就有 LINE、Threads、IG、Messenger 等已安裝的 App；沒有分享選單的瀏覽器改成複製連結。
 * 邀請朋友：LINE、複製邀請連結、分享選單。
 */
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
  const imageName = `旅伴人格-${persona.animal}.jpg`;

  // 有系統分享選單（手機、部分電腦瀏覽器）才用它；伺服器畫面先當作沒有。
  useEffect(() => {
    if (typeof navigator.share === "function") queueMicrotask(() => setCanShare(true));
  }, []);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(""), 2200);
    return () => window.clearTimeout(timer);
  }, [copied]);

  const track = (event: "share" | "invite", channel: QuizShareChannel) => recordQuizEvent(event, { persona: persona.slug, channel });

  async function copy(kind: "result" | "invite") {
    track(kind === "result" ? "share" : "invite", "copy");
    if (await copyText(kind === "result" ? `${shareText} ${url}` : `${inviteMessage} ${inviteUrl}`)) setCopied(kind);
  }

  async function share(kind: "result" | "invite") {
    if (!canShare) return copy(kind);
    track(kind === "result" ? "share" : "invite", "native");
    try {
      await navigator.share(kind === "result" ? { title: "旅伴人格測驗", text: shareText, url } : { title: "旅伴人格測驗", text: inviteMessage, url: inviteUrl });
    } catch {
      // 使用者取消分享，不用處理。
    }
  }

  return (
    <div className={styles.shareBox}>
      <div className={`${styles.shareGroup} ${styles.shareResult}`}>
        <figure className={styles.storyCard}>
          {/* 不包在連結裡：手機長按圖片才會出現「儲存圖片」。 */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={image}
            alt={`${persona.animal}型旅伴：${persona.title}的結果圖`}
            width={1080}
            height={1920}
            loading="lazy"
            onContextMenu={() => track("share", "image")}
          />
        </figure>
        <div className={styles.shareCopy}>
          <h3>分享你的結果</h3>
          <p className={styles.touchOnly}>長按結果圖就能存到手機，發 IG 限動或丟到群組都可以。</p>
          <p className={styles.pointerOnly}>把結果圖存下來發 IG 限動，或把連結丟到群組，看看大家同不同意。</p>
          <div className={styles.shareButtons}>
            <button type="button" className={styles.sharePrimary} onClick={() => share("result")}>
              {copied === "result" && !canShare ? "已複製連結" : "分享連結"}
            </button>
            {canShare ? (
              <button type="button" onClick={() => copy("result")}>{copied === "result" ? "已複製" : "複製連結"}</button>
            ) : null}
            <a className={styles.pointerOnly} href={image} download={imageName} onClick={() => track("share", "image")}>下載結果圖</a>
          </div>
        </div>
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
          <button type="button" onClick={() => copy("invite")}>{copied === "invite" ? "已複製邀請" : "複製邀請連結"}</button>
          {canShare ? <button type="button" onClick={() => share("invite")}>分享邀請連結</button> : null}
        </div>
      </div>
      <p className={styles.srOnly} role="status">{copied ? "已複製到剪貼簿" : ""}</p>
    </div>
  );
}
