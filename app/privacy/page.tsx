import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { getSiteContent } from "@/lib/site-content";
import { getSiteOrigin } from "@/lib/site-url";
import { socialMetadata } from "@/lib/page-metadata";
import { breadcrumbJsonLd, telephoneHref } from "@/lib/structured-data";
import { complaintHotline, complaintHours, privacyPolicyPath, privacyPolicyUpdatedAt } from "@/lib/consumer-protection";
import { gaMeasurementId } from "@/lib/analytics";
import { JsonLd } from "@/app/components/JsonLd";
import { SiteHeader } from "@/app/components/SiteHeader";
import { SiteFooter } from "@/app/components/SiteFooter";
import { LineFloatingButton } from "@/app/components/LineFloatingButton";
import styles from "./page.module.css";

export const dynamic = "force-dynamic";

const pageTitle = "消費者權益保護與隱私權政策";
const description = `找到了旅行社的消費者申訴管道與客訴處理流程，以及個人資料的蒐集、處理、利用與保護方式。消費者申訴專線 ${complaintHotline}。`;

export const metadata: Metadata = {
  title: pageTitle,
  description,
  alternates: { canonical: privacyPolicyPath },
  ...socialMetadata({ title: pageTitle, description, path: privacyPolicyPath }),
};

const [updatedYear, updatedMonth, updatedDay] = privacyPolicyUpdatedAt.split("-").map(Number);
const updatedLabel = `${updatedYear} 年 ${updatedMonth} 月 ${updatedDay} 日`;

const consumerRights = [
  {
    english: "CLEAR ITINERARIES",
    title: "依法標示行程內容",
    text: "網站上的行程依交通部觀光署規定，標示旅遊天數、行程安排、交通與住宿、費用包含及不包含項目等資訊。實際內容與報價，以業務專員最終確認並經雙方簽訂的旅遊契約為準。",
  },
  {
    english: "WRITTEN CONTRACT",
    title: "出發前簽訂旅遊契約",
    text: "報名後、出發前，我們會與您簽訂交通部觀光署公告之國外（國內）旅遊定型化契約，載明雙方權利義務、費用、行程變更與解約規定。簽約前您享有審閱期間，條款有任何疑問都可以先問清楚再簽。",
  },
  {
    english: "INSURED & GUARANTEED",
    title: "依法投保，品保會員",
    text: "本公司為綜合旅行社及旅行業品質保障協會會員，並依《旅行業管理規則》投保旅行業責任保險與履約保證保險，保障旅客權益。",
  },
  {
    english: "AFTER YOUR TRIP",
    title: "行後意見回饋",
    text: "旅程結束後，歡迎透過電話、LINE 或 Google 評論告訴我們您的感受。每一則回饋都會交由負責的業務與主管檢視，作為改善服務的依據。",
  },
];

const complaintSteps = [
  {
    title: "提出申訴",
    text: `撥打消費者申訴專線 ${complaintHotline}，或直接聯繫服務您的業務專員。請告訴我們您的姓名、聯絡電話、行程名稱與出發日期，以及想反映的事情與期望的處理方式。`,
  },
  {
    title: "專人受理登錄",
    text: "專人受理後登錄案件，與您確認事情經過與訴求，並告知後續由誰負責處理。",
  },
  {
    title: "查證與協調",
    text: "依本公司內部客訴處理程序，由業務部門直接負責：向領隊、導遊、航空公司、飯店或當地合作業者查證，並依旅遊契約與相關法令研擬處理方式。",
  },
  {
    title: "回覆處理結果",
    text: "將查證結果與處理方案回覆給您並確認是否接受；需要補充資料或後續協調時，會持續與您聯繫直到結案。",
  },
];

type PolicySection = { id: string; title: string; body: ReactNode };

// analytics：網站有沒有裝 GA4（NEXT_PUBLIC_GA_MEASUREMENT_ID），說明文字跟著實際狀況切換。
function policySections(companyName: string, analytics: boolean): PolicySection[] {
  return [
    {
      id: "scope",
      title: "適用範圍",
      body: <>
        <p>本政策適用於您造訪本網站、透過網站聯絡表單或本網站提供的 LINE 官方帳號與我們聯繫，以及向本公司報名旅遊行程時，本公司對您個人資料的蒐集、處理與利用。</p>
        <p>本網站連結的其他網站或服務（例如 LINE、Google 地圖、合作業者網站），由各該網站依其隱私權政策處理，不適用本政策。</p>
      </>,
    },
    {
      id: "purpose",
      title: "蒐集者與蒐集目的",
      body: <>
        <p>蒐集者：{companyName}（以下稱「本公司」）。</p>
        <p>蒐集目的：提供旅遊諮詢與行程規劃；辦理旅遊報名、機位與住宿預訂、旅遊保險、簽證及其他旅遊相關服務；履行旅遊契約與處理消費爭議；客戶管理與服務；經您同意後提供行程與優惠資訊；網站維運、資訊安全與服務改善之統計分析；以及依法令所為之必要處理。</p>
      </>,
    },
    {
      id: "collect",
      title: "蒐集的個人資料類別",
      body: <>
        <dl className={styles.dataList}>
          <div><dt>瀏覽網站</dt><dd>不需要提供任何個人資料。</dd></div>
          <div><dt>填寫聯絡表單</dt><dd>聯絡人姓名或稱呼、行動電話、希望聯繫時段，以及諮詢內容（包含您主動填寫的行程、人數或其他需求）。</dd></div>
          <div><dt>使用「AI 幫我找旅行」</dt><dd>您選擇的目的地、同行對象、想要的旅行、出發月份、出發機場與預算，以及您在「還有什麼小心願」填寫的文字。這些條件與文字會傳送給本公司委託的 AI 服務（Anthropic 公司的 Claude），用來從本網站的行程中挑選推薦並寫出推薦理由，不會傳送您的姓名、電話、旅行方式或人數；請勿在該欄位填寫姓名、電話、證件號碼等個人資料。這些內容只有在您送出聯絡表單時，才會連同表單交給業務專員。</dd></div>
          <div><dt>透過 LINE 諮詢</dt><dd>您的 LINE 顯示名稱，以及您傳送給我們的訊息內容。</dd></div>
          <div><dt>報名參團</dt><dd>由業務專員另行辦理時蒐集：中英文姓名、身分證統一編號、出生年月日、性別、護照資料、聯絡電話、地址、Email、緊急聯絡人，以及飲食、健康或行動協助等特殊需求；辦理簽證時另依各國規定所需的資料；付款時的匯款或交易紀錄。</dd></div>
          <div><dt>網站自動紀錄</dt><dd>主機服務的連線紀錄（IP 位址、瀏覽器類型、造訪時間與頁面），以及「點擊諮詢按鈕」等操作的匿名次數統計（只記錄頁面與時間，不含可識別您身分的資料）。{analytics ? "另以 Google Analytics 統計網站瀏覽情形，說明見下方「Cookie 與瀏覽器儲存」。" : null}</dd></div>
        </dl>
        <p>您可以自由選擇是否提供個人資料。聯絡表單上標示「*」的欄位，是我們回覆您所必需；若不提供，我們可能無法與您聯繫。報名時若不提供訂位、保險或簽證所需的資料，將無法為您完成該項服務。</p>
      </>,
    },
    {
      id: "use",
      title: "利用期間、地區、對象及方式",
      body: <dl className={styles.dataList}>
        <div><dt>期間</dt><dd>自蒐集時起至蒐集目的消失為止；依法令（例如稅務、會計規定）或契約需要保存者，保存至該期限屆滿。只諮詢而未報名的聯絡資料，不會用於本次諮詢以外的目的，您也可以隨時要求刪除。</dd></div>
        <div><dt>地區</dt><dd>中華民國境內、您所參加行程的目的地及轉機國家或地區，以及本公司委託之雲端服務與 AI 服務主機所在地。</dd></div>
        <div><dt>對象</dt><dd>本公司（含總公司及分公司）；為完成旅遊服務所必要的合作業者，例如航空公司、飯店、當地接待旅行社、遊覽車與餐廳、保險公司、簽證代辦機構；本公司委託的雲端主機、通訊服務（如 LINE）、{analytics ? "網站分析服務（如 Google）、" : null}AI 服務（如 Anthropic）供應商；以及依法有權調閱的政府機關。</dd></div>
        <div><dt>方式</dt><dd>以自動化或非自動化方式，在前述目的的必要範圍內處理及利用。本公司不會出售、出租或交換您的個人資料。</dd></div>
      </dl>,
    },
    {
      id: "marketing",
      title: "行銷訊息與拒絕方式",
      body: <>
        <p>經您同意後，我們可能透過 LINE、電話或簡訊，提供您可能感興趣的行程、團期與優惠資訊。</p>
        <p>您可以隨時告訴服務您的業務專員、在 LINE 封鎖官方帳號，或撥打 <a href={telephoneHref(complaintHotline)}>{complaintHotline}</a>，要求停止寄送行銷訊息，本公司將立即停止。</p>
      </>,
    },
    {
      id: "cookie",
      title: "Cookie 與瀏覽器儲存",
      body: <>
        <p>本網站使用瀏覽器的本機儲存空間（localStorage、sessionStorage），只用來記住網站偏好，例如開場動畫是否已播放、優惠視窗是否已關閉，以及「加到手機主畫面」提示的狀態。這些資料存在您的裝置上，不會用來辨識您的身分。</p>
        {analytics ? <>
          <p>本網站使用 Google Analytics（Google 公司提供的網站分析服務），統計瀏覽人數、造訪的頁面、從哪裡連到本網站、使用的裝置類型，以及「點擊 LINE 諮詢」「送出聯絡表單」的次數，用來了解哪些行程與內容對旅客有幫助。Google Analytics 會在您的瀏覽器設定 Cookie（例如 _ga），並把上述瀏覽資料傳送至 Google 處理；聯絡表單填寫的姓名、電話與諮詢內容不會傳給 Google。本網站已關閉 Google 信號與廣告個人化功能，這些資料不會用於廣告投放。</p>
          <p>若不希望被統計，您可以安裝 Google 提供的<a href="https://tools.google.com/dlpage/gaoptout?hl=zh-TW" target="_blank" rel="noopener noreferrer">Google Analytics 停用瀏覽器外掛程式</a>，或在瀏覽器封鎖 Cookie，網站功能不受影響。</p>
          <p>本網站未使用第三方廣告追蹤 Cookie。部分頁面會載入外部圖片，或連結至 LINE、Google 地圖等服務，這些服務可能依其政策設定 Cookie。您可以在瀏覽器設定中清除或封鎖上述資料，網站主要功能仍可正常使用。</p>
        </> : <p>本網站目前未使用第三方廣告追蹤或分析 Cookie。部分頁面會載入外部圖片，或連結至 LINE、Google 地圖等服務，這些服務可能依其政策設定 Cookie。您可以在瀏覽器設定中清除或封鎖上述資料，網站主要功能仍可正常使用。</p>}
      </>,
    },
    {
      id: "security",
      title: "資料安全與外洩通知",
      body: <>
        <p>本網站全程以 HTTPS 加密傳輸；聯絡表單資料存放於受存取控管的雲端空間，僅承辦人員經身分驗證後才能查閱。</p>
        <p>本網站不會要求您在網站上輸入信用卡號碼或網路銀行帳號密碼。若有人以本公司名義要求您提供上述資料或操作 ATM，請先撥打申訴專線查證。</p>
        <p>若發生個人資料被竊取、洩漏、竄改或其他侵害事故，本公司將立即採取應變措施，並於查明後以電話、簡訊、LINE 或其他適當方式通知您。</p>
      </>,
    },
    {
      id: "rights",
      title: "您的權利與行使方式",
      body: <>
        <p>依《個人資料保護法》第 3 條，您可以就您的個人資料行使下列權利：</p>
        <ul className={styles.rightsList}>
          <li>查詢或請求閱覽</li>
          <li>請求製給複製本</li>
          <li>請求補充或更正</li>
          <li>請求停止蒐集、處理或利用</li>
          <li>請求刪除</li>
        </ul>
        <p>請撥打 <a href={telephoneHref(complaintHotline)}>{complaintHotline}</a>（{complaintHours}），或聯繫服務您的業務專員。為保護您的資料，我們會先確認您的身分；依同法第 14 條，查詢、閱覽或製給複製本可能酌收必要成本費用。</p>
        <p>若您請求停止利用或刪除的資料，仍為履行契約或依法令所必需（例如已成立旅遊契約的紀錄），本公司得在必要範圍內依法保留，並向您說明原因。</p>
      </>,
    },
    {
      id: "update",
      title: "政策修訂",
      body: <p>本政策將因應法令變更或服務調整適時修訂，修訂後公布於本頁並更新「最後更新日期」。</p>,
    },
  ];
}

export default async function PrivacyPage() {
  const [content, origin] = await Promise.all([getSiteContent(), getSiteOrigin()]);
  const sections = policySections(content.companyName, gaMeasurementId() !== null);

  return <>
  <main className={styles.page}>
    <a className={styles.skipLink} href="#consumer">跳至頁面內容</a>
    <SiteHeader brandName={content.brandName} lineUrl={content.lineUrl} />
    <JsonLd
      data={breadcrumbJsonLd(
        [{ name: "首頁", path: "/" }, { name: "關於我們", path: "/about" }, { name: pageTitle, path: privacyPolicyPath }],
        origin,
      )}
    />

    <nav className={styles.breadcrumb} aria-label="麵包屑">
      <Link href="/">首頁</Link><span aria-hidden="true">／</span>
      <Link href="/about">關於我們</Link><span aria-hidden="true">／</span>
      <span aria-current="page">{pageTitle}</span>
    </nav>

    <section className={styles.hero} aria-labelledby="privacy-title">
      <div className={styles.heroCopy}>
        <p className={styles.eyebrow}>CONSUMER RIGHTS &amp; PRIVACY</p>
        <h1 id="privacy-title">消費者權益保護<br /><em>與隱私權政策</em></h1>
        <p className={styles.heroDescription}>
          {content.companyName}重視每一位旅客的權益與個人資料。這一頁說明您可以如何提出申訴、我們如何處理客訴，以及我們如何蒐集、處理、利用與保護您的個人資料。
        </p>
        <p className={styles.updated}>最後更新日期：<time dateTime={privacyPolicyUpdatedAt}>{updatedLabel}</time></p>
      </div>
      <aside className={styles.hotlineCard} aria-labelledby="hotline-title">
        <p className={styles.eyebrow}>CONSUMER HOTLINE</p>
        <h2 id="hotline-title">消費者申訴專線</h2>
        <a className={styles.hotlineNumber} href={telephoneHref(complaintHotline)}>{complaintHotline}</a>
        <p className={styles.hotlineHours}>{complaintHours}</p>
        <dl>
          {content.telephone ? <div><dt>服務業務專員 Yui</dt><dd><a href={telephoneHref(content.telephone)}>{content.telephone}</a></dd></div> : null}
          <div><dt>LINE 官方帳號</dt><dd><a href={content.lineUrl} target="_blank" rel="noopener noreferrer">加入好友留言 <span aria-hidden="true">↗</span></a></dd></div>
          {content.email ? <div><dt>Email</dt><dd><a href={`mailto:${content.email}`}>{content.email}</a></dd></div> : null}
        </dl>
      </aside>
    </section>

    <nav className={styles.sectionNav} aria-label="本頁章節">
      <a href="#consumer">01 <span>消費者權益保護</span></a>
      <a href="#complaint">02 <span>申訴與客訴處理</span></a>
      <a href="#privacy">03 <span>隱私權政策</span></a>
    </nav>

    <section className={styles.section} id="consumer" aria-labelledby="consumer-title">
      <div className={styles.sectionHead}>
        <div><p className={styles.eyebrow}>01 CONSUMER PROTECTION</p><h2 id="consumer-title">消費者權益保護</h2></div>
        <p>從看行程、報名、出發到回國，<br />每一步都有清楚的依據與保障。</p>
      </div>
      <ol className={styles.rightsGrid}>
        {consumerRights.map((item, index) => <li key={item.title}>
          <span className={styles.number}>{String(index + 1).padStart(2, "0")}</span>
          <p className={styles.eyebrow}>{item.english}</p>
          <h3>{item.title}</h3>
          <p>{item.text}</p>
        </li>)}
      </ol>
    </section>

    <section className={styles.complaintSection} id="complaint" aria-labelledby="complaint-title">
      <div className={styles.section}>
        <div className={styles.sectionHead}>
          <div><p className={styles.eyebrow}>02 COMPLAINT HANDLING</p><h2 id="complaint-title">申訴管道與客訴處理流程</h2></div>
          <p>對行程或服務有任何不滿意，<br />請直接告訴我們，由專人負責到底。</p>
        </div>
        <div className={styles.complaintLayout}>
          <div className={styles.channel}>
            <h3>申訴管道</h3>
            <dl>
              <div><dt>消費者申訴專線</dt><dd><a href={telephoneHref(complaintHotline)}>{complaintHotline}</a><small>{complaintHours}</small></dd></div>
              {content.telephone ? <div><dt>服務業務專員 Yui</dt><dd><a href={telephoneHref(content.telephone)}>{content.telephone}</a></dd></div> : null}
              <div><dt>LINE 官方帳號</dt><dd><a href={content.lineUrl} target="_blank" rel="noopener noreferrer">LINE 留言 <span aria-hidden="true">↗</span></a></dd></div>
              <div><dt>網站聯絡表單</dt><dd><Link href="/contact">填寫聯絡表單 <span aria-hidden="true">→</span></Link></dd></div>
            </dl>
          </div>
          <ol className={styles.steps}>
            {complaintSteps.map((step, index) => <li key={step.title}>
              <span className={styles.stepNumber}>STEP {index + 1}</span>
              <h3>{step.title}</h3>
              <p>{step.text}</p>
            </li>)}
          </ol>
        </div>
        <div className={styles.external}>
          <h3>對處理結果仍有疑義？</h3>
          <p>您可以向以下單位提出申訴或申請調處：</p>
          <ul>
            <li><strong>中華民國旅行業品質保障協會</strong>（本公司為其會員，{content.qualityLicense}）台北總會電話 <a href="tel:0225995088">(02) 2599-5088</a></li>
            <li><strong>行政院消費者保護會</strong>　全國消費者服務專線 <a href="tel:1950">1950</a></li>
          </ul>
        </div>
      </div>
    </section>

    <section className={`${styles.section} ${styles.policy}`} id="privacy" aria-labelledby="policy-title">
      <div className={styles.policyAside}>
        <p className={styles.eyebrow}>03 PRIVACY POLICY</p>
        <h2 id="policy-title">隱私權政策</h2>
        <p>依《個人資料保護法》第 8 條，說明本公司蒐集您個人資料時應告知的事項。</p>
        <ol className={styles.toc} aria-label="隱私權政策目錄">
          {sections.map((section, index) => <li key={section.id}><a href={`#${section.id}`}><span>{index + 1}</span>{section.title}</a></li>)}
        </ol>
      </div>
      <div className={styles.policyBody}>
        {sections.map((section, index) => <article key={section.id} id={section.id} aria-labelledby={`${section.id}-title`}>
          <h3 id={`${section.id}-title`}><span>{index + 1}</span>{section.title}</h3>
          {section.body}
        </article>)}
      </div>
    </section>

    <section className={styles.contact} aria-labelledby="privacy-contact-title">
      <p className={styles.eyebrow}>CONTACT US</p>
      <h2 id="privacy-contact-title">有任何疑問，<br />歡迎與我們聯繫。</h2>
      <p>{content.companyName}　{content.businessLicense}<br />{content.qualityLicense}　統一編號 {content.taxId}<br />地址：{content.address}</p>
      <div className={styles.contactActions}>
        <a href={telephoneHref(complaintHotline)}>撥打申訴專線 {complaintHotline}</a>
        <Link href="/contact">填寫聯絡表單 <span aria-hidden="true">→</span></Link>
      </div>
    </section>

    <LineFloatingButton lineUrl={content.lineUrl} />
  </main>
  <SiteFooter content={content} />
  </>;
}
