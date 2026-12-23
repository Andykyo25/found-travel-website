import Link from "next/link";
import { suggestedTrips } from "@/lib/destinations";
import { linePrefillAttributes } from "@/lib/inquiry-events";
import { lineAccountId } from "@/lib/line-account";
import { defaultSiteContent, getSiteContent } from "@/lib/site-content";
import { bookableDepartures, formatDepartureDate, formatPrice, tripPath } from "@/lib/trip-values";
import { SiteFooter } from "./components/SiteFooter";
import { SiteHeader } from "./components/SiteHeader";
import { SplitText } from "./components/SplitText";

// 「找到了」的反面：這一頁沒找到。用品牌的取景框語彙，讓迷路也有一點溫度。
// 會走到這裡的多半是從搜尋結果點進已下架的行程，所以直接給還能報名的行程和 LINE，不讓人空手離開。
export default async function NotFound() {
  // 讀不到發布內容時不推薦行程：預設內容裡的範例行程不是真的在賣。
  const published = await getSiteContent().catch(() => null);
  const content = published ?? defaultSiteContent;
  const trips = published ? suggestedTrips(published.trips) : [];
  const linePrefill = linePrefillAttributes(
    await lineAccountId(content.lineUrl),
    "你好，我在網站上找不到想看的行程，想請你推薦\n想去的地方：\n想出發的月份：\n人數：",
  );
  return (
    <>
      <main className="fh-404" id="top">
        <SiteHeader brandName={content.brandName} lineUrl={content.lineUrl} tone="dark" />
        <div className="fh-404-stage">
          <span className="fh-marks" aria-hidden="true"><b /><b /><b /><b /></span>
          <p className="fh-eyebrow fh-eyebrow-light">PAGE NOT FOUND · 404</p>
          <div className="fh-404-no" aria-hidden="true">404</div>
          <SplitText as="h1" text="這一頁，暫時找不到。" intro start={200} />
          <p>行程可能已經結束或下架，也可能是連結改過了。想去哪裡直接告訴 Yui，幫你找相近的行程{trips.length ? "；或看看下面這些還能報名的" : ""}。</p>
          <div className="fh-404-actions">
            <a className="fh-btn fh-btn-light" href={content.lineUrl} target="_blank" rel="noreferrer" {...linePrefill}>LINE 問 Yui ↗</a>
            <Link className="fh-btn fh-btn-ghost" href="/dates">查看出發團期</Link>
            <Link className="fh-btn fh-btn-ghost" href="/">回到首頁</Link>
          </div>
        </div>
        {trips.length > 0 ? (
          <section className="fh-404-trips" aria-labelledby="suggested-title">
            <h2 id="suggested-title">現在還能報名的行程</h2>
            <ul>
              {trips.map((trip) => (
                <li key={trip.id}>
                  <Link href={tripPath(trip)}>
                    <small>{[trip.badge, trip.days].filter(Boolean).join("・")}</small>
                    <strong>{trip.title}</strong>
                    <span>{formatPrice(trip.price, true)}</span>
                    <span>最近可報名 {formatDepartureDate(bookableDepartures(trip.departures)[0].date)}</span>
                  </Link>
                </li>
              ))}
            </ul>
            <Link className="fh-404-more" href="/destinations">依目的地看全部行程 →</Link>
          </section>
        ) : null}
      </main>
      <SiteFooter content={content} />
    </>
  );
}
