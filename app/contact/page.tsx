import type { Metadata } from "next";
import {
  departureAvailability,
  formatDepartureDate,
  formatPrice,
  tripPath,
  upcomingDepartures,
} from "@/lib/trip-values";
import { publishedTripPlans, tripPlanLabel } from "@/lib/trip-plans";
import { ContactForm } from "@/app/components/ContactForm";
import { getSiteContent } from "@/lib/site-content";
import { socialMetadata } from "@/lib/page-metadata";
import { telephoneHref } from "@/lib/structured-data";
import { LineFloatingButton } from "@/app/components/LineFloatingButton";
import { lineAccountId } from "@/lib/line-account";
import { linePrefillAttributes, tripLineMessage } from "@/lib/inquiry-events";
import { getSiteOrigin } from "@/lib/site-url";
import { SiteHeader } from "@/app/components/SiteHeader";
import { SiteFooter } from "@/app/components/SiteFooter";
import { SplitText } from "@/app/components/SplitText";
import { findTheme, themePath } from "@/lib/themes";
import { findPersona, personaName, personaPath } from "@/lib/travel-quiz";

export const dynamic = "force-dynamic";

const description = "留下聯絡方式與想去的地方，找到了旅行社的旅遊顧問 Yui 會在您方便的時段主動與您聯繫。";

const baseMetadata = {
  title: "聯絡表單",
  description,
  alternates: { canonical: "/contact" },
  ...socialMetadata({ title: "聯絡表單", description, path: "/contact" }),
};

// 從行程頁帶著行程、團期參數過來的表單網址（/contact?trip=…）只是預填內容，
// 不該出現在搜尋結果裡；加上 noindex，Google 仍會跟著連結走，只收錄 /contact 本身。
export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}): Promise<Metadata> {
  const params = await searchParams;
  if (Object.keys(params).length === 0) return baseMetadata;
  return { ...baseMetadata, robots: { index: false, follow: true } };
}

export default async function ContactPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [content, params] = await Promise.all([getSiteContent(), searchParams]);
  const trip = content.trips.find((t) => t.id === params.trip);
  const departure =
    trip &&
    upcomingDepartures(trip.departures).find((d) => d.id === params.departure);
  const plan =
    trip &&
    publishedTripPlans(trip).find(
      (p) =>
        p.id === params.plan &&
        (!departure ||
          p.departureMode === "all" ||
          p.departureIds.includes(departure.id)),
    );
  // 額滿的團期點「排候補或問相近日期」過來（&waitlist=1）：訊息改成排候補。
  // 選到的日期本身已額滿也算：從航空版本卡片或其他入口進來，都一樣是排候補。
  const waitlist = Boolean(departure) && (params.waitlist === "1" || departureAvailability(departure?.note) === "full");
  // 從服務主題頁（企業旅遊、高爾夫、私人訂製）點「填寫需求」過來的（/contact?theme=golf）：預填該主題要問的欄位。
  const requestedTheme = findTheme(typeof params.theme === "string" ? params.theme : undefined);
  const theme = !trip && requestedTheme?.kind === "service" ? requestedTheme : undefined;
  // 從旅伴測驗結果頁點「請 Yui 推薦」過來的（/contact?quiz=capybara）：預填測出來的人格與靈魂目的地。
  const quizPersona = !trip && !theme ? findPersona(typeof params.quiz === "string" ? params.quiz : undefined) : undefined;
  const origin = await getSiteOrigin();
  // 從行程頁點「諮詢這趟旅行」或「詢問此團期」過來的：這頁所有 LINE 按鈕一樣預填行程（和已選的團期、方案）。
  const linePrefill = trip
    ? linePrefillAttributes(
        await lineAccountId(content.lineUrl),
        tripLineMessage({
          title: trip.title,
          url: `${origin}${tripPath(trip)}`,
          departure: departure ? formatDepartureDate(departure.date) : undefined,
          plan: plan ? tripPlanLabel(plan) : undefined,
          waitlist,
        }),
      )
    : theme
      ? linePrefillAttributes(await lineAccountId(content.lineUrl), tripLineMessage({ title: theme.title, url: `${origin}${themePath(theme)}` }))
      : quizPersona
        ? linePrefillAttributes(await lineAccountId(content.lineUrl), tripLineMessage({ title: `${personaName(quizPersona)}的推薦行程`, url: `${origin}${personaPath(quizPersona)}` }))
        : {};
  const initialMessage = trip
    ? [
        waitlist ? `想排候補：${trip.title}` : `想諮詢：${trip.title}`,
        departure ? `出發日期：${formatDepartureDate(departure.date)}` : "",
        departure?.note ? `團期備註：${departure.note}` : "",
        departure?.price ? `參考價格：${formatPrice(departure.price)}` : "",
        plan ? `方案：${tripPlanLabel(plan)}` : "",
        "同行人數：",
        waitlist ? "候補不到的話，也可以推薦相近日期" : "",
        "其他需求：",
      ]
        .filter(Boolean)
        .join("\n")
    : quizPersona
      ? [`想諮詢：我測出來是「${personaName(quizPersona)}」，想找適合我的行程`, `有興趣的地方：${quizPersona.soul.name}（或其他推薦）`, "想出發的月份：", "同行人數：", "其他需求："].join("\n")
      : (theme?.inquiry ?? "");

  return (
    <>
    <main className="contact-shell public-page">
      <a className="skip-link" href="#contact-content">跳至聯絡表單</a>
      <SiteHeader brandName={content.brandName} lineUrl={content.lineUrl} active="/contact" />

      <section className="contact-card" id="contact-content">
        <p className="eyebrow">
          <span />
          CONTACT US
        </p>
        <SplitText as="h1" text="留下聯絡方式，讓 Yui 來找你。" />
        <p className="contact-card-lede">
          填寫下方表單後，Yui 會在您希望的時段與您聯繫。
          想先聊聊，也可以直接用 LINE 找 Yui。
        </p>

        <ContactForm
          key={initialMessage}
          lineUrl={content.lineUrl}
          initialMessage={initialMessage}
          source={trip ? tripPath(trip) : theme ? themePath(theme) : quizPersona ? personaPath(quizPersona) : undefined}
        />
      </section>

      <section className="contact-aside">
        <div>
          <strong>{content.companyName}</strong>
          <span>{content.businessLicense}</span>
          <span>{content.qualityLicense}</span>
          <span>地址：{content.address}</span>
          {content.telephone ? (
            <span>電話：<a href={telephoneHref(content.telephone)}>{content.telephone}</a></span>
          ) : null}
          {content.email ? (
            <span>Email：<a href={`mailto:${content.email}`}>{content.email}</a></span>
          ) : null}
        </div>
        <a
          className="button button-secondary"
          href={content.lineUrl}
          target="_blank"
          rel="noreferrer"
          {...linePrefill}
        >
          改用 LINE 諮詢 <span aria-hidden="true">↗</span>
        </a>
      </section>

      <LineFloatingButton lineUrl={content.lineUrl} prefill={linePrefill} />
    </main>
    <SiteFooter content={content} />
    </>
  );
}
