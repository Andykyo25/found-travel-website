import Link from "next/link";
import type { CSSProperties } from "react";
import { personaPath, personas } from "@/lib/travel-quiz";
import styles from "./quiz.module.css";

// 8 種旅伴一覽：測驗首頁「先偷看」，結果頁「看看其他旅伴」；目前這一種標成 aria-current。
export function PersonaCast({ current, title, lede }: { current?: string; title: string; lede: string }) {
  return (
    <section className={styles.cast} aria-labelledby="quiz-cast-title">
      <div className={styles.sectionHead}>
        <p className={styles.kickerLine}>8 TRAVEL PERSONALITIES</p>
        <h2 id="quiz-cast-title">{title}</h2>
        <p>{lede}</p>
      </div>
      <ul className={styles.castGrid}>
        {personas.map((persona) => (
          <li key={persona.slug}>
            <Link
              href={personaPath(persona)}
              aria-current={persona.slug === current ? "page" : undefined}
              style={{ "--q-bg": persona.color.bg, "--q-accent": persona.color.accent } as CSSProperties}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/quiz/art/${persona.slug}.svg`} alt="" width={400} height={400} loading="lazy" />
              <span className={styles.castAnimal}>{persona.animal}</span>
              <strong>{persona.title}</strong>
              <small>{persona.headline}</small>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
