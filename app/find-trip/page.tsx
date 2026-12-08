import { getSiteContentIfAvailable, defaultSiteContent } from "@/lib/site-content";
import { taipeiTodayTime } from "@/lib/trip-values";
import { finderTrips } from "@/lib/travel-finder";
import { socialMetadata } from "@/lib/page-metadata";
import { TravelFinder } from "@/app/components/TravelFinder";
import { SiteHeader } from "@/app/components/SiteHeader";
import { SiteFooter } from "@/app/components/SiteFooter";
import { SplitText } from "@/app/components/SplitText";

export const dynamic = "force-dynamic";
const title = "AI 幫我找旅行：依同行對象與旅行風格推薦行程";
const description = "還沒決定去哪裡？回答想去哪裡、和誰去、想要什麼樣的旅行、出發月份與預算，AI 會從日本、韓國、歐洲、東南亞等行程中先挑 3 個並說明理由，可以互相比較，再交給 Yui 確認細節，不用先留電話。";
export const metadata = { title, description, alternates: { canonical: "/find-trip" }, ...socialMetadata({ title, description, path: "/find-trip" }) };

export default async function FindTripPage() {
  // 和其他前台頁面共用記憶體裡的發布內容，不必每次進來都等 Bucket；讀不到時明講並停用配對。
  const published = await getSiteContentIfAvailable();
  const available = published !== null;
  const content = published ?? { ...defaultSiteContent, trips: [] };
  const today = taipeiTodayTime();
  return <>
  <main className="finder-shell public-page">
    <a className="skip-link" href="#finder-content">跳至旅行需求整理</a>
    <SiteHeader brandName={content.brandName} lineUrl={content.lineUrl} active="/find-trip" />
    <div className="finder-intro" id="finder-content"><p className="eyebrow">FIND YOUR JOURNEY</p><SplitText as="h1" text="先說說，你想怎麼旅行？" /><p>不用先留電話。回答幾個小問題，AI 從網站的行程裡先幫你挑 3 個，再一起確認細節。</p></div>
    {!available && <p role="status" className="finder-empty">行程資料暫時無法載入，請稍後重試。您仍可先整理需求交給 Yui；目前不提供商品配對。</p>}
    <TravelFinder trips={finderTrips(content.trips, today)} lineUrl={content.lineUrl} today={today} />
  </main>
  <SiteFooter content={content} />
  </>;
}
