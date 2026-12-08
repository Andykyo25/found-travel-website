// 地區頁（/destinations/japan/hokkaido）的地區清單。
//
// 後台的「地區」欄位是自由填寫的，同一個地方常有好幾種寫法（「東北」「東北・藏王」「日本的山形縣」），
// 這裡把它們歸到同一個地區：行程的地區文字裡出現 match 任一個詞，就屬於這個地區。
// 跨地區的行程（「釜山・首爾」）會同時出現在兩個地區頁；目的地頁分組時只放在最先寫到的那個地區。
//
// 只收錄搜尋得到、行程夠多的地區；清單外的地區文字照舊在目的地頁自成一組，不另開頁面。
// guide 只寫不會跟著行程變動的特色與季節；行程數、天數、團費、團期都由資料計算。
// 只 import type，測試可以直接載入。

export type RegionDefinition = {
  /** 網址代稱，例如 hokkaido。 */
  slug: string;
  /** 地區名稱，例如「北海道」。 */
  name: string;
  /** 後台地區文字裡出現這些詞，就屬於這個地區。 */
  match: string[];
  /** 頁面標題；省略時是「{name}旅遊行程」。 */
  title?: string;
  /** 地區介紹（一段）。 */
  guide?: string;
};

/** 地區頁至少要有這麼多個行程才收錄、才從其他頁連過去；太少的頁面內容單薄。 */
export const minRegionTrips = 3;

const regionsByDestination: Record<string, RegionDefinition[]> = {
  japan: [
    {
      slug: "hokkaido",
      name: "北海道",
      match: ["北海道"],
      guide: "北海道四季分明：六、七月的薰衣草與花田、秋天大雪山的紅葉，冬天的流冰、雪祭與溫泉，都是本州少見的風景。景點之間距離較遠，跟團由遊覽車串起札幌、小樽、富良野、旭川、函館等地，比自駕省心。",
    },
    {
      slug: "tokyo",
      name: "東京",
      match: ["東京", "富士山"],
      guide: "東京很適合第一次去日本的旅人：都心的購物、美食與迪士尼，再加上箱根溫泉、河口湖看富士山、輕井澤或日光等近郊景點，五、六天就能把城市與自然一次玩到。",
    },
    {
      slug: "tohoku",
      name: "東北",
      match: ["東北", "藏王", "山形"],
      guide: "東北以溫泉、雪景和紅葉聞名：冬天藏王的樹冰、銀山溫泉的雪夜，秋天的奧入瀨溪流與八幡平，都是最具代表性的風景。人潮比東京、大阪少，適合想慢慢泡湯、看風景的旅人。",
    },
    {
      slug: "osaka-kyoto",
      name: "大阪・京都",
      match: ["大阪", "京都", "關西"],
      guide: "關西是日本歷史與美食最集中的地方：京都的寺院與古街、奈良的鹿與東大寺、大阪的道頓堀與環球影城，春櫻與秋楓時節尤其熱門。",
    },
    {
      slug: "kyushu",
      name: "九州",
      match: ["九州"],
      guide: "九州以溫泉著稱：由布院、別府、黑川溫泉各有特色，再加上熊本、阿蘇火山、長崎與福岡的城市美食。從台灣飛福岡只要兩個多小時，適合想泡湯、步調輕鬆的旅程。",
    },
    {
      slug: "okinawa",
      name: "沖繩",
      match: ["沖繩"],
      guide: "沖繩是離台灣最近的日本海島，飛行約一個半小時：海景、美麗海水族館與國際通，加上溫暖的氣候，一年四季都適合，很適合親子與長輩同行。",
    },
    {
      slug: "nagoya-hokuriku",
      name: "名古屋・北陸",
      match: ["名古屋", "北陸"],
      guide: "中部北陸串起名古屋、合掌村白川鄉、金澤兼六園與高山老街，冬天的合掌村雪景、春秋的上高地都很有名，是喜歡日本傳統風情的旅人常選的路線。",
    },
    {
      slug: "tateyama-kurobe",
      name: "立山黑部",
      match: ["立山", "黑部"],
      guide: "立山黑部阿爾卑斯山脈路線每年約四月中旬開通，最有名的是開山初期的「雪之大谷」雪牆；夏天有高山花卉、秋天有紅葉，冬季則封山。行程通常串連合掌村、高山或金澤一起玩。",
    },
    {
      slug: "ski",
      name: "日本滑雪",
      title: "日本滑雪行程",
      match: ["滑雪"],
      guide: "日本的粉雪品質在國際間很有名，雪季大約從十二月到三月。新潟越後湯澤、長野等雪場離東京不遠，適合第一次滑雪或想帶家人體驗雪地的旅人；教練與雪具租借的安排，可以先問 Yui。",
    },
    {
      slug: "shikoku",
      name: "四國",
      match: ["四國"],
      guide: "四國是日本人潮相對少的地區：香川的讚岐烏龍麵、德島的鳴門漩渦與祖谷溪、愛媛的道後溫泉，步調悠閒，適合去過東京、大阪後想換個口味的旅人。",
    },
    { slug: "sanin-sanyo", name: "山陰山陽", match: ["山陰", "山陽"] },
  ],
  korea: [
    {
      slug: "seoul",
      name: "首爾",
      match: ["首爾"],
      guide: "首爾是韓國的購物、美食與韓流中心：景福宮、北村韓屋村、明洞與弘大，近郊還有南怡島、愛寶樂園等景點。冬天可以安排滑雪，春秋則是賞櫻與賞楓的季節。",
    },
    {
      slug: "busan",
      name: "釜山",
      match: ["釜山"],
      guide: "釜山是韓國第二大城，有海雲台的海景、甘川洞文化村與札嘎其市場的海鮮；鄰近的慶州是新羅古都，很適合一次玩海景與歷史。",
    },
    {
      slug: "jeju",
      name: "濟州",
      match: ["濟州"],
      guide: "濟州島是韓國的度假島，以火山地形與海岸風景聞名：城山日出峰、牛島、柑橘與油菜花季，步調比首爾、釜山更悠閒。",
    },
  ],
  vietnam: [
    {
      slug: "da-nang",
      name: "峴港",
      match: ["峴港", "中越"],
      guide: "峴港在越南中部，有長長的美溪沙灘、巴拿山與黃金佛手橋，鄰近的會安古鎮與順化古城都是世界遺產，海灘度假和古城文化一次滿足。",
    },
    {
      slug: "northern-vietnam",
      name: "北越・下龍灣",
      match: ["北越", "下龍", "河內"],
      guide: "北越以下龍灣最有名：搭船穿梭在上千座石灰岩島嶼之間，是越南的世界遺產。行程多會串連首都河內的老城區，以及被稱為「陸上下龍灣」的寧平。",
    },
    {
      slug: "phu-quoc",
      name: "富國島",
      match: ["富國"],
      guide: "富國島在越南南部，是近年熱門的海島度假地：白沙灘、跨海纜車與夕陽，適合想放慢步調、好好度假的旅人。",
    },
  ],
  "southeast-asia": [
    {
      slug: "malaysia-singapore",
      name: "新加坡・馬來西亞",
      match: ["馬來西亞", "新加坡", "吉隆坡"],
      guide: "新馬行程常串連新加坡的濱海灣、聖淘沙，與馬來西亞的吉隆坡、麻六甲古城，城市、美食與多元文化一次走完；飛行時間不長，適合帶長輩或小孩。",
    },
    {
      slug: "sabah",
      name: "沙巴",
      match: ["沙巴"],
      guide: "沙巴位在婆羅洲北部，有神山京那巴魯山、外島浮潛與紅樹林螢火蟲，亞庇的夕陽也很有名，兼具自然生態與海島度假。",
    },
    {
      slug: "brunei",
      name: "汶萊",
      match: ["汶萊"],
      guide: "汶萊是婆羅洲上的小國，以金碧輝煌的清真寺、水上村莊與熱帶雨林聞名，步調安靜，常和沙巴或砂拉越古晉一起安排。",
    },
    {
      slug: "bali",
      name: "峇里島",
      match: ["峇里"],
      guide: "峇里島是印尼最知名的度假島，有烏布的梯田與藝術村、海神廟的夕陽，以及各式各樣的 Villa 與 SPA，適合蜜月或想好好放鬆的旅人。",
    },
    { slug: "penang", name: "檳城", match: ["檳城"] },
    { slug: "cebu-bohol", name: "宿霧・薄荷島", match: ["宿霧", "薄荷"] },
  ],
  islands: [
    {
      slug: "palau",
      name: "帛琉",
      match: ["帛琉"],
      guide: "帛琉以清澈的海水與珊瑚礁聞名，牛奶湖、浮潛與跳島是最受歡迎的玩法，從台灣有直飛航班，適合想看海、玩水的旅人。",
    },
    { slug: "guam", name: "關島", match: ["關島"] },
  ],
  china: [
    {
      slug: "jiangnan",
      name: "江南",
      match: ["江南", "上海", "杭州", "蘇州"],
      guide: "江南指的是上海、杭州、蘇州一帶，有西湖、蘇州園林與烏鎮、周莊等水鄉古鎮，交通方便、步調適中，是很多人第一次去中國大陸的選擇。",
    },
    {
      slug: "yunnan",
      name: "雲南昆大麗",
      match: ["昆大麗", "雲南", "麗江", "大理", "昆明"],
      guide: "昆大麗是雲南最經典的路線：昆明的石林、大理的洱海與古城、麗江古城與玉龍雪山，再加上少數民族文化，風景和人文都很豐富。部分景點海拔較高，出發前請留意身體狀況。",
    },
    {
      slug: "xinjiang",
      name: "新疆",
      match: ["新疆", "南疆", "北疆"],
      guide: "新疆幅員遼闊：北疆有喀納斯、賽里木湖與草原，南疆有喀什古城、沙漠與帕米爾高原。景點之間車程較長，適合時間充裕、想看壯闊風景的旅人。",
    },
    {
      slug: "guilin",
      name: "桂林",
      match: ["桂林", "陽朔"],
      guide: "桂林以山水聞名：搭船遊漓江、陽朔的十里畫廊與龍脊梯田，都是中國最有代表性的山水風景。",
    },
    {
      slug: "guizhou",
      name: "貴州",
      match: ["貴州"],
      guide: "貴州有黃果樹瀑布、荔波小七孔與西江千戶苗寨，喀斯特地形的山水與少數民族文化是最大特色。",
    },
    {
      slug: "chongqing",
      name: "重慶",
      match: ["重慶"],
      guide: "重慶是有名的山城，有洪崖洞夜景與麻辣火鍋，行程常串連武隆天生三橋等喀斯特地形景點。",
    },
    {
      slug: "sichuan-jiuzhaigou",
      name: "四川・九寨溝",
      match: ["九寨", "四川", "成都"],
      guide: "九寨溝以五彩的湖泊與瀑布聞名，秋天紅葉時節最美；行程常串連黃龍與成都一帶。部分景點海拔較高，出發前請留意身體狀況。",
    },
    {
      slug: "zhangjiajie",
      name: "張家界",
      match: ["張家界"],
      guide: "張家界以石英砂岩峰林聞名，天門山、玻璃棧道與袁家界是最有名的景點，雲霧繚繞時的山景最壯觀。",
    },
    {
      slug: "xian",
      name: "西安",
      match: ["西安"],
      guide: "西安是十三朝古都，兵馬俑、古城牆與大雁塔見證了中國的歷史，回民街的小吃也很有名。",
    },
    {
      slug: "kinmen-xiamen",
      name: "金廈",
      match: ["金廈", "廈門"],
      guide: "金廈行程從金門經小三通到廈門，有鼓浪嶼、土樓等景點，交通時間短，適合短天數的旅程。",
    },
    {
      slug: "jiangxi",
      name: "江西",
      match: ["江西", "婺源", "廬山"],
      guide: "江西有廬山、婺源的油菜花田與徽派古村，以及景德鎮的陶瓷文化，春天的婺源油菜花季最熱門。",
    },
    {
      slug: "shandong",
      name: "山東",
      match: ["山東", "青島"],
      guide: "山東有泰山、曲阜的孔廟孔府，以及青島的海景與啤酒，是儒家文化與海濱城市的結合。",
    },
    { slug: "harbin", name: "哈爾濱", match: ["哈爾濱"] },
    { slug: "inner-mongolia", name: "內蒙古", match: ["內蒙"] },
    { slug: "tibet", name: "西藏", match: ["西藏"] },
    { slug: "silk-road", name: "絲路", match: ["絲路"] },
    { slug: "huangshan", name: "黃山", match: ["黃山"] },
    { slug: "guangzhou-zhuhai", name: "廣州・珠海", match: ["廣珠", "廣州", "珠海"] },
  ],
  "eastern-europe": [
    {
      slug: "croatia",
      name: "克羅埃西亞",
      match: ["克羅埃西亞", "斯洛維尼亞"],
      guide: "克羅埃西亞有亞得里亞海岸的杜布羅夫尼克古城與十六湖國家公園，鄰近的斯洛維尼亞則有布萊德湖，是東歐風景最美的路線之一，春末到秋初最適合。",
    },
    {
      slug: "balkans",
      name: "巴爾幹半島",
      match: ["巴爾幹"],
      guide: "巴爾幹半島包括塞爾維亞、波士尼亞、蒙特內哥羅、阿爾巴尼亞等國，歷史與宗教文化交錯，風景和物價都和西歐很不一樣，適合想看歐洲另一面的旅人。",
    },
    { slug: "poland-baltic", name: "波蘭・波羅的海", match: ["波蘭"] },
  ],
  "northern-europe": [
    {
      slug: "finland",
      name: "芬蘭",
      match: ["芬蘭"],
      guide: "芬蘭是看極光的熱門目的地：冬天到北部的拉普蘭，可以住玻璃屋、坐雪橇、拜訪聖誕老人村。極光受天氣影響，無法保證一定看得到，但在高緯度停留的晚數越多，機會越大。",
    },
    { slug: "iceland", name: "冰島", match: ["冰島"] },
    { slug: "norway", name: "挪威", match: ["挪威", "羅弗敦"] },
  ],
  "central-europe": [
    {
      slug: "austria-czech",
      name: "奧地利・捷克",
      match: ["奧地利", "捷克", "小東歐"],
      guide: "奧地利與捷克常被合稱「小東歐」：維也納的音樂與宮殿、哈修塔特湖區、捷克的布拉格與庫倫洛夫小鎮，城市之間距離不遠，適合第一次去歐洲的旅人。",
    },
    {
      slug: "switzerland",
      name: "瑞士",
      match: ["瑞士"],
      guide: "瑞士以阿爾卑斯山景聞名：少女峰、馬特洪峰、冰河列車與湖區小鎮，搭配景觀火車與登山纜車，夏季的山區花海與健行最受歡迎。",
    },
  ],
  "western-europe": [
    {
      slug: "benelux-france",
      name: "荷比法",
      match: ["荷比法", "荷蘭", "比利時"],
      guide: "荷比法行程串連荷蘭的風車與運河、比利時的布魯塞爾與布魯日，再到法國巴黎，春天的鬱金香花季最受歡迎。",
    },
  ],
  "southern-europe": [
    {
      slug: "greece",
      name: "希臘",
      match: ["希臘"],
      guide: "希臘有雅典的古文明遺跡，以及聖托里尼、米克諾斯等愛琴海島嶼的藍白小鎮與夕陽，夏季是島嶼最熱鬧的季節。",
    },
    {
      slug: "italy",
      name: "義大利",
      match: ["義大利", "北義", "多洛米堤"],
      guide: "義大利從羅馬、佛羅倫斯、威尼斯的藝術與古蹟，到北義多洛米堤的山景，每個城市都有自己的風格，美食也是旅程的重點。",
    },
  ],
  "middle-east-africa": [
    {
      slug: "turkey",
      name: "土耳其",
      match: ["土耳其"],
      guide: "土耳其橫跨歐亞，有伊斯坦堡的清真寺與市集、卡帕多奇亞的熱氣球與奇石地形，以及棉堡的白色石灰華梯田。",
    },
  ],
  "australia-new-zealand": [
    {
      slug: "sydney",
      name: "雪梨",
      title: "澳洲雪梨旅遊行程",
      match: ["雪梨"],
      guide: "雪梨有歌劇院、港灣大橋與藍山國家公園，行程常串連墨爾本或黃金海岸。澳洲季節與台灣相反，台灣的冬天正是當地的夏天。",
    },
    { slug: "new-zealand", name: "紐西蘭", match: ["紐西蘭"] },
  ],
  cruises: [
    {
      slug: "keelung",
      name: "基隆出發郵輪",
      title: "基隆出發郵輪行程",
      match: ["基隆"],
      guide: "從基隆港出發的郵輪不用轉機，上船就開始度假；航線多停靠日本沖繩、九州等港口，天數短，適合全家同行。",
    },
    {
      slug: "mediterranean",
      name: "地中海郵輪",
      title: "地中海郵輪行程",
      match: ["地中海"],
      guide: "地中海郵輪一次停靠多個南歐港口，例如義大利、希臘、西班牙或法國的海港城市，不用每天換飯店，適合想輕鬆玩多國的旅人。",
    },
    { slug: "european-river", name: "歐洲河輪", title: "歐洲河輪行程", match: ["河輪"] },
  ],
};

/** 這個目的地（代稱）底下收錄的地區。 */
export function regionDefinitions(destinationSlug: string): RegionDefinition[] {
  return regionsByDestination[destinationSlug] ?? [];
}

/** 行程的地區文字屬於這個地區嗎？ */
export function matchesRegion(definition: RegionDefinition, regionText: string) {
  const text = regionText.trim();
  return text !== "" && definition.match.some((word) => text.includes(word));
}

/**
 * 行程在目的地頁要放在哪一組：地區文字裡最先寫到的那個地區（「釜山・首爾」→ 釜山）。
 * 沒有對應的地區時回傳 null，照原本的地區文字分組。
 */
export function primaryRegion(destinationSlug: string, regionText: string): RegionDefinition | null {
  const text = regionText.trim();
  let best: { definition: RegionDefinition; index: number } | null = null;
  for (const definition of regionDefinitions(destinationSlug)) {
    for (const word of definition.match) {
      const index = text.indexOf(word);
      if (index >= 0 && (!best || index < best.index)) best = { definition, index };
    }
  }
  return best?.definition ?? null;
}

/** 地區頁標題：「北海道旅遊行程」。 */
export function regionTitle(definition: RegionDefinition) {
  return definition.title ?? `${definition.name}旅遊行程`;
}

/** 給測試確認代稱不重複、每個地區都有比對用的詞。 */
export const regionDestinationSlugs = Object.keys(regionsByDestination);
