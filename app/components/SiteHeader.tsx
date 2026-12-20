import Link from "next/link";
import { MobileNav, type NavLink } from "./MobileNav";
import { SocialLinks, tokyoNikkiUrl } from "./SocialLinks";

const navigation: NavLink[] = [
  { href: "/#journeys", label: "精選行程" },
  { href: "/dates", label: "出發團期" },
  { href: "/find-trip", label: "AI 幫我找旅行" },
  { href: "/quiz", label: "旅伴測驗" },
  { href: "/news", label: "最新消息" },
  { href: "/vip", label: "VIP集點" },
  { href: "/about", label: "關於我們" },
  { href: tokyoNikkiUrl, label: "東京民宿包車", external: true },
];

export function SiteHeader({ brandName, lineUrl, active = "", home = false, tone = "light" }: {
  brandName: string;
  lineUrl: string;
  active?: string;
  home?: boolean;
  /** dark：疊在深色版面上的透明標頭（例如 404）。 */
  tone?: "light" | "dark";
}) {
  return <>
    {process.env.NODE_ENV === "development" && process.env.FOUND_DESIGN_PREVIEW === "1" && <div className="design-preview-note">本機設計預覽 <span>行程採用正式站公開內容快照 · 未發布</span></div>}
    <header className={`site-header${home ? " is-home" : ""}${tone === "dark" ? " is-dark" : ""}`} role="banner" data-scrolled="false" data-hidden="false">
    <Link className="brand site-brand" href="/" aria-label={`${brandName}首頁`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="brand-logo" src="/brand/logo-mark.png" alt="" width="58" height="46" />
      <span>{brandName}<small>FOUND TRAVEL</small></span>
    </Link>
    <nav className="site-navigation" aria-label="主要導覽">
      {navigation.map(link => link.external
        ? <a key={link.href} href={link.href} target="_blank" rel="noopener">{link.label} <span aria-hidden="true">↗</span></a>
        : <Link key={link.href} href={home && link.href === "/#journeys" ? "#journeys" : link.href}
        aria-current={active === link.href ? "page" : undefined}>{link.label}</Link>)}
    </nav>
    <div className="site-header-actions">
      <SocialLinks lineUrl={lineUrl} />
      <Link className="site-header-contact" href="/contact" aria-current={active === "/contact" ? "page" : undefined}>聊聊你的旅行 <span aria-hidden="true">↗</span></Link>
      <MobileNav links={navigation} lineUrl={lineUrl} brandName={brandName} />
    </div>
  </header></>;
}
