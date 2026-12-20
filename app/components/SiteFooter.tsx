import Link from "next/link";
import type { SiteContent } from "@/lib/site-content";
import { telephoneHref } from "@/lib/structured-data";
import { tripDestinations } from "@/lib/destinations";
import { complaintHotline } from "@/lib/consumer-protection";
import { allThemes, themeIndexable, themePath } from "@/lib/themes";
import { SocialLinks, tokyoNikkiUrl } from "./SocialLinks";
import { CommunityFooterLink } from "./CommunityInvite";

// 全站共用頁尾：首頁與內頁使用同一套公司資訊與字標，錨點在首頁走頁內捲動。
export function SiteFooter({
  content,
  home = false,
}: {
  content: Pick<
    SiteContent,
    "brandName" | "companyName" | "businessLicense" | "qualityLicense" | "taxId" | "representative" | "address" | "telephone" | "email" | "lineUrl" | "communityUrl" | "trips"
  >;
  home?: boolean;
}) {
  // 每一頁的頁尾都連到各個目的地頁，目的地頁再連到底下的行程。
  const destinations = tripDestinations(content.trips);
  // 主題頁也一樣：行程太少、不收錄的行程主題不放。
  const themes = allThemes().filter((theme) => themeIndexable(theme, content.trips));
  return (
    <footer className="fh-footer" role="contentinfo">
      <div className="fh-wrap fh-footer-grid">
        <div className="fh-footer-identity">
          <Link className="brand footer-brand" href={home ? "#top" : "/"}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className="brand-logo" src="/brand/logo-mark.png" alt="" />
            <span>{content.brandName}</span>
          </Link>
          <p>內容與報價以業務顧問最終確認為準</p>
          <SocialLinks lineUrl={content.lineUrl} labels className="fh-footer-social" />
          <CommunityFooterLink url={content.communityUrl} />
        </div>
        <div className="fh-footer-company">
          <strong>{content.companyName}</strong>
          <span>{content.businessLicense}</span>
          <span>{content.qualityLicense}</span>
          <span>
            統一編號 {content.taxId} │ 負責人 {content.representative}
          </span>
          <span>地址：{content.address}</span>
          <span>服務業務專員：高郁勛（Yui）</span>
          {content.telephone ? (
            <span>電話：<a href={telephoneHref(content.telephone)}>{content.telephone}</a></span>
          ) : null}
          {content.email ? (
            <span>Email：<a href={`mailto:${content.email}`}>{content.email}</a></span>
          ) : null}
          <span>消費者申訴專線：<a href={telephoneHref(complaintHotline)}>{complaintHotline}</a></span>
        </div>
        <nav className="fh-footer-links" aria-label="頁尾導覽">
          <Link href={home ? "#journeys" : "/#journeys"}>精選行程</Link>
          <Link href="/dates">出發團期</Link>
          <Link href="/find-trip">AI 幫我找旅行</Link>
          <Link href="/quiz">旅伴人格測驗</Link>
          <Link href="/news">最新消息</Link>
          <Link href="/vip">VIP集點</Link>
          <Link href="/about">關於我們</Link>
          <Link href="/contact">聯絡表單</Link>
          <Link href="/privacy">消費者權益及隱私權政策</Link>
          <Link href="/news/add-to-home-screen">加到手機主畫面</Link>
          <a href={tokyoNikkiUrl} target="_blank" rel="noopener">東京民宿包車 <span aria-hidden="true">↗</span></a>
          {/* 後台入口不放在前台：業務直接輸入 /studio 登入。 */}
        </nav>
      </div>
      {destinations.length > 0 ? (
        <nav className="fh-wrap fh-footer-destinations" aria-label="旅遊目的地">
          <Link href="/destinations"><strong>旅遊目的地</strong></Link>
          {destinations.map((destination) => (
            <Link key={destination.slug} href={destination.path}>{destination.name}</Link>
          ))}
        </nav>
      ) : null}
      <nav className="fh-wrap fh-footer-destinations fh-footer-themes" aria-label="主題旅遊">
        <Link href="/themes"><strong>主題旅遊</strong></Link>
        {themes.map((theme) => (
          <Link key={theme.slug} href={themePath(theme)}>{theme.name}</Link>
        ))}
      </nav>
      <div className="fh-wordmark" aria-hidden="true">FOUND</div>
      <div className="fh-wrap fh-colophon">
        <span>FOUND TRAVEL — 好旅行，被好好照顧。</span>
        <Link href="#top">
          回到頁首
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 19V5m-6 6 6-6 6 6" /></svg>
        </Link>
      </div>
    </footer>
  );
}
