import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { JsonLd } from "@/app/components/JsonLd";
import { LineFloatingButton } from "@/app/components/LineFloatingButton";
import { SiteFooter } from "@/app/components/SiteFooter";
import { SiteHeader } from "@/app/components/SiteHeader";
import { SplitText } from "@/app/components/SplitText";
import { DestinationTripRow } from "@/app/components/DestinationTripRow";
import { decodePathSegment, destinationTitle, findDestinationRegion, findTripDestination, regionIntro, tripDestinations } from "@/lib/destinations";
import { regionFaqs } from "@/lib/destination-guides";
import { regionSeoDescription, regionSeoTitle } from "@/lib/destination-seo";
import { socialMetadata } from "@/lib/page-metadata";
import { getSiteContent } from "@/lib/site-content";
import { getSiteOrigin } from "@/lib/site-url";
import { breadcrumbJsonLd, faqJsonLd } from "@/lib/structured-data";
import { departureMonthOptions, departureRows, upcomingDepartureRows } from "@/lib/trip-filters";
import { tripPath } from "@/lib/trip-values";

// 地區頁（/destinations/japan/hokkaido）：目的地底下單一地區的全部行程，接住「北海道旅行團」這類搜尋。
// 地區清單與歸併規則在 lib/destination-regions.ts；行程太少的地區頁可以開，但不收錄。
export const dynamic = "force-dynamic";

type PageProps = { params: Promise<{ slug: string; region: string }> };

async function loadRegion(slug: string, regionKey: string) {
  const content = await getSiteContent();
  const destinations = tripDestinations(content.trips);
  const destination = findTripDestination(destinations, slug);
  const region = destination ? findDestinationRegion(destination, regionKey) : undefined;
  return { content, destination, region };
}

export async function generateMetadata({ params }: PageProps) {
  const { slug, region: regionKey } = await params;
  const { content, region } = await loadRegion(slug, regionKey);
  if (!region) return { title: "找不到這個地區" };

  const title = regionSeoTitle(region);
  const description = regionSeoDescription(region, content.brandName);
  return {
    title,
    description,
    alternates: { canonical: region.path },
    ...(region.indexable ? {} : { robots: { index: false, follow: true } }),
    ...socialMetadata({ title, description, path: region.path, image: region.trips[0]?.image || undefined }),
  };
}

export default async function RegionPage({ params }: PageProps) {
  const { slug, region: regionKey } = await params;
  const [{ content, destination, region }, origin] = await Promise.all([loadRegion(slug, regionKey), getSiteOrigin()]);
  if (!destination || !region) notFound();
  // 用中文名稱進來的（/destinations/日本/北海道），轉到英文代稱，同一頁只留一個網址。
  if (decodePathSegment(slug) !== destination.slug || decodePathSegment(regionKey) !== region.slug) permanentRedirect(region.path);

  const months = departureMonthOptions(upcomingDepartureRows(departureRows(region.trips)));
  const faqs = regionFaqs(region, months.map((month) => month.label));
  const siblings = destination.regionPages.filter((item) => item.indexable && item.slug !== region.slug);
  const crumbs = [
    { name: "首頁", path: "/" },
    { name: "旅遊目的地", path: "/destinations" },
    { name: destinationTitle(destination.name), path: destination.path },
    { name: region.title, path: region.path },
  ];

  return (
    <>
      <main className="board-shell public-page">
        <a className="skip-link" href="#region-trips">跳至行程列表</a>
        <SiteHeader brandName={content.brandName} lineUrl={content.lineUrl} />
        <JsonLd
          data={[
            breadcrumbJsonLd(crumbs, origin),
            {
              "@context": "https://schema.org",
              "@type": "CollectionPage",
              name: region.title,
              description: regionIntro(region),
              url: `${origin}${region.path}`,
              isPartOf: { "@type": "CollectionPage", name: destinationTitle(destination.name), url: `${origin}${destination.path}` },
              mainEntity: {
                "@type": "ItemList",
                numberOfItems: region.trips.length,
                itemListElement: region.trips.map((trip, index) => ({
                  "@type": "ListItem",
                  position: index + 1,
                  name: trip.title,
                  url: `${origin}${tripPath(trip)}`,
                })),
              },
            },
            faqJsonLd(faqs, `${origin}${region.path}`),
          ]}
        />
        <nav className="page-breadcrumb" aria-label="麵包屑導覽">
          <Link href="/">首頁</Link><span aria-hidden="true">/</span>
          <Link href="/destinations">旅遊目的地</Link><span aria-hidden="true">/</span>
          <Link href={destination.path}>{destinationTitle(destination.name)}</Link><span aria-hidden="true">/</span>
          <span aria-current="page">{region.title}</span>
        </nav>

        <section className="board-head">
          <p className="eyebrow"><span />{destination.name} ・ REGION</p>
          <SplitText as="h1" text={region.title} />
          <p className="board-lede">{regionIntro(region)}</p>
          {region.guide ? <p className="region-guide">{region.guide}</p> : null}
          {months.length > 0 ? (
            <nav className="region-months" aria-labelledby="region-months-title">
              <h2 id="region-months-title">已公布團期的出發月份</h2>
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

        <p className="board-summary">
          共 <strong>{region.trips.length}</strong> 個行程 ・ {region.datedCount} 個已公布團期
        </p>

        <section className="board-group" id="region-trips" aria-label={`${region.name}的行程`}>
          <div className="board-rows">
            {region.trips.map((trip) => <DestinationTripRow key={trip.id} trip={trip} />)}
          </div>
        </section>

        <section className="dest-faq" aria-labelledby="region-faq-title">
          <h2 id="region-faq-title">{region.name}旅遊常見問題</h2>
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
            <h2>想去{region.name}，還沒看到剛好的行程？</h2>
            <p>告訴我們想去的時間、人數與預算，Yui 會整理適合的{region.name}行程再與你聯繫。</p>
          </div>
          <div className="board-cta-actions">
            <a className="button" href={content.lineUrl} target="_blank" rel="noreferrer">
              LINE 找 Yui 聊旅行 <span aria-hidden="true">↗</span>
            </a>
            <Link className="button button-secondary" href="/find-trip">
              AI 幫我找旅行 <span aria-hidden="true">→</span>
            </Link>
          </div>
        </section>

        <nav className="dest-others" aria-label={`${destination.name}的其他地區`}>
          <h2>{destination.name}的其他地區</h2>
          <div className="month-pills">
            <Link className="month-pill" href={destination.path}>
              全部{destination.name}行程
              <small>{destination.trips.length}</small>
            </Link>
            {siblings.map((item) => (
              <Link className="month-pill" key={item.slug} href={item.path}>
                {item.name}
                <small>{item.trips.length}</small>
              </Link>
            ))}
          </div>
        </nav>

        <LineFloatingButton lineUrl={content.lineUrl} />
      </main>
      <SiteFooter content={content} />
    </>
  );
}
