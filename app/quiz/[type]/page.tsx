import type { Metadata } from "next";
import type { CSSProperties } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { JsonLd } from "@/app/components/JsonLd";
import { LineFloatingButton } from "@/app/components/LineFloatingButton";
import { PackageCard } from "@/app/components/PackageCard";
import { SiteFooter } from "@/app/components/SiteFooter";
import { SiteHeader } from "@/app/components/SiteHeader";
import { linePrefillAttributes } from "@/lib/inquiry-events";
import { lineAccountId } from "@/lib/line-account";
import { socialMetadata } from "@/lib/page-metadata";
import { getSiteContent } from "@/lib/site-content";
import { getSiteOrigin } from "@/lib/site-url";
import { breadcrumbJsonLd } from "@/lib/structured-data";
import {
  bestMatch,
  cleanNickname,
  compatibility,
  decodePercents,
  findPersona,
  personaName,
  personaPath,
  personaTrips,
  quizAxes,
  worstMatch,
  type TravelPersona,
} from "@/lib/travel-quiz";
import { HideNickname } from "../HideNickname";
import { PersonaCast } from "../PersonaCast";
import { QuizShare } from "../QuizShare";
import styles from "../quiz.module.css";

// 旅伴人格結果頁（/quiz/capybara）：分享出去的就是這一頁。
// ?s=72-58-64 是自己測出來的光譜（顯示「你的結果」），?with=raccoon&name=小美 是朋友邀請的速配度。
// 沒有參數時是一般的人格介紹頁，給朋友點進來看、也讓搜尋引擎收錄。
export const dynamic = "force-dynamic";

type PageProps = {
  params: Promise<{ type: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

const one = (value: string | string[] | undefined) => (typeof value === "string" ? value : undefined);


export async function generateMetadata({ params, searchParams }: PageProps): Promise<Metadata> {
  const [{ type }, query] = await Promise.all([params, searchParams]);
  const persona = findPersona(type);
  if (!persona) return { title: "找不到這個旅伴人格" };
  const title = `${persona.animal}型旅伴：${persona.title}｜旅伴人格測驗`;
  const description = `${persona.headline}${persona.portrait.split("。")[0]}。你的靈魂目的地是${persona.soul.name}，看看最速配的旅伴和適合你的行程。`;
  return {
    title,
    description,
    alternates: { canonical: personaPath(persona) },
    ...(Object.keys(query).length > 0 ? { robots: { index: false, follow: true } } : {}),
    ...socialMetadata({ title, description, path: personaPath(persona), image: `/quiz/og/${persona.slug}.jpg` }),
  };
}

function personaStyle(persona: TravelPersona) {
  return { "--q-bg": persona.color.bg, "--q-accent": persona.color.accent, "--q-deep": persona.color.deep } as CSSProperties;
}

function MatchCard({ label, persona, other }: { label: string; persona: TravelPersona; other: TravelPersona }) {
  const match = compatibility(persona, other);
  return (
    <Link className={styles.matchCard} href={personaPath(other)} style={personaStyle(other)}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={`/quiz/art/${other.slug}.svg`} alt="" width={400} height={400} loading="lazy" />
      <span className={styles.matchLabel}>{label}</span>
      <strong>{personaName(other)}</strong>
      <span className={styles.matchScore}><b>{match.score}</b>% ・{match.title}</span>
      <p>{match.text}</p>
      <span className={styles.matchTag}>快把這頁傳給你身邊的<span>{other.animal} <i aria-hidden="true">→</i></span></span>
    </Link>
  );
}

export default async function PersonaPage({ params, searchParams }: PageProps) {
  const [{ type }, query] = await Promise.all([params, searchParams]);
  const persona = findPersona(type);
  if (!persona) notFound();
  const [content, origin] = await Promise.all([getSiteContent(), getSiteOrigin()]);
  const percents = decodePercents(one(query.s));
  const own = percents !== null;
  const friend = findPersona(one(query.with));
  const friendName = cleanNickname(query.name) || "你的朋友";
  const friendMatch = friend ? compatibility(persona, friend) : null;
  const trips = personaTrips(persona, content.trips, { limit: 3 });
  const best = bestMatch(persona);
  const worst = worstMatch(persona);
  const path = personaPath(persona);
  const url = `${origin}${path}`;
  const linePrefill = linePrefillAttributes(
    await lineAccountId(content.lineUrl),
    `你好，我測出來是「${personaName(persona)}」，想問問適合我的行程\n想出發的月份：\n人數：\n${url}`,
  );
  const tags = quizAxes.map((axis) => (persona.code[axis.id] === 1 ? axis.positive : axis.negative));
  const crumbs = [
    { name: "首頁", path: "/" },
    { name: "旅伴人格測驗", path: "/quiz" },
    { name: personaName(persona), path },
  ];

  return (
    <>
      {query.name !== undefined ? <HideNickname /> : null}
      <main className={`public-page ${styles.page}`} style={personaStyle(persona)}>
        <a className="skip-link" href="#persona-title">跳至測驗結果</a>
        <SiteHeader brandName={content.brandName} lineUrl={content.lineUrl} active="/quiz" />
        <JsonLd data={[breadcrumbJsonLd(crumbs, origin)]} />
        <nav className="page-breadcrumb" aria-label="麵包屑導覽">
          <Link href="/">首頁</Link><span aria-hidden="true">/</span>
          <Link href="/quiz">旅伴人格測驗</Link><span aria-hidden="true">/</span>
          <span aria-current="page">{personaName(persona)}</span>
        </nav>

        <section className={styles.hero} aria-labelledby="persona-title">
          <div className={styles.heroArt}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`/quiz/art/${persona.slug}.svg`} alt={`${personaName(persona)}的插畫`} width={400} height={400} fetchPriority="high" />
          </div>
          <div className={styles.heroCopy}>
            <p className={styles.heroKicker}>{own ? "你的旅伴人格是" : "旅伴人格"}<span>{persona.eyebrow}</span></p>
            <h1 id="persona-title" className={styles.title}>
              <span className={styles.heroAnimal}>{persona.animal}型旅伴</span>
              {persona.title}
            </h1>
            <p className={styles.headline}>「{persona.headline}」</p>
            <ul className={styles.tags} aria-label="旅行光譜">
              {tags.map((tag) => <li key={tag}>#{tag}</li>)}
            </ul>
            {percents ? (
              <dl className={styles.spectrum}>
                {quizAxes.map((axis) => {
                  const positive = persona.code[axis.id] === 1;
                  const value = percents[axis.id];
                  // 刻度位置：0% 在左（正向那一端），100% 在右。
                  const left = positive ? 100 - value : value;
                  return (
                    <div key={axis.id}>
                      <dt className={styles.srOnly}>{axis.positive}或{axis.negative}</dt>
                      <dd>
                        <span className={positive ? styles.on : undefined}>{axis.positive}{positive ? ` ${value}%` : ""}</span>
                        <span className={styles.track} aria-hidden="true"><i style={{ left: `${left}%` }} /></span>
                        <span className={positive ? undefined : styles.on}>{positive ? "" : `${value}% `}{axis.negative}</span>
                      </dd>
                    </div>
                  );
                })}
              </dl>
            ) : null}
            <div className={styles.heroActions}>
              {own ? (
                <a className="fh-btn" href="#share">分享我的結果</a>
              ) : (
                <Link className="fh-btn" href="/quiz">測測我是哪一種</Link>
              )}
              <a className={styles.textLink} href="#trips">看看適合的行程 <span aria-hidden="true">↓</span></a>
            </div>
          </div>
        </section>

        {friend && friendMatch ? (
          <section className={styles.versus} aria-labelledby="versus-title" style={personaStyle(friend)}>
            <div className={styles.versusArt} aria-hidden="true">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/quiz/art/${persona.slug}.svg`} alt="" width={400} height={400} />
              <span>×</span>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/quiz/art/${friend.slug}.svg`} alt="" width={400} height={400} />
            </div>
            <div>
              <p className={styles.versusKicker}>你 × {friendName}（{personaName(friend)}）</p>
              <h2 id="versus-title">旅伴速配度 <b>{friendMatch.score}%</b>・{friendMatch.title}</h2>
              <p>{friendMatch.text}</p>
            </div>
          </section>
        ) : null}

        <section className={styles.portrait} aria-labelledby="portrait-title">
          <div className={styles.portraitMain}>
            <p className={styles.kickerLine}>WHO YOU ARE</p>
            <h2 id="portrait-title">{own ? "你是這樣的旅伴" : `${persona.animal}型旅伴是這樣的人`}</h2>
            <p className={styles.portraitText}>{persona.portrait}</p>
            <div className={styles.powers}>
              <div><span>旅行超能力</span><strong>{persona.superpower}</strong></div>
              <div><span>致命弱點</span><strong>{persona.weakness}</strong></div>
            </div>
          </div>
          <div className={styles.portraitSide}>
            <h3>{persona.animal}的三大症狀</h3>
            <ol className={styles.symptoms}>
              {persona.symptoms.map((symptom) => <li key={symptom}>{symptom}</li>)}
            </ol>
            <h3>旅伴使用說明書</h3>
            <ul className={styles.manual}>
              {persona.manual.map((line) => <li key={line}>{line}</li>)}
            </ul>
          </div>
        </section>

        <section className={styles.soul} id="trips" aria-labelledby="soul-title">
          <div className={styles.soulHead}>
            <p className={styles.kickerLine}>YOUR SOUL DESTINATION</p>
            <h2 id="soul-title"><small>{own ? "你的靈魂目的地" : "靈魂目的地"}</small>{persona.soul.name}</h2>
            <p>{persona.soul.text}</p>
          </div>
          {trips.length > 0 ? (
            <>
              <h3 className={styles.tripsTitle}>適合{persona.animal}型旅伴的行程</h3>
              <div className="fh-grid">
                {trips.map(({ trip }, index) => <PackageCard key={trip.id} trip={trip} index={index} />)}
              </div>
            </>
          ) : (
            <p className={styles.noTrips}>這類行程正在安排中，可以先用 AI 幫你從其他行程挑挑看，或直接問 Yui。</p>
          )}
          <div className={styles.tripActions}>
            <Link className={styles.textLink} href={persona.more.href}>看全部{persona.more.label} <span aria-hidden="true">→</span></Link>
            <Link className={styles.textLink} href="/find-trip">讓 AI 依預算和日期幫我挑 <span aria-hidden="true">→</span></Link>
            <Link className={styles.textLink} href={`/contact?quiz=${persona.slug}`}>留言請 Yui 推薦 <span aria-hidden="true">→</span></Link>
            <a className={styles.textLink} href={content.lineUrl} target="_blank" rel="noreferrer" {...linePrefill}>LINE 問 Yui 適合我的行程 <span aria-hidden="true">↗</span></a>
          </div>
        </section>

        <section className={styles.matches} aria-labelledby="matches-title">
          <div className={styles.sectionHead}>
            <p className={styles.kickerLine}>TRAVEL BUDDY MATCH</p>
            <h2 id="matches-title">誰跟{own ? "你" : `${persona.animal}型旅伴`}最合拍？</h2>
          </div>
          <div className={styles.matchGrid}>
            <MatchCard label="最佳旅伴" persona={persona} other={best} />
            <MatchCard label="建議分開旅行" persona={persona} other={worst} />
          </div>
        </section>

        <section className={styles.share} id="share" aria-label="分享與邀請">
          <QuizShare persona={{ slug: persona.slug, animal: persona.animal, title: persona.title, headline: persona.headline }} url={url} origin={origin} />
          {own ? null : (
            <p className={styles.shareCta}>還不知道自己是哪一種？<Link href="/quiz">花 1 分鐘測一下</Link></p>
          )}
        </section>

        <PersonaCast current={persona.slug} title="看看其他 7 種旅伴" lede="一起出國的朋友是哪一種？點進去看，猜對了就傳給他。" />

        <p className={styles.retake}><Link href="/quiz">{own ? "再測一次" : "開始測驗"} <span aria-hidden="true">→</span></Link></p>
      </main>
      <SiteFooter content={content} />
      <LineFloatingButton lineUrl={content.lineUrl} prefill={linePrefill} />
    </>
  );
}
