import type { Metadata } from "next";
import Link from "next/link";
import { LineFloatingButton } from "@/app/components/LineFloatingButton";
import { SiteFooter } from "@/app/components/SiteFooter";
import { SiteHeader } from "@/app/components/SiteHeader";
import { socialMetadata } from "@/lib/page-metadata";
import { getSiteContent } from "@/lib/site-content";
import { cleanNickname, findPersona, quizAxes } from "@/lib/travel-quiz";
import { HideNickname } from "./HideNickname";
import { PersonaCast } from "./PersonaCast";
import { TravelQuiz } from "./TravelQuiz";
import styles from "./quiz.module.css";

export const dynamic = "force-dynamic";

const title = "旅伴人格測驗：你是哪種旅伴？測出你的靈魂目的地";
const description =
  "10 題測出你的旅伴人格：是排好每一餐的倉鼠、帶團點名的邊境牧羊犬，還是泳池漂浮的海獺？看你的靈魂目的地、最速配的旅伴，再挑一趟適合你的旅行。";

type SearchParams = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ searchParams }: SearchParams): Promise<Metadata> {
  const params = await searchParams;
  return {
    title,
    description,
    alternates: { canonical: "/quiz" },
    // 朋友的邀請連結（?from=…）是同一個測驗，只收錄 /quiz 本身。
    ...(Object.keys(params).length > 0 ? { robots: { index: false, follow: true } } : {}),
    ...socialMetadata({ title, description, path: "/quiz", image: "/quiz/og/quiz.jpg" }),
  };
}

export default async function QuizPage({ searchParams }: SearchParams) {
  const [content, params] = await Promise.all([getSiteContent(), searchParams]);
  const from = findPersona(typeof params.from === "string" ? params.from : undefined);
  const invite = from ? { slug: from.slug, name: cleanNickname(params.name) } : null;

  return (
    <>
      {params.name !== undefined ? <HideNickname /> : null}
      <main className={`public-page ${styles.page}`}>
        <a className="skip-link" href="#quiz-title">跳至測驗</a>
        <SiteHeader brandName={content.brandName} lineUrl={content.lineUrl} active="/quiz" />
        <nav className="page-breadcrumb" aria-label="麵包屑導覽">
          <Link href="/">首頁</Link><span aria-hidden="true">/</span><span aria-current="page">旅伴人格測驗</span>
        </nav>

        <TravelQuiz invite={invite} />

        <section className={styles.how} aria-labelledby="quiz-how-title">
          <h2 id="quiz-how-title">怎麼測出來的？</h2>
          <p>每一題的答案，會把你往三條光譜的其中一邊推。三條光譜的組合，就是你的旅伴人格。</p>
          <ul>
            {quizAxes.map((axis) => (
              <li key={axis.id}>
                <strong>{axis.positive}</strong>
                <span aria-hidden="true" />
                <strong>{axis.negative}</strong>
              </li>
            ))}
          </ul>
        </section>

        <PersonaCast title="先偷看 8 種旅伴" lede="你身邊一定有一隻倉鼠，和一隻永遠在漂的海獺。點進去看看，順便標記你的朋友。" />
      </main>
      <SiteFooter content={content} />
      <LineFloatingButton lineUrl={content.lineUrl} />
    </>
  );
}
