import Link from "next/link";
import { JsonLd } from "@/app/components/JsonLd";
import { LineFloatingButton } from "@/app/components/LineFloatingButton";
import { SiteFooter } from "@/app/components/SiteFooter";
import { SiteHeader } from "@/app/components/SiteHeader";
import { SplitText } from "@/app/components/SplitText";
import { summarizeTrips } from "@/lib/destinations";
import { socialMetadata } from "@/lib/page-metadata";
import { getSiteContent } from "@/lib/site-content";
import { getSiteOrigin } from "@/lib/site-url";
import { breadcrumbJsonLd } from "@/lib/structured-data";
import { allThemes, themeIndexable, themePath, themeTrips } from "@/lib/themes";

// 主題旅遊總覽：季節與體驗（極光、賞楓…）的行程主題，加上企業旅遊、高爾夫、私人訂製等客製服務。
export const dynamic = "force-dynamic";

const title = "主題旅遊：極光、賞楓、溫泉、企業旅遊";
const description = "依旅行主題找行程：極光、賞楓、溫泉、賞櫻、滑雪，以及企業員工旅遊、高爾夫旅遊與私人訂製包團，由旅遊顧問 Yui 協助規劃。";

export const metadata = {
  title,
  description,
  alternates: { canonical: "/themes" },
  ...socialMetadata({ title, description, path: "/themes" }),
};

export default async function ThemesPage() {
  const [content, origin] = await Promise.all([getSiteContent(), getSiteOrigin()]);
  // 行程太少的行程主題不列，和不收錄的規則一致。
  const themes = allThemes().filter((theme) => themeIndexable(theme, content.trips));
  const tripThemes = themes.filter((theme) => theme.kind === "trips");
  const serviceThemes = themes.filter((theme) => theme.kind === "service");

  return (
    <>
      <main className="board-shell public-page">
        <a className="skip-link" href="#themes-content">跳至主題列表</a>
        <SiteHeader brandName={content.brandName} lineUrl={content.lineUrl} />
        <JsonLd data={breadcrumbJsonLd([{ name: "首頁", path: "/" }, { name: "主題旅遊", path: "/themes" }], origin)} />
        <nav className="page-breadcrumb" aria-label="麵包屑導覽">
          <Link href="/">首頁</Link><span aria-hidden="true">/</span>
          <span aria-current="page">主題旅遊</span>
        </nav>

        <section className="board-head" id="themes-content">
          <p className="eyebrow"><span />THEMES</p>
          <SplitText as="h1" text="想怎麼玩，從主題開始找。" />
          <p className="board-lede">
            追極光、看楓葉、泡溫泉，或是公司員工旅遊、打高爾夫、和家人朋友自組小團。
            選一個主題，看看有哪些行程，或請 Yui 依你的需求規劃。
          </p>
        </section>

        {tripThemes.length > 0 ? (
          <section className="board-group" aria-labelledby="themes-trips-title">
            <h2 className="board-group-title" id="themes-trips-title">季節與體驗</h2>
            <div className="board-rows">
              {tripThemes.map((theme) => {
                const trips = themeTrips(theme, content.trips);
                const { lowestPrice } = summarizeTrips(trips);
                return (
                  <article className="board-row" key={theme.slug}>
                    <div className="board-date">{trips.length} 個行程</div>
                    <div className="board-trip">
                      <h3><Link href={themePath(theme)}>{theme.title}</Link></h3>
                      <p>{theme.summary}</p>
                    </div>
                    <div className="board-price">
                      {lowestPrice ? <strong>NT${lowestPrice.toLocaleString("en-US")} 起</strong> : <span className="board-price-ask">價格洽詢</span>}
                    </div>
                    <div className="board-actions">
                      <Link className="board-link primary" href={themePath(theme)} aria-label={`查看全部${theme.title}`}>
                        看全部行程
                      </Link>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        ) : null}

        <section className="board-group" aria-labelledby="themes-service-title">
          <h2 className="board-group-title" id="themes-service-title">客製規劃</h2>
          <div className="board-rows">
            {serviceThemes.map((theme) => (
              <article className="board-row" key={theme.slug}>
                <div className="board-date">客製服務</div>
                <div className="board-trip">
                  <h3><Link href={themePath(theme)}>{theme.title}</Link></h3>
                  <p>{theme.summary}</p>
                </div>
                <div className="board-price">
                  <span className="board-price-ask">依需求報價</span>
                </div>
                <div className="board-actions">
                  <Link className="board-link primary" href={themePath(theme)} aria-label={`了解${theme.title}`}>
                    了解服務
                  </Link>
                </div>
              </article>
            ))}
          </div>
        </section>

        <LineFloatingButton lineUrl={content.lineUrl} />
      </main>
      <SiteFooter content={content} />
    </>
  );
}
