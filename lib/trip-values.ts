// Shared by the editor, public pages and API. Legacy notes remain visible.
export function parseDepartureDate(value: string) {
  const match = value
    .trim()
    .match(
      /^(?:(\d{4})[\/.-](\d{1,2})[\/.-](\d{1,2})|(\d{4})(\d{2})(\d{2}))(?:\s*([（(][^）)]*[）)]))?$/,
    );
  if (!match) return null;
  const year = Number(match[1] ?? match[4]);
  const month = Number(match[2] ?? match[5]);
  const day = Number(match[3] ?? match[6]);
  const time = Date.UTC(year, month - 1, day);
  const date = new Date(time);
  if (
    year < 1900 ||
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  )
    return null;
  return { year, month, day, time, note: match[7] ?? "" };
}

export function formatDepartureDate(value: string) {
  const parsed = parseDepartureDate(value);
  if (!parsed) return value;
  return `${parsed.year}/${String(parsed.month).padStart(2, "0")}/${String(parsed.day).padStart(2, "0")}${parsed.note}`;
}

export function taipeiTodayTime(now = new Date()) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Taipei",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    })
      .formatToParts(now)
      .map((part) => [part.type, part.value]),
  );
  return Date.UTC(
    Number(parts.year),
    Number(parts.month) - 1,
    Number(parts.day),
  );
}

export function upcomingDepartures<T extends { date: string }>(
  departures: T[],
  today = taipeiTodayTime(),
) {
  // 每個日期只解析一次；放在 sort 裡解析，團期多的行程會重複解析上千次。
  return departures
    .flatMap((item) => {
      const time = parseDepartureDate(item.date)?.time;
      return time !== undefined && time >= today ? [{ item, time }] : [];
    })
    .sort((a, b) => a.time - b.time)
    .map(({ item }) => item);
}

// 行程網址：有英文代稱就用代稱，沒有就用行程 ID（兩者都只含英數與連字號）。
export function tripPath(trip: { id: string; slug?: string }) {
  return `/trips/${encodeURIComponent(trip.slug || trip.id)}`;
}

/** 網址列上的代稱、行程 ID 或以前用過的代稱，都能找到同一個行程；目前的代稱優先。 */
export function findTripByPathKey<T extends { id: string; slug?: string; previousSlugs?: string[] }>(
  trips: T[],
  key: string,
) {
  return (
    trips.find((trip) => trip.slug && trip.slug === key) ??
    trips.find((trip) => trip.id === key) ??
    trips.find((trip) => trip.previousSlugs?.includes(key))
  );
}

/** 輸入中的代稱：轉小寫、空白換成 -、去掉其他字元（保留尾端的 -，才打得出 a-b）。 */
export function typingTripSlug(value: string) {
  return value.toLowerCase().replace(/[\s_]+/g, "-").replace(/[^a-z0-9-]/g, "").slice(0, 80);
}

/** 儲存用的代稱：再去掉頭尾與重複的 -。 */
export function cleanTripSlug(value: string) {
  return typingTripSlug(value).replace(/-+/g, "-").replace(/^-|-$/g, "");
}

/** 天數欄只填了數字（「5」）時補上「日」，前台才不會出現「大阪 5團體行程」。 */
export function daysLabel(days: string) {
  const text = days.trim();
  return /^\d+$/.test(text) ? `${text}日` : days;
}

// Parse the amount only; numbers in notes such as “228連假” are not prices.
export function priceValue(value: string) {
  const match = value
    .trim()
    .match(
      /^(?:NT\$|TWD|\$)?\s*(\d{1,3}(?:,\d{3})+|\d+)(?=\s|起|元|\/|／|[（(]|$)/i,
    );
  return match ? Number(match[1].replaceAll(",", "")) : null;
}

export function formatPrice(value: string, from = false) {
  const amount = priceValue(value);
  if (amount === null) return value.trim() || "價格洽詢";
  // Preserve ranges and custom pricing terms instead of silently discarding them.
  if (
    !/^(?:NT\$|TWD|\$)?\s*[\d,]+\s*(?:起)?\s*(?:元)?\s*(?:[／/]人)?\s*(?:[（(][^）)]*[）)])?\s*$/i.test(
      value.trim(),
    )
  )
    return value.trim();
  const note = value.match(/[（(][^）)]*[）)]/)?.[0] ?? "";
  return `NT$${amount.toLocaleString("en-US")}${from || value.includes("起") ? " 起" : ""}／人${note ? ` ${note}` : ""}`;
}

/**
 * 團期狀態看備註：「額滿」= 已額滿（可排候補），「即將額滿」= 還能報但快沒了。
 * 「即將額滿」也包含「額滿」兩個字，要先判斷。
 */
export type DepartureAvailability = "full" | "almost" | "open";

export function departureAvailability(note: string | undefined): DepartureAvailability {
  const text = note ?? "";
  if (text.includes("即將額滿")) return "almost";
  if (text.includes("額滿")) return "full";
  return "open";
}

/** 還能報名的排前面、額滿的排最後，同一組內維持原本的順序（日期或價格）。 */
export function fullDeparturesLast<T>(list: T[], noteOf: (item: T) => string | undefined): T[] {
  const full = (item: T) => departureAvailability(noteOf(item)) === "full";
  return [...list.filter((item) => !full(item)), ...list.filter(full)];
}

/**
 * 算起價用的團期：還沒出發、而且還能報名的。備註是「額滿」的團不算，
 * 免得起價寫的是一個已經報不到的價格；全部都額滿時才退回用所有未出發的團。
 */
export function bookableDepartures<T extends { date: string; note?: string }>(departures: T[], today = taipeiTodayTime()) {
  const upcoming = upcomingDepartures(departures, today);
  const open = upcoming.filter((item) => departureAvailability(item.note) !== "full");
  return open.length > 0 ? open : upcoming;
}
