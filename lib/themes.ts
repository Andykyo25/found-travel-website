// 主題頁（/themes/aurora、/themes/corporate-travel）。
//
// 兩種主題：
// - trips：行程名稱裡出現 match 任一個詞的行程都列進來（極光、賞楓、溫泉…），跨目的地。
//   行程數、團費、團期由資料計算；行程太少時頁面仍可開，但不收錄。
// - service：Yui 的服務（企業旅遊、高爾夫、私人訂製），沒有固定行程，介紹服務內容與規劃流程，
//   聯絡表單會預填這個主題的需求欄位。
//
// 文字只寫長期穩定的原則；季節以常見時間為準並提醒每年不同，不寫具體價格。
// 只 import type 與純函式，測試可以直接載入。
import type { Trip } from "@/lib/site-content";

export type ThemeFaq = { question: string; answer: string };

type ThemeBase = {
  slug: string;
  /** 短名稱，用在連結與按鈕：「極光」。 */
  name: string;
  /** 頁面標題與 H1：「極光旅遊行程」。 */
  title: string;
  eyebrow: string;
  /** 主題列表與搜尋結果用的一句話。 */
  summary: string;
  guide: string[];
  faqs: ThemeFaq[];
};

export type TripTheme = ThemeBase & {
  kind: "trips";
  /** 行程名稱裡出現這些詞，就屬於這個主題。 */
  match: string[];
  /** 比對前先從行程名稱拿掉的詞（「芝櫻花海」不是賞櫻）。 */
  ignore?: string[];
  /** 「最適合的季節」一句話。 */
  season: string;
};

export type ServiceTheme = ThemeBase & {
  kind: "service";
  offers: { title: string; text: string }[];
  steps: { title: string; text: string }[];
  /** 聯絡表單預填的內容（/contact?theme=slug）。 */
  inquiry: string;
};

export type Theme = TripTheme | ServiceTheme;

/** 行程主題至少要有這麼多個行程才收錄、才從其他頁連過去。 */
export const minThemeTrips = 3;

const checkSeason = "實際時間每年依氣候不同，出發前可以先問 Yui 當年的狀況。";

const themes: Theme[] = [
  {
    kind: "trips",
    slug: "aurora",
    name: "極光",
    title: "極光旅遊行程",
    eyebrow: "AURORA",
    match: ["極光"],
    summary: "芬蘭拉普蘭、北歐與加拿大的極光行程，住玻璃屋、坐雪橇，在高緯度的夜空等待極光。",
    season: `極光季約在九月到隔年三月、夜晚較長的季節。${checkSeason}`,
    guide: [
      "極光出現在高緯度地區的夜空，最常見的觀測地是芬蘭北部的拉普蘭、挪威、冰島與加拿大黃刀鎮。冬天去拉普蘭，還可以住玻璃屋、坐哈士奇或馴鹿雪橇、拜訪聖誕老人村，把等待極光的時間也變成旅程的一部分。",
      "極光受太陽活動與天氣影響，沒有人能保證一定看得到；在高緯度地區停留的晚數越多、天空越晴朗，機會就越大。挑行程時，可以留意在極光區住幾晚。",
    ],
    faqs: [
      {
        question: "極光一定看得到嗎？",
        answer: "無法保證。極光受太陽活動與雲量影響，即使在極光季，也可能遇到連續陰天。行程在極光區停留的晚數越多，看到的機會越大；報名前 Yui 會說明每個行程在極光區住幾晚。",
      },
      {
        question: "看極光要穿什麼？",
        answer: "北極圈冬季夜晚常在零下十幾度以下，建議洋蔥式穿法：排汗內層、保暖中層，加上防風防水外套、雪褲、毛帽、手套與防滑雪靴。部分行程會提供或租借保暖連身衣，報名後 Yui 會提醒需要準備的裝備。",
      },
    ],
  },
  {
    kind: "trips",
    slug: "autumn-leaves",
    name: "賞楓",
    title: "賞楓旅遊行程",
    eyebrow: "AUTUMN LEAVES",
    match: ["楓", "紅葉"],
    summary: "日本、韓國、中國大陸與東歐的秋季賞楓行程，從北海道、東北一路到關西與九州。",
    season: `日本、韓國的楓葉季約從十月中旬開始，由北往南、由山區往平地，一直到十一月下旬。${checkSeason}`,
    guide: [
      "日本的紅葉從十月中旬的北海道、東北山區開始，十一月轉到東京近郊、關西的京都與奈良，十一月下旬到九州。韓國的楓葉季大約在十月中下旬到十一月上旬，雪嶽山、內藏山與首爾的古宮都是熱門地點。",
      "除了日本、韓國，我們也有江南、江西與克羅埃西亞的秋季賞楓行程。楓葉季和連假常常重疊，熱門日期的團位與飯店通常較早額滿，可以先決定想去的地區，再依當地的楓葉時間挑出發日。",
    ],
    faqs: [
      {
        question: "什麼時候去看楓葉最好？",
        answer: "看想去的地方：北海道與日本東北約十月中下旬，東京近郊與關西約十一月中下旬，韓國約十月中下旬到十一月上旬。楓葉時間每年依氣溫不同，Yui 會依當年的預測建議出發日。",
      },
    ],
  },
  {
    kind: "trips",
    slug: "onsen",
    name: "溫泉",
    title: "溫泉旅遊行程",
    eyebrow: "ONSEN",
    match: ["溫泉"],
    summary: "以日本為主的溫泉行程：住溫泉飯店、泡湯、吃會席料理，從北海道、東北到九州。",
    season: "溫泉一年四季都適合，冬天搭配雪景、秋天搭配紅葉最受歡迎。",
    guide: [
      "日本的溫泉旅館多半包含晚餐與早餐，晚上換上浴衣泡湯、吃會席料理，是跟團最放鬆的一段。從北海道、東北的雪見溫泉，到九州的溫泉鄉，日本各地都有知名的溫泉區，我們的溫泉行程也遍布這些地方。",
      "想要步調輕鬆一點，可以選連住溫泉飯店、移動較少的行程；帶長輩出門時，也可以先問 Yui 飯店的房型與無障礙設施。",
    ],
    faqs: [
      {
        question: "第一次泡日本溫泉要注意什麼？",
        answer: "進浴池前先在洗身區把身體洗乾淨，毛巾不要放進池子裡，長髮要綁起來；多數大眾浴池是男女分開、不穿泳衣。泡湯前後記得補充水分。",
      },
      {
        question: "有刺青可以泡溫泉嗎？",
        answer: "許多日本溫泉的大眾浴池不開放有刺青的客人，規定依各飯店而定。有刺青的話，可以先告訴 Yui，我們會確認飯店規定，或建議有包租湯、房內溫泉的住宿。",
      },
    ],
  },
  {
    kind: "trips",
    slug: "cherry-blossom",
    name: "賞櫻",
    title: "賞櫻旅遊行程",
    eyebrow: "CHERRY BLOSSOM",
    // 不用單一個「櫻」：芝櫻是五月的另一種花，櫻島是九州的火山。
    // 「芝櫻花海」裡也有「櫻花」兩個字，所以先拿掉「芝櫻」再比對。
    match: ["櫻花", "賞櫻", "河津櫻"],
    ignore: ["芝櫻"],
    summary: "日本、韓國的春季賞櫻行程，在櫻花季出發。",
    season: `日本東京、關西的櫻花約在三月下旬到四月上旬，東北約四月中下旬，北海道約四月下旬到五月上旬；韓國約在三月下旬到四月中旬。${checkSeason}`,
    guide: [
      "櫻花季很短，滿開後大約一週就開始落花，所以出發日最重要。日本的櫻花由南往北開，九州、東京與關西最早，接著是東北，北海道最晚；韓國的濟州島最早開，首爾約晚一到兩週。",
      "櫻花季的團位與飯店通常很早額滿。想看櫻花的話，建議提早詢問，Yui 會依當年的開花預測建議適合的行程。",
    ],
    faqs: [
      {
        question: "賞櫻行程一定看得到櫻花嗎？",
        answer: "櫻花的開花時間每年會提早或延後一到兩週，行程是依往年花期安排，無法保證剛好滿開。不同地區花期不同，報名前 Yui 會說明行程經過的地方大約什麼時候開花。",
      },
    ],
  },
  {
    kind: "trips",
    slug: "ski",
    name: "滑雪",
    title: "滑雪旅遊行程",
    eyebrow: "SKI",
    match: ["滑雪", "雪場"],
    summary: "日本與韓國的冬季滑雪行程，第一次滑雪或帶家人體驗雪地都適合。",
    season: `雪季大約從十二月到隔年三月，一、二月的雪況通常最穩定。${checkSeason}`,
    guide: [
      "日本的粉雪品質在國際間很有名，新潟越後湯澤、長野等雪場離東京不遠；韓國的雪場從首爾、釜山出發都安排得到，飛行時間短，很適合第一次滑雪的旅人。",
      "滑雪行程通常會安排雪場時間，再搭配溫泉或城市觀光。是否包含教練課與雪具、雪衣租借，依各行程而定，報名前 Yui 會一一說明。",
    ],
    faqs: [
      {
        question: "完全沒滑過雪可以參加嗎？",
        answer: "可以。滑雪行程有適合初學者的雪場，也可以依需求安排教練課。不同行程包含的課程與租借內容不一樣，報名前 Yui 會說明，也可以依同行者的程度幫你挑行程。",
      },
    ],
  },
  {
    kind: "service",
    slug: "corporate-travel",
    name: "企業旅遊",
    title: "企業員工旅遊・獎勵旅遊",
    eyebrow: "CORPORATE & INCENTIVE TRAVEL",
    summary: "企業員工旅遊、團隊獎勵旅行與商務參訪的規劃：整合預算、機票、住宿、交通與團體需求。",
    guide: [
      "從企業員工旅遊、團隊獎勵旅行、商務參訪到特殊主題活動，Yui 協助整合預算、機票、住宿、交通與團體需求，讓活動規劃更有方向、執行更有效率。",
      "告訴我們人數、預算、日期與這趟旅行想達成的目的，我們會提出行程規劃與費用明細，確認後再簽約出發。",
    ],
    offers: [
      { title: "員工旅遊", text: "國內外員工旅遊，依預算與假期長短規劃目的地、天數與住宿等級。" },
      { title: "獎勵旅遊", text: "業績獎勵、經銷商招待旅遊，可以安排特色餐廳、專屬活動與較高等級的住宿。" },
      { title: "商務參訪", text: "企業參訪、展覽與商務行程，協助安排機票、住宿、交通與行程銜接。" },
      { title: "主題活動", text: "依需求安排晚宴、團隊活動或特殊主題行程，讓旅程更貼近企業文化。" },
    ],
    steps: [
      { title: "需求訪談", text: "了解人數、預算、日期、目的地偏好，以及這趟旅行想達成的目的。" },
      { title: "提案與報價", text: "提出行程規劃與費用明細，列清楚包含與不包含的項目，可以依意見調整。" },
      { title: "確認與簽約", text: "確認行程後簽訂旅遊契約，收集參加者的資料，安排機位、住宿與保險。" },
      { title: "行前說明與出團", text: "提供行前資料與注意事項，旅途中有任何狀況都可以隨時聯繫我們。" },
    ],
    faqs: [
      {
        question: "多少人可以包團？",
        answer: "人數沒有固定門檻。不同目的地、季節與航班的成團條件不同，告訴我們大概的人數，我們會提出可行的方案。",
      },
      {
        question: "需要多久前開始規劃？",
        answer: "建議至少提前三到六個月洽詢；遇到旺季、連假或人數較多時，越早越好，機位與飯店比較好安排。",
      },
      {
        question: "費用怎麼計算？",
        answer: "依人數、日期、目的地、住宿等級與活動內容報價。提案時會附上費用明細，列出包含與不包含的項目。",
      },
    ],
    inquiry: ["想諮詢：企業員工旅遊／獎勵旅遊", "公司名稱：", "預計人數：", "預計出發時間：", "想去的地方：", "預算：", "其他需求："].join("\n"),
  },
  {
    kind: "service",
    slug: "golf",
    name: "高爾夫",
    title: "高爾夫旅遊",
    eyebrow: "GOLF TRAVEL",
    summary: "依球技與偏好安排球場、飯店與交通，不打球的同行者也有自己的行程。",
    guide: [
      "Yui 協助安排各地的高爾夫球場、飯店、交通與專業指導，也會幫不打球的同行者安排觀光行程，讓興趣成為一趟完整的旅行體驗。",
      "告訴我們打球的人數、程度、想去的地方與日期，我們會整理適合的球場與行程再與你聯繫。",
    ],
    offers: [
      { title: "球場安排", text: "依球技程度與偏好挑選球場，安排打球的天數與時段。" },
      { title: "住宿與交通", text: "安排球場附近的飯店與往返球場的交通。" },
      { title: "同行者行程", text: "不打球的親友可以另外安排觀光、購物或溫泉，大家都玩得盡興。" },
      { title: "專業指導", text: "想加強球技的話，可以依需求安排專業指導。" },
    ],
    steps: [
      { title: "告訴我們需求", text: "打球與不打球的人數、球技程度、想去的地方與日期。" },
      { title: "提案與報價", text: "提出球場、住宿與行程安排，附上費用明細。" },
      { title: "確認與出發", text: "確認後簽約，安排機位、球場與住宿，出發前提供行前資料。" },
    ],
    faqs: [
      {
        question: "可以帶自己的球具嗎？",
        answer: "可以。多數航空公司可以托運高爾夫球具，規定與費用依航空公司而定，報名時 Yui 會一併確認。",
      },
      {
        question: "同行的人不打球也可以參加嗎？",
        answer: "可以。不打球的同行者可以另外安排觀光、購物或溫泉行程，打球的人回來再一起用餐。",
      },
      {
        question: "哪些地方適合高爾夫旅遊？",
        answer: "日本、韓國與東南亞離台灣近、球場選擇多，是常見的選擇。想去的地方可以先告訴 Yui，我們會依季節與預算建議。",
      },
    ],
    inquiry: ["想諮詢：高爾夫旅遊", "人數（打球／不打球）：", "球技程度：", "預計出發時間：", "想去的地方：", "其他需求："].join("\n"),
  },
  {
    kind: "service",
    slug: "private-tour",
    name: "私人訂製",
    title: "私人訂製・親友包團",
    eyebrow: "BESPOKE PRIVATE JOURNEYS",
    summary: "家庭出遊、親友自組的私人小團：依預算、喜好與旅行節奏安排住宿、餐飲、交通與在地體驗。",
    guide: [
      "不想跟著制式團體走？從私人小團、高品質住宿、特色餐飲到專屬交通與在地體驗，Yui 依照你的預算、喜好及旅行節奏，打造更有質感的專屬假期。",
      "可以從網站上現有的行程開始調整，也可以從想去的地方重新規劃。告訴我們同行的人、日期與想要的步調就好。",
    ],
    offers: [
      { title: "私人小團", text: "家庭出遊、親友自組，只有自己人，行程與步調都可以自己決定。" },
      { title: "住宿與餐飲", text: "依預算挑選飯店、溫泉旅館或特色住宿，安排想吃的餐廳。" },
      { title: "專屬交通", text: "安排包車或專車接送，帶長輩或小孩出門更輕鬆。" },
      { title: "在地體驗", text: "加入當地的特色活動與體驗，讓旅程更貼近自己的興趣。" },
    ],
    steps: [
      { title: "告訴我們需求", text: "同行的人、日期、預算、想去的地方與想要的步調。" },
      { title: "規劃與報價", text: "提出行程與費用明細，可以依意見反覆調整。" },
      { title: "確認與出發", text: "確認後簽約，安排機位、住宿與交通，出發前提供行前資料。" },
    ],
    faqs: [
      {
        question: "幾個人可以包團？",
        answer: "人數沒有固定門檻。人數、目的地與季節會影響費用與安排方式，告訴我們大概的人數，我們會提出可行的方案。",
      },
      {
        question: "可以改網站上現有的行程嗎？",
        answer: "可以。以網站上的行程為基礎，調整天數、住宿、景點或出發日都可以；也可以從想去的地方重新規劃。",
      },
      {
        question: "費用怎麼計算？",
        answer: "依人數、日期、住宿等級、交通與活動內容報價。提案時會附上費用明細，列出包含與不包含的項目。",
      },
    ],
    inquiry: ["想諮詢：私人訂製・親友包團", "同行人數（大人／小孩／長輩）：", "預計出發時間：", "想去的地方：", "預算：", "其他需求："].join("\n"),
  },
];

export function allThemes(): Theme[] {
  return themes;
}

export function findTheme(key: string | undefined): Theme | undefined {
  if (!key) return undefined;
  return themes.find((theme) => theme.slug === key);
}

export function themePath(theme: Pick<Theme, "slug">) {
  return `/themes/${theme.slug}`;
}

/** 行程名稱屬於這個主題嗎？ */
export function tripMatchesTheme(theme: TripTheme, trip: Pick<Trip, "title">) {
  const title = (theme.ignore ?? []).reduce((text, word) => text.replaceAll(word, ""), trip.title);
  return theme.match.some((word) => title.includes(word));
}

/** 這個主題的行程（只有行程主題有）。 */
export function themeTrips(theme: Theme, trips: Trip[]): Trip[] {
  return theme.kind === "trips" ? trips.filter((trip) => tripMatchesTheme(theme, trip)) : [];
}

/** 行程主題：行程夠多才收錄、才從其他頁連過去。服務主題一律收錄。 */
export function themeIndexable(theme: Theme, trips: Trip[]) {
  return theme.kind === "service" || themeTrips(theme, trips).length >= minThemeTrips;
}

/** 行程頁底下的「相關主題」：行程名稱屬於、而且收錄的行程主題。 */
export function tripThemes(trip: Trip, trips: Trip[]): TripTheme[] {
  return themes.filter((theme): theme is TripTheme => theme.kind === "trips" && tripMatchesTheme(theme, trip) && themeIndexable(theme, trips));
}
