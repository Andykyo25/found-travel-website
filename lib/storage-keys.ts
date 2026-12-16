const uuidPattern =
  "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const contactRequestKeyPattern = new RegExp(
  `^contact-requests/\\d{13}-${uuidPattern}\\.json$`,
  "i",
);
const contentHistoryKeyPattern = new RegExp(
  `^content-history/\\d{13}-${uuidPattern}\\.json$`,
  "i",
);
const tripPdfKeyPattern = new RegExp(
  `^trip-pdfs/\\d{13}-${uuidPattern}\\.pdf$`,
  "i",
);

export const orphanPdfGracePeriodMs = 24 * 60 * 60 * 1000;

export function isContactRequestKey(value: unknown): value is string {
  return typeof value === "string" && contactRequestKeyPattern.test(value);
}

export function isContentHistoryKey(value: unknown): value is string {
  return typeof value === "string" && contentHistoryKeyPattern.test(value);
}

export function isTripPdfKey(value: unknown): value is string {
  return typeof value === "string" && tripPdfKeyPattern.test(value);
}

/** 行程 PDF 自動擷取的文字結果，跟 PDF 一對一（PDF 檔名本身不會重複，也不會被覆寫）。 */
export function tripPdfTextKey(pdfKey: string) {
  if (!isTripPdfKey(pdfKey)) throw new Error("Invalid trip PDF key");
  return `trip-pdf-text/${pdfKey.slice("trip-pdfs/".length, -".pdf".length)}.json`;
}

/** 文字裡提到的所有行程 PDF。官網內容存的是網址編碼的 trip-pdfs%2F…，同步紀錄存 trip-pdfs/…，兩種都認。 */
export function tripPdfKeysIn(text: string) {
  const keys = new Set<string>();
  for (const match of text.matchAll(/trip-pdfs(?:\/|%2F)(\d{13}-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.pdf/gi)) {
    keys.add(`trip-pdfs/${match[1]}.pdf`);
  }
  return keys;
}

export function tripPdfKeyFromDocumentUrl(value: string) {
  if (!value.startsWith("/api/trip-pdf?")) return null;

  try {
    const url = new URL(value, "https://found-travel.invalid");
    if (url.pathname !== "/api/trip-pdf") return null;
    const key = url.searchParams.get("key");
    return isTripPdfKey(key) ? key : null;
  } catch {
    return null;
  }
}

export type OrphanedTripPdfDecision = "ignore" | "delete" | "protect-recent";

export function orphanedTripPdfDecision({
  key,
  lastModified,
  referencedKeys,
  immediatelyRemoveKeys,
  now,
}: {
  key: unknown;
  lastModified: Date | undefined;
  referencedKeys: ReadonlySet<string>;
  immediatelyRemoveKeys: ReadonlySet<string>;
  now: number;
}): OrphanedTripPdfDecision {
  if (!isTripPdfKey(key) || referencedKeys.has(key)) return "ignore";
  if (immediatelyRemoveKeys.has(key)) return "delete";

  if (
    lastModified instanceof Date &&
    now - lastModified.getTime() >= orphanPdfGracePeriodMs
  ) {
    return "delete";
  }

  return "protect-recent";
}
