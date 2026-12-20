"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { SplitText } from "@/app/components/SplitText";
import { encodePercents, findPersona, personaFromAnswers, personaName, personaPath, personas, quizQuestions } from "@/lib/travel-quiz";
import { recordQuizEvent } from "@/lib/quiz-events";
import styles from "./quiz.module.css";

/** 存在這台裝置上的上一次結果：只有人格與光譜，不送到伺服器。 */
const lastResultKey = "found-quiz-result";
const letters = ["A", "B", "C", "D"];
// 「分析中」停留多久再跳到結果頁：太快沒有揭曉的感覺，太慢會不耐煩。
const revealMs = 1500;
// 首頁大圖疊三張插畫。
const fan = ["cat", "capybara", "raccoon"];

type Invite = { slug: string; name: string } | null;
type Saved = { slug: string; s: string };

function readLastResult(): Saved | null {
  try {
    const saved = JSON.parse(localStorage.getItem(lastResultKey) ?? "null");
    return saved && findPersona(saved.slug) && typeof saved.s === "string" ? saved : null;
  } catch {
    return null;
  }
}

export function TravelQuiz({ invite }: { invite: Invite }) {
  const router = useRouter();
  const [step, setStep] = useState<"intro" | "calculating" | number>("intro");
  const [answers, setAnswers] = useState<number[]>([]);
  const [last, setLast] = useState<Saved | null>(null);
  const [spin, setSpin] = useState(0);
  const questionRef = useRef<HTMLHeadingElement>(null);
  const topRef = useRef<HTMLDivElement>(null);
  const inviter = invite ? findPersona(invite.slug) : undefined;

  // localStorage 只能在掛載後讀；伺服器畫面沒有「上次的結果」，掛載後才補上。
  useEffect(() => {
    const saved = readLastResult();
    if (saved) queueMicrotask(() => setLast(saved));
  }, []);

  // 換題時把焦點移到題目上，螢幕閱讀器才會念出新題目；手機也捲回題目頂端。
  useEffect(() => {
    if (typeof step !== "number") return;
    questionRef.current?.focus({ preventScroll: true });
    const top = topRef.current?.getBoundingClientRect().top ?? 0;
    if (top < 0 || top > window.innerHeight * 0.4) topRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [step]);

  // 分析中：插畫輪流閃過，最後跳到結果頁。
  useEffect(() => {
    if (step !== "calculating") return;
    const result = personaFromAnswers(answers);
    if (!result) return;
    const s = encodePercents(result.percents);
    try {
      localStorage.setItem(lastResultKey, JSON.stringify({ slug: result.persona.slug, s }));
    } catch {
      // 無痕模式可能存不進去，不影響結果。
    }
    recordQuizEvent("complete", { persona: result.persona.slug });
    const query = new URLSearchParams({ s });
    if (inviter) {
      query.set("with", inviter.slug);
      if (invite?.name) query.set("name", invite.name);
    }
    const href = `${personaPath(result.persona)}?${query}`;
    router.prefetch(href);
    const timer = window.setInterval(() => setSpin((value) => value + 1), 110);
    // 帶著朋友暱稱時整頁載入：站內換頁會被 GA 記成一次瀏覽（連同網址裡的暱稱），
    // 整頁載入時結果頁會先把暱稱從網址列拿掉，GA 才載入（見 HideNickname）。
    const done = window.setTimeout(() => {
      if (query.has("name")) window.location.assign(new URL(href, window.location.href));
      else router.push(href);
    }, revealMs);
    return () => {
      window.clearInterval(timer);
      window.clearTimeout(done);
    };
  }, [step, answers, router, inviter, invite]);

  function start() {
    setAnswers([]);
    setStep(0);
    recordQuizEvent("start");
  }

  function choose(index: number) {
    if (typeof step !== "number") return;
    setAnswers([...answers.slice(0, step), index]);
    setStep(step + 1 < quizQuestions.length ? step + 1 : "calculating");
  }

  // 數字鍵 1～4 直接作答。
  useEffect(() => {
    if (typeof step !== "number") return;
    const onKey = (event: KeyboardEvent) => {
      if (event.altKey || event.ctrlKey || event.metaKey || event.repeat) return;
      const index = Number(event.key) - 1;
      if (Number.isInteger(index) && index >= 0 && index < 4) choose(index);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (step === "calculating") {
    const shown = personas[spin % personas.length];
    return (
      <div className={styles.calculating} ref={topRef} role="status">
        <div className={styles.calcArt} aria-hidden="true">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`/quiz/art/${shown.slug}.svg`} alt="" width={400} height={400} />
        </div>
        <p className={styles.calcText}>正在翻你的行李箱，比對 8 種旅伴人格…</p>
      </div>
    );
  }

  if (typeof step === "number") {
    const question = quizQuestions[step];
    return (
      <div className={styles.play} ref={topRef}>
        <div className={styles.progress}>
          <span className={styles.progressNo} aria-hidden="true">Q{String(step + 1).padStart(2, "0")}</span>
          <span className={styles.progressBar} aria-hidden="true"><i style={{ width: `${((step + 1) / quizQuestions.length) * 100}%` }} /></span>
          <span className={styles.progressTotal}>第 {step + 1} 題，共 {quizQuestions.length} 題</span>
        </div>
        <div className={styles.question} key={question.id}>
          <h2 ref={questionRef} tabIndex={-1}>{question.text}</h2>
          <ol className={styles.options}>
            {question.options.map((option, index) => (
              <li key={option.text} style={{ "--i": index } as CSSProperties}>
                <button type="button" onClick={() => choose(index)} aria-pressed={answers[step] === index}>
                  <span className={styles.letter} aria-hidden="true">{letters[index]}</span>
                  <span>{option.text}</span>
                </button>
              </li>
            ))}
          </ol>
        </div>
        <div className={styles.playFoot}>
          <button type="button" className={styles.back} onClick={() => setStep(step > 0 ? step - 1 : "intro")}>
            <span aria-hidden="true">←</span> {step > 0 ? "上一題" : "回到說明"}
          </button>
          <span className={styles.hint}>也可以按鍵盤 1～4 作答</span>
        </div>
      </div>
    );
  }

  const lastPersona = last ? findPersona(last.slug) : undefined;
  return (
    <section className={styles.intro} ref={topRef} aria-labelledby="quiz-title">
      <div className={styles.introCopy}>
        <p className="eyebrow"><span />TRAVEL PERSONALITY QUIZ</p>
        <SplitText as="h1" id="quiz-title" text="你是哪種旅伴？" />
        <p className={styles.lede}>
          10 道題目，測出你的旅伴人格和靈魂目的地。測完把結果丟到群組，標記你的旅伴，看看你們一起出國會不會吵架。
        </p>
        {inviter ? (
          <div className={styles.invite}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`/quiz/art/${inviter.slug}.svg`} alt="" width={400} height={400} />
            <p>
              <strong>{invite?.name || "你的朋友"}</strong>測出來是「{personaName(inviter)}」。
              <br />換你測，看看你們一起旅行有多速配！
            </p>
          </div>
        ) : null}
        <div className={styles.introActions}>
          <button type="button" className={`fh-btn ${styles.start}`} onClick={start}>
            <span>{inviter ? "開始測驗，算算速配度" : "開始測驗"}</span>
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14m-6-6 6 6-6 6" /></svg>
          </button>
          <p className={styles.meta}>10 題・大約 1 分鐘・不用留任何資料</p>
        </div>
        {lastPersona && last ? (
          <p className={styles.lastResult}>
            上次你是「{personaName(lastPersona)}」・<Link href={`${personaPath(lastPersona)}?s=${last.s}`}>再看一次結果</Link>
          </p>
        ) : null}
      </div>
      <div className={styles.fan} aria-hidden="true">
        {fan.map((slug, index) => (
          // eslint-disable-next-line @next/next/no-img-element
          <img key={slug} src={`/quiz/art/${slug}.svg`} alt="" width={400} height={400} style={{ "--n": index - 1 } as CSSProperties} />
        ))}
      </div>
    </section>
  );
}
