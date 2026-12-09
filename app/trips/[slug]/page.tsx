import { TravelImage } from "@/app/components/TravelImage";
import { findTripByPathKey, formatPrice, taipeiTodayTime, tripPath, upcomingDepartures } from "@/lib/trip-values";
import { getSiteOrigin } from "@/lib/site-url";
import { breadcrumbJsonLd, faqJsonLd, tripJsonLd } from "@/lib/structured-data";
import { TripItinerary, TripNotes } from "@/app/components/TripDetails";
import { resolveTripItinerary } from "@/lib/trip-itinerary";
import { chinaTransitNotice, findChinaTransit } from "@/lib/china-transit";
import { getTripPdfItinerary } from "@/lib/trip-pdf-content";
import { getTripRouteGeo, routeGeoInput } from "@/lib/trip-route-geo";
import { JsonLd } from "@/app/components/JsonLd";
import Link from "next/link";
import { Fragment } from "react";
import { notFound, permanentRedirect } from "next/navigation";
import { destinationPath, destinationTitle, relatedTrips, tripDestinations, tripRegionPage } from "@/lib/destinations";
import { socialMetadata, truncateText } from "@/lib/page-metadata";
import { DepartureTable } from "@/app/components/DepartureTable";
import { TripPlanCard } from "@/app/components/TripPlanCard";
import { getSiteContent } from "@/lib/site-content";
import { LineFloatingButton } from "@/app/components/LineFloatingButton";
import { lineAccountId } from "@/lib/line-account";
import { linePrefillAttributes, tripLineMessage } from "@/lib/inquiry-events";
import { publishedTripPlans } from "@/lib/trip-plans";
import { SiteHeader } from "@/app/components/SiteHeader";
import { SiteFooter } from "@/app/components/SiteFooter";
import { SplitText } from "@/app/components/SplitText";
import { tripFacts } from "@/lib/trip-facts";
import { CommunityInline } from "@/app/components/CommunityInvite";
import { themePath, tripThemes } from "@/lib/themes";

export const dynamic = "force-dynamic";

type PageProps = { params: Promise<{ slug: string }> };

// 每個行程要有自己的標題與描述。原本全站共用「出發日期」一個標題，
// 對搜尋引擎來說十條行程等於十個無法區分的重複頁面。
export async function generateMetadata({ params }: PageProps) {
  const { slug } = await params;
  const content = await getSiteContent();
  const trip = findTripByPathKey(content.trips, slug);
  if (!trip) return { title: "找不到這條行程" };

  // 多數行程沒有填團期與團費（請旅客洽詢）：標題不能說有「出發日期與團費」。
  const dated = upcomingDepartures(trip.departures).length > 0;
  const title = dated ? `${trip.title} 出發日期與團費` : `${trip.title} 行程內容與報價洽詢`;
  // 描述用「行程速覽」那一句：價格與日期跟頁面同步。業務寫的摘要常帶著當時的價格與表情符號，
  // 放進搜尋結果會和頁面上的即時起價對不上。
  const description = truncateText(tripFacts(trip, content, taipeiTodayTime()).summary, 160);

  return {
    title,
    description,
    alternates: { canonical: tripPath(trip) },
    ...socialMetadata({ title, description, path: tripPath(trip), image: trip.image || undefined }),
  };
}

export default async function TripPage({ params }: PageProps) {
  const { slug } = await params;
  const [content, origin] = await Promise.all([getSiteContent(), getSiteOrigin()]);
  const trip = findTripByPathKey(content.trips, slug);
  if (!trip) notFound();
  // 用系統編號進來、但行程已設定英文代稱：轉到代稱網址，同一頁只留一個網址。
  if (trip.slug && slug !== trip.slug) permanentRedirect(tripPath(trip));
  // 手機按 LINE 時預先填好要問的行程，客人按送出就好，顧問也一眼知道是哪一團。
  const lineId = await lineAccountId(content.lineUrl);
  const linePrefill = linePrefillAttributes(lineId, tripLineMessage({ title: trip.title, url: `${origin}${tripPath(trip)}` }));
  const plans = publishedTripPlans(trip);
  const departures = upcomingDepartures(trip.departures);
  // 麵包屑走「首頁 / 日本旅遊行程 / 北海道旅遊行程 / 這個行程」：每個行程頁都連回自己的目的地頁，
  // 所屬地區有地區頁時再多一層。
  const category = trip.badge?.trim();
  const regionPage = category ? tripRegionPage(tripDestinations(content.trips), trip) : null;
  const crumbs = [
    { name: "首頁", path: "/" },
    category ? { name: destinationTitle(category), path: destinationPath(category) } : { name: "全部團期", path: "/dates" },
    ...(regionPage ? [{ name: regionPage.title, path: regionPage.path }] : []),
  ];
  const related = relatedTrips(content.trips, trip);
  // 行程名稱屬於的主題（極光、賞楓…），只連收錄的主題頁。
  const themes = tripThemes(trip, content.trips);
  // 後台沒手動填每日行程時，用行程 PDF 自動擷取的內容。
  const pdfItinerary = await getTripPdfItinerary(trip);
  const itinerary = resolveTripItinerary(trip, pdfItinerary);
  // 每日路線的座標與車程：自動查、查過就存起來；還沒查好時這次先不顯示車程與地圖。
  const routeGeo = await getTripRouteGeo(routeGeoInput(trip, itinerary.days));
  // 每日行程寫了經大陸轉機：團費旁就提醒轉機地、過夜與台胞證，不讓客人付訂後才發現。
  // 行程只寫「轉機點」時看航空：每日行程來自哪個版本的 PDF 就看那個版本，手動填的看全部版本。
  const transitAirlines = itinerary.source === "pdf" && pdfItinerary ? [pdfItinerary.airline] : plans.map((plan) => plan.airline);
  const transitFound = findChinaTransit(itinerary.days, transitAirlines);
  const transit = transitFound ? chinaTransitNotice(transitFound) : null;
  // 行程有好幾個版本時，提醒只代表擷取 PDF 的那一版。
  const transitVersion = itinerary.source === "pdf" && itinerary.planLabel && plans.length > 1 ? `（「${itinerary.planLabel}」版本）` : "";
  // 一句就能引用的事實與問答（給旅客，也給 AI 搜尋）；業務自己寫的問答排在自動問答後面。
  const today = taipeiTodayTime();
  const facts = tripFacts(trip, content, today);
  const faqs = [...facts.faqs, ...(trip.faqs ?? [])];

  return (
    <>
    <main className="dates-shell public-page">
      <a className="skip-link" href="#trip-content">跳至行程內容</a>
      <SiteHeader brandName={content.brandName} lineUrl={content.lineUrl} />
      <JsonLd
        data={[
          tripJsonLd({ ...trip, itinerary: itinerary.days }, content, origin, today),
          faqJsonLd(faqs, `${origin}${tripPath(trip)}`),
          breadcrumbJsonLd([...crumbs, { name: trip.title, path: tripPath(trip) }], origin),
        ]}
      />
      <nav className="page-breadcrumb" aria-label="麵包屑導覽">{crumbs.map((crumb) => <Fragment key={crumb.path}><Link href={crumb.path}>{crumb.name}</Link><span aria-hidden="true">/</span></Fragment>)}<span aria-current="page">{trip.title}</span></nav>

      <section className="dates-card" id="trip-content">
        <div className="trip-overview">
          <div className="trip-overview-media">
            <TravelImage
              src={trip.image}
              alt={`${trip.title}行程風景`}
              priority
              sizes="(max-width: 900px) 100vw, 52vw"
            />
            <span className="fh-marks" aria-hidden="true"><b /><b /><b /><b /></span>
          </div>
          <div className="trip-overview-copy">
            <p className="eyebrow">
              <span />
              {departures.length > 0 ? "DEPARTURE DATES" : "ITINERARY"}
            </p>
            <SplitText as="h1" text={trip.title} />
            <p className="dates-meta">
              <span>{trip.region}</span>
              <span>{trip.days}</span>
            </p>
            <h2>旅程亮點</h2>
            <p>{trip.summary}</p>
            <div className="trip-overview-price">
              <small>參考價格</small>
              <strong>{formatPrice(trip.price, true)}</strong>
            </div>
            {transit ? (
              <p className="trip-overview-transit">
                <b>轉機須知</b>
                {transitVersion}
                {transit.route}
                <br />
                {transit.document}
              </p>
            ) : null}
            <p className="trip-overview-note">各團期航空、住宿與費用細節請參閱下方方案及完整行程。</p>
            <div className="trip-overview-actions">
              <Link
                className="button"
                href={`/contact?trip=${encodeURIComponent(trip.id)}`}
              >
                {/* 有公布團期的問名額；還沒公布的（價格洽詢）問什麼時候出發，不暗示已經有團位。 */}
                {departures.length > 0 ? "幫我確認這團的名額" : "問問這團什麼時候出發"}
              </Link>
              {itinerary.days.length ? (
                <a className="fh-link" href="#itinerary">
                  看每日行程 <span aria-hidden="true">↓</span>
                </a>
              ) : null}
              <a className="fh-link" href="#plans">
                查看航空與方案 <span aria-hidden="true">↓</span>
              </a>
            </div>
          </div>
        </div>

        <section className="trip-facts" aria-labelledby="trip-facts-title">
          <h2 id="trip-facts-title">行程速覽</h2>
          <p>{facts.summary}</p>
          <dl>
            {facts.items.map((item) => (
              <div key={item.label}>
                <dt>{item.label}</dt>
                <dd>{item.value}</dd>
              </div>
            ))}
          </dl>
        </section>

        <TripItinerary itinerary={itinerary} routeGeo={routeGeo} mapSource={`${tripPath(trip)}/route-map`} />

        {plans.length > 0 ? (
          <section className="trip-plans-section" id="plans">
            <div className="trip-plans-intro">
              <p className="eyebrow">
                <span />
                TRAVEL OPTIONS
              </p>
              <h2>
                {plans.length > 1 ? "選擇航空與行程版本" : "航空與完整行程"}
              </h2>
              <p>
                {plans.length > 1
                  ? "先比較航空、航班時段與住宿，再選出發日期，查看對應版本的 PDF 或直接問 Yui。"
                  : "查看航空安排、適用團期與完整行程資料。"}
              </p>
            </div>
            <div className="trip-plan-grid">
              {plans.map((plan) => (
                <TripPlanCard
                  key={plan.id}
                  plan={plan}
                  departures={departures}
                  tripId={trip.id}
                  fallbackPrice={trip.price}
                  days={trip.days}
                />
              ))}
            </div>
          </section>
        ) : null}

        <section className="trip-departures-section">
          <div className="trip-departures-heading">
            <h2>{departures.length > 0 ? "出發日期與團費" : "團期與報價洽詢"}</h2>
            <p>
              {departures.length === 0
                ? "這個行程的出發日期與團費，Yui 會依你想出發的時間回覆。"
                : plans.length > 0
                  ? "可點選方案標籤回到對應的完整行程資料。"
                  : "實際團位與價格請找 Yui 確認。"}
            </p>
          </div>
          {departures.length > 0 ? (
            <DepartureTable
              departures={departures}
              plans={plans}
              tripId={trip.id}
            />
          ) : (
            <div className="dates-empty">
              告訴我們想出發的月份與人數，Yui 會回覆可成行的團期與團費。{" "}
              <Link href={`/contact?trip=${encodeURIComponent(trip.id)}`}>請 Yui 幫我規劃</Link>
              ，或直接 LINE 找 Yui 聊旅行。
            </div>
          )}

          <p className="dates-footnote">
            日期與價格為即時參考，團費依出發日期與航空公司不同，實際以 Yui 回覆為準。
          </p>
          <CommunityInline
            url={content.communityUrl}
            text={departures.length === 0 ? "這個行程開團時，會先在社群公布。" : "新增團期與剩餘名額，社群會即時更新。"}
          />
        </section>

        <TripNotes trip={{ notes: trip.notes, faqs }} />
      </section>

      {related.length > 0 ? (
        <section className="trip-related" aria-labelledby="related-title">
          <h2 id="related-title">{trip.region ? `${trip.region}與鄰近地區的其他行程` : "其他行程"}</h2>
          <ul>
            {related.map((item) => (
              <li key={item.id}>
                <Link href={tripPath(item)}>{item.title}</Link>
                <span>{[item.region, item.days, formatPrice(item.price, true)].filter(Boolean).join("・")}</span>
              </li>
            ))}
          </ul>
          {regionPage ? (
            <Link className="fh-link" href={regionPage.path}>
              看全部{regionPage.title} <span aria-hidden="true">→</span>
            </Link>
          ) : null}
          {themes.map((theme) => (
            <Link className="fh-link" key={theme.slug} href={themePath(theme)}>
              看全部{theme.title} <span aria-hidden="true">→</span>
            </Link>
          ))}
          {category ? (
            <Link className="fh-link" href={destinationPath(category)}>
              看全部{destinationTitle(category)} <span aria-hidden="true">→</span>
            </Link>
          ) : null}
        </section>
      ) : null}

      <section className="dates-actions">
        <a
          className="button"
          href={content.lineUrl}
          target="_blank"
          rel="noreferrer"
          {...linePrefill}
        >
          LINE 找 Yui 聊旅行 <span aria-hidden="true">↗</span>
        </a>
      </section>

      <LineFloatingButton lineUrl={content.lineUrl} prefill={linePrefill} />
    </main>
    <SiteFooter content={content} />
    </>
  );
}
