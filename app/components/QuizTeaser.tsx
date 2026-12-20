import Link from "next/link";
import styles from "./QuizTeaser.module.css";

// 首頁「還沒決定去哪？」區塊下方的旅伴測驗入口：三張小插畫疊在一起，點進 /quiz。
const faces = ["hamster", "capybara", "otter"];

export function QuizTeaser() {
  return (
    <Link className={styles.teaser} href="/quiz" data-rv>
      <span className={styles.faces} aria-hidden="true">
        {faces.map((slug) => (
          // eslint-disable-next-line @next/next/no-img-element
          <img key={slug} src={`/quiz/art/${slug}.svg`} alt="" width={400} height={400} loading="lazy" />
        ))}
      </span>
      <span className={styles.text}>
        <strong>還沒頭緒？<span>先測你是哪種旅伴</span></strong>
        <small>10 題 1 分鐘，<span>測出你的靈魂目的地</span></small>
      </span>
      <span className={styles.arrow} aria-hidden="true">→</span>
    </Link>
  );
}
