import Link from "next/link";
import { notFound } from "next/navigation";
import { JsonLd } from "@/app/components/JsonLd";
import { LineFloatingButton } from "@/app/components/LineFloatingButton";
import { SiteFooter } from "@/app/components/SiteFooter";
import { SiteHeader } from "@/app/components/SiteHeader";
import { SplitText } from "@/app/components/SplitText";
import { DestinationTripRow } from "@/app/components/DestinationTripRow";
import { datedSentence, destinationTitle, summarizeTrips, tripDestinations } from "@/lib/destinations";
import { tripListFaqs } from "@/lib/destination-guides";
import { socialMetadata, truncateText } from "@/lib/page-metadata";
import { getSiteContent } from "@/lib/site-content";
import { getSiteOrigin } from "@/lib/site-url";
import { agencyId, breadcrumbJsonLd, faqJsonLd } from "@/lib/structured-data";
import { allThemes, findTheme, themeIndexable, themePath, themeTrips, type Theme } from "@/lib/themes";
import { departureMonthOptions, departureRows, upcomingDepartureRows } from "@/lib/trip-filters";
import { tripPath } from "@/lib/trip-values";
import type { Trip } from "@/lib/site-content";

// 主題頁：行程主題（極光、賞楓…）列出跨目的地的行程；服務主題（企業旅遊、高爾夫…）介紹服務與流程。
// 主題清單在 lib/themes.ts。
export const dynamic = "force-dynamic";

type PageProps = { params: Promise<{ slug: string }> };

/** 開頭的介紹：行程主題寫資料算得出來的事實，服務主題用固定的一句話。 */
function themeIntro(theme: Theme, trips: Trip[]) {
  // 服務主題、或行程主題這季剛好沒有行程時，用固定的一句話，不寫「0 個行程」。
  if (theme.kind === "service" || trips.length === 0) return theme.summary;
  const summary = summarizeTrips(trips);
  const places = tripDestinations(trips).map((destination) => destination.name);
  const coverage = places.length > 1 ? `，分布在${places.slice(0, 6).join("、")}${places.length > 6 ? "等地" : ""}` : "";
  const dated = datedSentence({ trips, ...summary });
  return `找到了旅行社目前有 ${trips.length} 個${theme.name}行程${coverage}。${dated ? `${dated}。` : ""}`;
}

export async function generateMetadata({ params }: PageProps) {
  const { slug } = await params;
  const theme = findTheme(slug);
  if (!theme) return { title: "找不到這個主題" };
  const { trips } = await getSiteContent();
  const list = themeTrips(theme, trips);
  const title = list.length > 0 ? `${theme.title}｜${list.length} 個行程` : theme.title;
  const description = truncateText(`${themeIntro(theme, list)}${theme.guide[0] ?? ""}`, 160);
  return {
    title,
    description,
    alternates: { canonical: themePath(theme) },
    ...(themeIndexable(theme, trips) ? {} : { robots: { index: false, follow: true } }),
    ...socialMetadata({ title, description, path: themePath(theme), image: list[0]?.image || undefined }),
  };
}

export default async function ThemePage({ params }: PageProps) {
  const { slug } = await params;
  const theme = findTheme(slug);
  if (!theme) notFound();
  const [content, origin] = await Promise.all([getSiteContent(), getSiteOrigin()]);
  const path = themePath(theme);
  const list = themeTrips(theme, content.trips);
  const { ordered, datedCount } = summarizeTrips(list);
  // 依目的地分組；目的地的順序沿用全站目的地頁。
  const groups = tripDestinations(ordered);
  const months = departureMonthOptions(upcomingDepartureRows(departureRows(list)));
  const faqs = theme.kind === "trips" ? [...theme.faqs, ...tripListFaqs(theme.name, list, months.map((month) => month.label))] : theme.faqs;
  const otherThemes = allThemes().filter((item) => item.slug !== theme.slug && themeIndexable(item, content.trips));
  const destinations = tripDestinations(content.trips);
  const crumbs = [
    { name: "首頁", path: "/" },
    { name: "主題旅遊", path: "/themes" },
    { name: theme.title, path },
  ];
  const intro = themeIntro(theme, list);

  return (
    <>
      <main className="board-shell public-page">
        <a className="skip-link" href="#theme-content">跳至頁面內容</a>
        <SiteHeader brandName={content.brandName} lineUrl={content.lineUrl} />
        <JsonLd
          data={[
            breadcrumbJsonLd(crumbs, origin),
            theme.kind === "trips"
              ? {
                  "@context": "https://schema.org",
                  "@type": "CollectionPage",
                  name: theme.title,
                  description: intro,
                  url: `${origin}${path}`,
                  mainEntity: {
                    "@type": "ItemList",
                    numberOfItems: ordered.length,
                    itemListElement: ordered.map((trip, index) => ({
                      "@type": "ListItem",
                      position: index + 1,
                      name: trip.title,
                      url: `${origin}${tripPath(trip)}`,
                    })),
                  },
                }
              : {
                  "@context": "https://schema.org",
                  "@type": "Service",
                  name: theme.title,
                  serviceType: theme.name,
                  description: theme.summary,
                  url: `${origin}${path}`,
                  provider: { "@id": agencyId(origin) },
                  areaServed: { "@type": "Country", name: "台灣" },
                },
            faqJsonLd(faqs, `${origin}${path}`),
          ]}
        />
        <nav className="page-breadcrumb" aria-label="麵包屑導覽">
          <Link href="/">首頁</Link><span aria-hidden="true">/</span>
          <Link href="/themes">主題旅遊</Link><span aria-hidden="true">/</span>
          <span aria-current="page">{theme.title}</span>
        </nav>

        <section className="board-head" id="theme-content">
          <p className="eyebrow"><span />{theme.eyebrow}</p>
          <SplitText as="h1" text={theme.title} />
          <p className="board-lede">{intro}</p>
          {theme.guide.map((paragraph) => <p className="region-guide" key={paragraph.slice(0, 24)}>{paragraph}</p>)}
          {theme.kind === "trips" ? <p className="theme-season"><strong>適合的季節</strong>{theme.season}</p> : null}
          {months.length > 0 ? (
            <nav className="region-months" aria-labelledby="theme-months-title">
              <h2 id="theme-months-title">已公布團期的出發月份</h2>
              <div className="month-pills">
                {months.map((month) => (
                  <Link className="month-pill" key={month.id} href={`/dates/month/${month.id}`}>
                    {month.label}
                    <small>{month.count}</small>
                  </Link>
                ))}
              </div>
            </nav>
          ) : null}
        </section>

        {theme.kind === "service" ? (
          <>
            <section className="theme-offers" aria-labelledby="theme-offers-title">
              <h2 id="theme-offers-title">我們可以幫你安排</h2>
              <ul>
                {theme.offers.map((offer) => (
                  <li key={offer.title}>
                    <h3>{offer.title}</h3>
                    <p>{offer.text}</p>
                  </li>
                ))}
              </ul>
            </section>
            <section className="theme-steps" aria-labelledby="theme-steps-title">
              <h2 id="theme-steps-title">規劃流程</h2>
              <ol>
                {theme.steps.map((step, index) => (
                  <li key={step.title}>
                    <span>STEP {index + 1}</span>
                    <h3>{step.title}</h3>
                    <p>{step.text}</p>
                  </li>
                ))}
              </ol>
            </section>
          </>
        ) : null}

        {ordered.length > 0 ? (
          <>
            <p className="board-summary">
              共 <strong>{ordered.length}</strong> 個行程 ・ {datedCount} 個已公布團期
            </p>
            {groups.map((group) => (
              <section className="board-group" key={group.slug} aria-label={`${group.name}的${theme.name}行程`}>
                <h2 className="board-group-title">
                  {group.name}
                  <small>{group.trips.length} 個行程</small>
                  <Link className="board-group-link" href={group.path}>
                    {destinationTitle(group.name)} <span aria-hidden="true">→</span>
                  </Link>
                </h2>
                <div className="board-rows">
                  {group.trips.map((trip) => <DestinationTripRow key={trip.id} trip={trip} />)}
                </div>
              </section>
            ))}
          </>
        ) : null}

        <section className="dest-faq" aria-labelledby="theme-faq-title">
          <h2 id="theme-faq-title">{theme.name}常見問題</h2>
          <div className="trip-faq-list">
            {faqs.map((faq) => (
              <details key={faq.question}>
                <summary>{faq.question}</summary>
                <p>{faq.answer}</p>
              </details>
            ))}
          </div>
        </section>

        <section className="board-cta">
          <div>
            <h2>{theme.kind === "service" ? `想聊聊${theme.name}的安排？` : `想找${theme.name}行程，還沒看到剛好的？`}</h2>
            <p>
              {theme.kind === "service"
                ? "填寫需求表單，或直接用 LINE 告訴 Yui 人數、日期與預算，我們會整理適合的方案再與你聯繫。"
                : `告訴我們想去的時間、人數與預算，Yui 會整理適合的${theme.name}行程再與你聯繫。`}
            </p>
          </div>
          <div className="board-cta-actions">
            {theme.kind === "service" ? (
              <Link className="button" href={`/contact?theme=${theme.slug}`}>
                填寫需求 <span aria-hidden="true">→</span>
              </Link>
            ) : null}
            <a className={theme.kind === "service" ? "button button-secondary" : "button"} href={content.lineUrl} target="_blank" rel="noreferrer">
              LINE 找 Yui 聊旅行 <span aria-hidden="true">↗</span>
            </a>
            {theme.kind === "trips" ? (
              <Link className="button button-secondary" href="/find-trip">
                AI 幫我找旅行 <span aria-hidden="true">→</span>
              </Link>
            ) : null}
          </div>
        </section>

        <nav className="dest-others" aria-label="其他主題">
          <h2>其他主題旅遊</h2>
          <div className="month-pills">
            {otherThemes.map((item) => (
              <Link className="month-pill" key={item.slug} href={themePath(item)}>
                {item.title}
              </Link>
            ))}
          </div>
        </nav>

        {theme.kind === "service" && destinations.length > 0 ? (
          <nav className="dest-others" aria-label="旅遊目的地">
            <h2>從目的地開始想</h2>
            <div className="month-pills">
              {destinations.map((destination) => (
                <Link className="month-pill" key={destination.slug} href={destination.path}>
                  {destination.name}
                  <small>{destination.trips.length}</small>
                </Link>
              ))}
            </div>
          </nav>
        ) : null}

        <LineFloatingButton lineUrl={content.lineUrl} />
      </main>
      <SiteFooter content={content} />
    </>
  );
}
