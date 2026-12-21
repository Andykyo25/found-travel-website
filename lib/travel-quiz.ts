// 旅伴人格測驗（/quiz）：10 題測出 8 種旅伴人格與「靈魂目的地」，結果頁推薦網站上的行程。
//
// 計分：三條光譜，每個選項在一到兩條光譜上加減分，最後看正負決定人格（2×2×2 = 8 種）。
// - plan：計畫控（＋）↔ 隨興派（－）
// - energy：熱鬧派（＋）↔ 慢活派（－）
// - appetite：享受派（＋，吃好睡好）↔ 探索派（－，看沒看過的）
// 速配度也從光譜算：只差在計畫（一個排、一個玩）最互補，三條都相反最難一起旅行。
//
// 推薦行程用行程名稱、地區與分類比對（tripRules），從正式發布的行程即時挑，不寫死行程 ID，
// 行程下架或改名也不會連到不存在的頁面。只 import type 與純函式，測試可以直接載入。
import type { Trip } from "@/lib/site-content";
import { bookableDepartures, departureAvailability, parseDepartureDate, taipeiTodayTime, upcomingDepartures } from "@/lib/trip-values";

export type QuizAxis = "plan" | "energy" | "appetite";
export type AxisScores = Record<QuizAxis, number>;
type Sign = 1 | -1;

export const quizAxes: { id: QuizAxis; positive: string; negative: string }[] = [
  { id: "plan", positive: "計畫控", negative: "隨興派" },
  { id: "energy", positive: "熱鬧派", negative: "慢活派" },
  { id: "appetite", positive: "享受派", negative: "探索派" },
];

export type QuizOption = { text: string; score: Partial<AxisScores> };
export type QuizQuestion = { id: string; text: string; options: QuizOption[] };

export const quizQuestions: QuizQuestion[] = [
  {
    id: "itinerary",
    text: "出發前一個月，你的行程表進度是？",
    options: [
      { text: "Excel 開到第三個分頁，連轉乘時間都算好了", score: { plan: 2 } },
      { text: "地圖上存了 87 顆星星，順序到時候再排", score: { plan: 1, appetite: 1 } },
      { text: "知道要住哪一區就好，其他交給緣分", score: { plan: -1, appetite: -1 } },
      { text: "行程表？我連護照有沒有過期都還不確定", score: { plan: -2 } },
    ],
  },
  {
    id: "first-night",
    text: "旅行第一晚的九點，你在哪裡？",
    options: [
      { text: "在居酒屋跟隔壁桌的大叔乾杯", score: { energy: 2, appetite: 1 } },
      { text: "在夜景展望台，已經拍了 200 張照片", score: { energy: 1, appetite: -1 } },
      { text: "泡完澡，躺在床上滑今天的照片", score: { energy: -1, appetite: 1 } },
      { text: "已經睡了，明天要早起看日出", score: { energy: -2, plan: 1 } },
    ],
  },
  {
    id: "last-budget",
    text: "旅費只剩最後一筆，你會花在？",
    options: [
      { text: "一頓排隊名店，吃到就是賺到", score: { appetite: 2 } },
      { text: "升級一晚好一點的飯店，睡飽才是王道", score: { appetite: 1, energy: -1 } },
      { text: "一張門票或當地體驗，回憶最值錢", score: { appetite: -2, plan: 1 } },
      { text: "路邊看到的奇怪體驗，不知道是什麼但想試試", score: { appetite: -1, plan: -1 } },
    ],
  },
  {
    id: "meeting-time",
    text: "表定早上 8:00 集合，你是？",
    options: [
      { text: "7:40 就到了，順便確認大家有沒有帶護照", score: { plan: 2, energy: 1 } },
      { text: "7:58 準時出現，剛剛好最帥", score: { plan: 1 } },
      { text: "8:05 邊跑邊喊「等我一下！」", score: { plan: -1, energy: 1 } },
      { text: "8:00 才剛醒，但我有預感大家會等我", score: { plan: -2, energy: -1 } },
    ],
  },
  {
    id: "group-size",
    text: "理想的旅伴人數是？",
    options: [
      { text: "越多越好，包一台遊覽車最熱鬧", score: { energy: 2 } },
      { text: "三五好友，剛好坐滿一張桌子", score: { energy: 1, appetite: 1 } },
      { text: "一個懂我的人就夠了", score: { energy: -1 } },
      { text: "自己一個人，想去哪就去哪", score: { energy: -2, appetite: -1 } },
    ],
  },
  {
    id: "camera-roll",
    text: "回國後，手機相簿裡最多的是？",
    options: [
      { text: "食物。每一餐都要先讓手機吃", score: { appetite: 2 } },
      { text: "飯店房間、浴缸和早餐吧", score: { appetite: 1, energy: -1 } },
      { text: "風景和建築，張張都能當桌布", score: { appetite: -2, plan: 1 } },
      { text: "路上的貓、招牌和奇怪的路標", score: { appetite: -1, plan: -1 } },
    ],
  },
  {
    id: "rain",
    text: "到了當地突然下大雨，原本的行程泡湯了，你會？",
    options: [
      { text: "拿出早就準備好的雨天備案", score: { plan: 2 } },
      { text: "打開地圖，十分鐘內找出附近的博物館", score: { plan: 1, energy: 1, appetite: -1 } },
      { text: "躲進最近的咖啡廳，雨停再說", score: { plan: -1, energy: -1 } },
      { text: "穿上雨衣照走，雨中的城市才有味道", score: { plan: -2, energy: 1, appetite: -1 } },
    ],
  },
  {
    id: "steps",
    text: "一天走幾步，你覺得剛剛好？",
    options: [
      { text: "三萬步起跳，腳斷了也要走完", score: { energy: 2, plan: 1 } },
      { text: "一萬多步，走走停停最舒服", score: { energy: 1 } },
      { text: "五千步內，能搭車就搭車", score: { energy: -1 } },
      { text: "從房間走到泳池，大概 50 步", score: { energy: -2 } },
    ],
  },
  {
    id: "best-memory",
    text: "朋友問「這趟最難忘的是什麼？」你會說：",
    options: [
      { text: "那家燒肉，好吃到現在就想再飛去吃", score: { appetite: 2, energy: 1 } },
      { text: "那間飯店的露天浴池，泡到不想回家", score: { appetite: 1, energy: -1 } },
      { text: "那一刻的風景，照片拍不出來的那種", score: { appetite: -2 } },
      { text: "迷路時誤闖的小巷，和在那裡遇到的人", score: { appetite: -1, plan: -1 } },
    ],
  },
  {
    id: "suitcase",
    text: "打開你的行李箱，裡面是？",
    options: [
      { text: "分裝袋分類好，還附一張打勾的清單", score: { plan: 2 } },
      { text: "該帶的都有，還多帶一個空袋子裝戰利品", score: { plan: 1, appetite: 1 } },
      { text: "塞得進去就好，拉鍊要坐上去才拉得起來", score: { plan: -1, appetite: 1 } },
      { text: "一個背包走天下，缺什麼當地再買", score: { plan: -2, appetite: -1 } },
    ],
  },
];

/** 某條光譜在每一題能拿到的最高分與最低分加總，用來把分數換成百分比。 */
function axisRange(axis: QuizAxis) {
  let max = 0;
  let min = 0;
  for (const question of quizQuestions) {
    const values = question.options.map((option) => option.score[axis] ?? 0);
    max += Math.max(...values);
    min += Math.min(...values);
  }
  return { max, min };
}

export type TripRule = { label: string; match: RegExp };

export type TravelPersona = {
  slug: string;
  animal: string;
  /** 「溫泉鑑賞家」：和動物合起來是「水豚・溫泉鑑賞家」。 */
  title: string;
  /** 英文小標，用在 eyebrow。 */
  eyebrow: string;
  code: Record<QuizAxis, Sign>;
  headline: string;
  portrait: string;
  symptoms: string[];
  manual: string[];
  superpower: string;
  weakness: string;
  soul: { name: string; text: string };
  /** 由上往下挑：每條規則輪流挑一個行程，結果才不會全是同一個地方。 */
  tripRules: TripRule[];
  more: { label: string; href: string };
  /** 結果頁與分享圖的主色。 */
  color: { bg: string; accent: string; deep: string };
};

export const personas: TravelPersona[] = [
  {
    slug: "hamster",
    animal: "倉鼠",
    title: "美食行程總召",
    eyebrow: "THE FOOD CAPTAIN",
    code: { plan: 1, energy: 1, appetite: 1 },
    headline: "我不是在旅行，我是在吃一座城市。",
    portrait:
      "你的行程表是用餐廳排出來的，景點只是兩餐之間的消化路線。出發前你已經查好評價、訂位方式和公休日，還在群組裡發了一張「必吃清單（共 27 項）」。朋友嘴上說你太誇張，回國後每個人都胖了兩公斤，而且都說好吃。",
    symptoms: [
      "早餐還沒吃完，就在問「中午吃什麼？」",
      "手機裡有一份「這次沒吃到」清單，那是下次出國的理由",
      "回程的行李比去程重五公斤，全是零食",
    ],
    manual: ["每三小時請餵食一次，否則會進入暴躁模式。", "他說「這家很有名」的時候，請乖乖排隊。"],
    superpower: "帶大家去的店從來不踩雷",
    weakness: "看到排隊人潮就走不動",
    soul: {
      name: "大阪",
      text: "號稱「吃到倒」的美食之都。章魚燒、大阪燒、串炸一路吃過去，你的胃終於遇到對手。",
    },
    tripRules: [
      { label: "關西", match: /大阪|京阪|京都|關西/ },
      { label: "北海道", match: /北海道/ },
      { label: "九州", match: /九州/ },
      { label: "檳城", match: /檳城/ },
    ],
    more: { label: "大阪・京都旅遊行程", href: "/destinations/japan/osaka-kyoto" },
    color: { bg: "#fbe8d3", accent: "#e0793a", deep: "#8a3f16" },
  },
  {
    slug: "collie",
    animal: "邊境牧羊犬",
    title: "人肉導航總召",
    eyebrow: "THE TOUR LEADER",
    code: { plan: 1, energy: 1, appetite: -1 },
    headline: "七點集合，七點零一分點名，誰都別想脫隊。",
    portrait:
      "你是群組裡那個說「行程我來排」的人，而且真的排得出來。地圖在你手上像導航系統，誰走錯路、誰在拍照拖延，你都看得一清二楚。一天十個景點對你來說只是暖身。朋友嘴上抱怨你像在行軍，其實心裡都知道：沒有你，這趟大概只會在飯店附近繞。",
    symptoms: [
      "出發前一晚在群組發「明日行程」，附上集合地點截圖",
      "走路比當地人還快，回頭一看團員都不見了",
      "回國第一件事，是算這趟一共去了幾個國家",
    ],
    manual: ["請把集合時間當真，他是認真的。", "看到他沒排進去的景點，請不要說「那個不是很有名嗎？」"],
    superpower: "人肉 GPS，迷路是什麼？",
    weakness: "行程一被打亂，會當機三秒",
    soul: {
      name: "巴爾幹半島",
      text: "一趟走過好幾個國家，每天換一種貨幣、一種語言。你的行程表終於有配得上它的難度。",
    },
    tripRules: [
      { label: "巴爾幹", match: /巴爾幹/ },
      { label: "多國全覽", match: /波羅的海|北歐(?:四|4)國|全覽/ },
      { label: "東歐", match: /小東歐|奧捷|捷克|奧地利/ },
      { label: "西南歐", match: /義大利|西班牙|葡萄牙|荷比法|西歐|英國/ },
    ],
    more: { label: "東歐旅遊行程", href: "/destinations/eastern-europe" },
    color: { bg: "#dcebf0", accent: "#2f7a96", deep: "#183f52" },
  },
  {
    slug: "capybara",
    animal: "水豚",
    title: "溫泉鑑賞家",
    eyebrow: "THE ONSEN CONNOISSEUR",
    code: { plan: 1, energy: -1, appetite: 1 },
    headline: "人生的煩惱，泡一下就好了。",
    portrait:
      "你出門不是為了打卡，是為了舒服。你會提早好幾個月搶有露天風呂的旅館、確認晚餐是不是會席料理，然後在行程裡留下大量「什麼都不做」的時間。別人在趕景點的時候，你已經換好浴衣、拿著牛奶站在湯屋門口。旅伴一開始都嫌你慢，最後都捨不得退房。",
    symptoms: [
      "挑行程第一個看的不是景點，是住幾晚溫泉飯店",
      "一天泡三次湯是基本，手指泡皺了才算有泡到",
      "退房那天早上，會默默再去泡最後一次",
    ],
    manual: ["行程請不要早於九點出發。", "他說「再五分鐘」通常是在泡湯，請耐心等候。"],
    superpower: "在任何地方都能找到最舒服的位置",
    weakness: "離開被窩和浴池的速度極慢",
    soul: {
      name: "日本溫泉鄉",
      text: "從北海道的雪見溫泉到九州的湯之町，一天換一池也泡不完。你負責泡湯，其他交給會席料理。",
    },
    tripRules: [
      { label: "溫泉", match: /溫泉/ },
      { label: "北海道", match: /北海道/ },
      { label: "樹冰", match: /樹冰|雪壁/ },
    ],
    more: { label: "溫泉旅遊行程", href: "/themes/onsen" },
    color: { bg: "#e5efe9", accent: "#3f8f7e", deep: "#1f4d43" },
  },
  {
    slug: "owl",
    animal: "貓頭鷹",
    title: "極光守夜人",
    eyebrow: "THE NIGHT WATCHER",
    code: { plan: 1, energy: -1, appetite: -1 },
    headline: "我可以等，只要值得。",
    portrait:
      "出發前你會查好天氣、日照時間和最佳觀測點，連要帶幾片暖暖包都算好了。你不愛人擠人的景點，寧願花一整晚等一個畫面：極光、星空、清晨的霧。你的耐心是旅伴最可靠的後盾。只是偶爾也要記得放下相機，用眼睛看一下。",
    symptoms: [
      "行前至少看完三支攻略影片，而且做了筆記",
      "凌晨兩點還醒著，因為「極光指數剛剛升高了」",
      "拍了 300 張照片，最後只滿意其中 3 張",
    ],
    manual: ["他在架腳架的時候，請不要跟他說話。", "他說「再等一下下」，可能是一個小時。"],
    superpower: "功課做足，總能找到最美的角度",
    weakness: "為了一張照片，可以凍到失去知覺",
    soul: {
      name: "芬蘭拉普蘭",
      text: "躺在玻璃屋裡等極光，外面零下二十度也不怕。功課你都做好了，剩下的交給天空。",
    },
    tripRules: [
      { label: "極光", match: /極光/ },
      { label: "瑞士・山景", match: /瑞士|多洛米堤|立山|黑部/ },
      { label: "紐西蘭", match: /紐西蘭/ },
    ],
    more: { label: "極光旅遊行程", href: "/themes/aurora" },
    color: { bg: "#dfe3f1", accent: "#3d4f8f", deep: "#18203f" },
  },
  {
    slug: "raccoon",
    animal: "浣熊",
    title: "宵夜氣氛組",
    eyebrow: "THE MIDNIGHT HYPE CREW",
    code: { plan: -1, energy: 1, appetite: 1 },
    headline: "行程可以隨便，宵夜不能隨便。",
    portrait:
      "你是旅伴群組裡的氣氛組組長：行程沒排也沒關係，有你在就不會無聊。你最有精神的時段是晚上十點以後，便利商店是你的第二個家，看到「限定」兩個字就忍不住手滑。你常說「來都來了」，然後大家就跟著你吃了第四餐。",
    symptoms: [
      "口頭禪是「來都來了」和「再一家就好」",
      "每晚睡前都要去便利商店巡一圈，抱回一堆限定口味",
      "行程表上所有空白，都被你填成了吃喝玩樂",
    ],
    manual: ["晚上十點後他才真正開機，請備好體力。", "他說「隨便」的時候，其實早就想好要吃什麼了。"],
    superpower: "三分鐘內跟陌生人變成朋友",
    weakness: "隔天早上的集合，通常會遲到",
    soul: {
      name: "首爾",
      text: "凌晨兩點還有炸雞、逛不完的街、買不完的美妝。你負責炒熱氣氛，這座城市負責不打烊。",
    },
    tripRules: [
      { label: "首爾", match: /首爾/ },
      { label: "釜山・大邱", match: /釜山|釜慶|大邱|慶州/ },
      { label: "濟州", match: /濟州/ },
      { label: "馬新", match: /新加坡|馬新|吉隆坡/ },
    ],
    more: { label: "韓國旅遊行程", href: "/destinations/korea" },
    color: { bg: "#ebe3f3", accent: "#8a4fb5", deep: "#3a1f52" },
  },
  {
    slug: "goat",
    animal: "山羊",
    title: "說走就走冒險王",
    eyebrow: "THE WILD ADVENTURER",
    code: { plan: -1, energy: 1, appetite: -1 },
    headline: "沒去過的地方，就是最好的地方。",
    portrait:
      "你是那個在群組丟出「欸，下個月要不要去 ○○？」然後真的去了的人。觀光客擠滿的地方你沒興趣，越少人去、越難到的地方你越興奮。你的行程是邊走邊長出來的，迷路對你來說是加碼。朋友常替你擔心，卻也最羨慕你：每次回來都有講不完的故事。",
    symptoms: [
      "機票比計畫先決定，計畫比行李晚出現",
      "看到「秘境」兩個字，眼睛就會發光",
      "旅行回來的故事，比照片還精彩",
    ],
    manual: ["他說「我知道一個很酷的地方」時，請先問要走多遠。", "請幫他記住護照放在哪裡。"],
    superpower: "什麼都敢試，什麼都吃得下",
    weakness: "腳程太快，旅伴跟不上",
    soul: {
      name: "土耳其",
      text: "奇岩怪石、洞穴旅館、清晨看熱氣球升空。每天都像在另一個星球醒來，剛好餵飽你的好奇心。",
    },
    tripRules: [
      { label: "土耳其", match: /土耳其/ },
      { label: "非洲", match: /肯亞|埃及|摩洛哥|非洲/ },
      { label: "大自然", match: /紐西蘭|沙巴|美西|鳳凰城|沙壩|張家界|九寨溝|新疆|西藏/ },
      { label: "滑雪", match: /滑雪/ },
    ],
    more: { label: "中東・非洲旅遊行程", href: "/destinations/middle-east-africa" },
    color: { bg: "#f8e2d6", accent: "#d0603c", deep: "#6e2a14" },
  },
  {
    slug: "otter",
    animal: "海獺",
    title: "海島漂浮專員",
    eyebrow: "THE ISLAND FLOATER",
    code: { plan: -1, energy: -1, appetite: 1 },
    headline: "我的行程只有一項：漂著。",
    portrait:
      "對你來說，旅行的意義就是什麼都不用想。你可以一整天待在泳池邊，從早餐吃到下午茶，唯一的行程是去按摩。你不趕、不排、不焦慮，而這種放鬆會傳染：跟你出門的人，回來都說好像充飽了電。只是回國以後，你常常需要三天才能從度假模式醒來。",
    symptoms: [
      "挑飯店的第一個條件：有沒有泳池",
      "防曬乳有帶，但通常曬傷以後才想起來擦",
      "回國上班第一天，腦袋還留在海邊",
    ],
    manual: ["早上的行程請不要早於十點。", "要把他從泳池叫上來，請先準備一杯飲料當誘餌。"],
    superpower: "走到哪都能秒進度假模式",
    weakness: "離開躺椅需要很大的決心",
    soul: {
      name: "峇里島",
      text: "無邊際泳池、SPA、夕陽和一顆椰子。你不需要行程表，只需要一張躺椅。",
    },
    tripRules: [
      { label: "峇里島", match: /峇里島|巴厘島/ },
      { label: "帛琉・關島", match: /帛琉|關島/ },
      { label: "富國島・峴港", match: /富國島|峴港/ },
      { label: "宿霧・沖繩", match: /宿霧|薄荷島|沖繩/ },
      { label: "郵輪", match: /郵輪/ },
    ],
    more: { label: "海島旅遊行程", href: "/destinations/islands" },
    color: { bg: "#d9f0ef", accent: "#1f9aa6", deep: "#0d4a50" },
  },
  {
    slug: "cat",
    animal: "貓",
    title: "巷弄散步詩人",
    eyebrow: "THE ALLEY WANDERER",
    code: { plan: -1, energy: -1, appetite: -1 },
    headline: "最好的風景，都在地圖沒標的地方。",
    portrait:
      "你不愛跟著人潮走，喜歡一個人（或一個懂你的人）在巷子裡慢慢晃。你會在一間沒人認識的咖啡館坐一個下午，為了一面斑駁的牆停下腳步，跟路邊的貓對看很久。你的旅行很安靜，但你看見的東西，比誰都多。",
    symptoms: [
      "手機裡存了一堆不知道在哪裡拍的門和窗",
      "地圖常常跳出「你已偏離路線」",
      "最喜歡的店，通常都是路過才發現的",
    ],
    manual: ["請留給他一段自由活動時間，不然他會悶悶不樂。", "他突然停下來拍照的時候，請不要催。"],
    superpower: "總能發現別人錯過的小美好",
    weakness: "方向感全靠緣分",
    soul: {
      name: "克羅埃西亞",
      text: "亞得里亞海邊的紅屋頂老城，石板小巷一條接一條。走一整天不知道要去哪裡也沒關係。",
    },
    tripRules: [
      { label: "克羅埃西亞", match: /克羅埃西亞|斯洛維尼亞/ },
      { label: "布拉格", match: /布拉格/ },
      { label: "希臘", match: /希臘/ },
      { label: "越南古城", match: /中越|會安/ },
    ],
    more: { label: "克羅埃西亞旅遊行程", href: "/destinations/eastern-europe/croatia" },
    color: { bg: "#f6e6dc", accent: "#c4613d", deep: "#5c2a17" },
  },
];

export function findPersona(slug: string | undefined | null) {
  return personas.find((persona) => persona.slug === slug);
}

export function personaPath(persona: Pick<TravelPersona, "slug">) {
  return `/quiz/${persona.slug}`;
}

export function personaName(persona: Pick<TravelPersona, "animal" | "title">) {
  return `${persona.animal}・${persona.title}`;
}

/** 每一題選的是第幾個選項（0～3）；題數不對或選項超出範圍回傳 null。 */
export function scoreAnswers(answers: number[]): AxisScores | null {
  if (answers.length !== quizQuestions.length) return null;
  const scores: AxisScores = { plan: 0, energy: 0, appetite: 0 };
  for (const [index, choice] of answers.entries()) {
    const option = quizQuestions[index].options[choice];
    if (!Number.isInteger(choice) || !option) return null;
    for (const axis of quizAxes) scores[axis.id] += option.score[axis.id] ?? 0;
  }
  return scores;
}

// 同分（0 分）時看這條光譜的第一題：每一題的主要光譜在四個選項上都不是 0，一定分得出來。
const tieBreakQuestion: Record<QuizAxis, number> = { plan: 0, energy: 1, appetite: 2 };

export function personaFromAnswers(answers: number[]) {
  const scores = scoreAnswers(answers);
  if (!scores) return null;
  const code = {} as Record<QuizAxis, Sign>;
  for (const { id } of quizAxes) {
    const tie = quizQuestions[tieBreakQuestion[id]].options[answers[tieBreakQuestion[id]]].score[id] ?? 1;
    code[id] = scores[id] > 0 || (scores[id] === 0 && tie > 0) ? 1 : -1;
  }
  const persona = personas.find((item) => quizAxes.every(({ id }) => item.code[id] === code[id]));
  return persona ? { persona, scores, percents: axisPercents(scores, code) } : null;
}

/**
 * 每條光譜偏向人格那一側的百分比（51～99）。分數 0 時仍要和人格同一側，所以最少 51%；
 * 不顯示 100%，測驗不該說得那麼絕對。
 */
export function axisPercents(scores: AxisScores, code: Record<QuizAxis, Sign>): Record<QuizAxis, number> {
  const result = {} as Record<QuizAxis, number>;
  for (const { id } of quizAxes) {
    const { max, min } = axisRange(id);
    const toward = code[id] === 1 ? Math.max(0, scores[id]) / max : Math.max(0, -scores[id]) / -min;
    result[id] = Math.min(99, Math.max(51, Math.round(50 + toward * 50)));
  }
  return result;
}

/** 結果網址上的光譜（?s=72-58-64）：只接受和這個人格同一側的數字，亂改的網址就不顯示。 */
export function encodePercents(percents: Record<QuizAxis, number>) {
  return quizAxes.map(({ id }) => percents[id]).join("-");
}

export function decodePercents(value: string | undefined): Record<QuizAxis, number> | null {
  const match = typeof value === "string" ? value.match(/^(\d{2})-(\d{2})-(\d{2})$/) : null;
  if (!match) return null;
  const numbers = match.slice(1).map(Number);
  if (numbers.some((number) => number < 51 || number > 99)) return null;
  return { plan: numbers[0], energy: numbers[1], appetite: numbers[2] };
}

export type Compatibility = { score: number; title: string; text: string };

// 哪幾條光譜不一樣 → 速配度與一句話。計畫不同最互補（一個排、一個玩），步調不同最難磨合。
const compatibilityByDiff: Record<string, Compatibility> = {
  "": { score: 90, title: "靈魂雙胞胎", text: "你們想的一模一樣：同樣的步調、同樣的口味，默契好到不用講話。唯一的風險是，兩個人都不會踩煞車。" },
  plan: { score: 96, title: "天生一對", text: "一個負責排行程，一個負責製造驚喜。喜歡的東西一樣，只是出發的方式不同，這種互補就是最好的旅伴。" },
  appetite: { score: 85, title: "默契搭檔", text: "步調合拍，只是一個想吃、一個想看。輪流決定今天的重點，兩邊都能被照顧到。" },
  "plan+appetite": { score: 80, title: "互補拍檔", text: "一個排好、一個隨意；一個為了美食、一個為了風景。差得剛剛好，正好幫對方打開新世界。" },
  energy: { score: 68, title: "需要磨合", text: "一個晚上還想續攤，一個九點就想躺平。記得在行程裡留一段各自活動的時間。" },
  "plan+energy": { score: 63, title: "刺激組合", text: "一個衝、一個慢；一個全排好、一個走到哪算到哪。吵架機率偏高，但回國後最有話題。" },
  "energy+appetite": { score: 58, title: "各玩各的", text: "節奏不同，愛的也不同。一起出發沒問題，到了當地分頭行動，晚餐再會合交換心得。" },
  "plan+energy+appetite": { score: 52, title: "相愛相殺", text: "你們是完全相反的兩種人。一起旅行可能很崩潰，也可能是最難忘的一次。建議先從三天兩夜試試看。" },
};

export function compatibility(a: TravelPersona, b: TravelPersona): Compatibility {
  const diff = quizAxes.filter(({ id }) => a.code[id] !== b.code[id]).map(({ id }) => id).join("+");
  const base = compatibilityByDiff[diff];
  // 同一種組合的人格不要每組都是一樣的數字：依兩個人格的順序加減一點，A×B 和 B×A 一樣。
  const [i, j] = [personas.indexOf(a), personas.indexOf(b)].sort((x, y) => x - y);
  const jitter = ((i * 7 + j * 13) % 5) - 2;
  return { ...base, score: Math.min(99, base.score + jitter) };
}

function flip(persona: TravelPersona, axes: QuizAxis[]) {
  return personas.find((item) => quizAxes.every(({ id }) => item.code[id] === (axes.includes(id) ? -persona.code[id] : persona.code[id])))!;
}

/** 最佳旅伴：只有計畫方式相反（一個排、一個玩）。 */
export function bestMatch(persona: TravelPersona) {
  return flip(persona, ["plan"]);
}

/** 最好分開旅行：三條光譜都相反。 */
export function worstMatch(persona: TravelPersona) {
  return flip(persona, ["plan", "energy", "appetite"]);
}

/** 邀請連結上的暱稱：只留文字、數字與少數符號，最多 10 個字；不合格就不顯示。 */
export function cleanNickname(value: unknown) {
  if (typeof value !== "string") return "";
  const text = value.normalize("NFKC").replace(/[^\p{L}\p{N} ._\-·・]/gu, "").replace(/\s+/g, " ").trim();
  return [...text].slice(0, 10).join("");
}

export function quizShareText(persona: Pick<TravelPersona, "animal" | "title" | "headline">) {
  return `我測出來是「${personaName(persona)}」！${persona.headline}你是哪一種旅伴？`;
}

export function inviteText(persona: Pick<TravelPersona, "animal" | "title">, nickname = "") {
  return `${nickname || "我"}測出來是「${personaName(persona)}」，換你測測看，看我們一起旅行有多速配！`;
}

export type PersonaTrip = { trip: Trip; rule: string };

function tripText(trip: Trip) {
  return `${trip.title} ${trip.region} ${trip.badge}`;
}

// 下一個可以報名的出發日（台灣時間）：還有位子的團期優先，用來把最近能出發的行程排前面。
function nextDepartureTime(trip: Trip, today: number) {
  const open = bookableDepartures(trip.departures, today).filter((departure) => departureAvailability(departure.note) !== "full");
  const parsed = open[0] ? parseDepartureDate(open[0].date) : null;
  return parsed ? Date.UTC(parsed.year, parsed.month - 1, parsed.day) : null;
}

/**
 * 依人格挑推薦行程：每條規則輪流挑一個，先挑有可報名團期的（最近出發的優先），不夠再補還沒公布團期的。
 * 同一個行程不會重複；完全挑不到時回傳空陣列，結果頁改連到 AI 找旅行。
 */
export function personaTrips(persona: TravelPersona, trips: Trip[], { limit = 4, today = taipeiTodayTime() } = {}): PersonaTrip[] {
  const buckets = persona.tripRules.map((rule) => {
    const matched = trips.filter((trip) => rule.match.test(tripText(trip)));
    const dated = matched
      .map((trip) => ({ trip, next: nextDepartureTime(trip, today) }))
      .filter((item): item is { trip: Trip; next: number } => item.next !== null)
      .sort((a, b) => a.next - b.next)
      .map((item) => item.trip);
    const undated = matched.filter((trip) => !dated.includes(trip) && upcomingDepartures(trip.departures, today).length === 0);
    return { rule: rule.label, dated, undated };
  });
  const picked: PersonaTrip[] = [];
  const taken = new Set<string>();
  for (const pool of ["dated", "undated"] as const) {
    let added = true;
    while (picked.length < limit && added) {
      added = false;
      for (const bucket of buckets) {
        if (picked.length >= limit) break;
        const next = bucket[pool].find((trip) => !taken.has(trip.id));
        if (!next) continue;
        taken.add(next.id);
        picked.push({ trip: next, rule: bucket.rule });
        added = true;
      }
    }
  }
  return picked;
}

/** 測驗統計事件（只記事件與人格，不記任何個人資料）。 */
export const quizEvents = ["start", "complete", "share", "invite"] as const;
export type QuizEvent = (typeof quizEvents)[number];
export const quizShareChannels = ["line", "copy", "native", "image"] as const;
export type QuizShareChannel = (typeof quizShareChannels)[number];
