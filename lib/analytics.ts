// Google Analytics 4（GA4）：評估 ID 只從環境變數 NEXT_PUBLIC_GA_MEASUREMENT_ID 讀，沒設就整站不載入 GA，
// 隱私權政策的說明也跟著切換（app/privacy/page.tsx）。
// NEXT_PUBLIC_ 開頭的變數在 next build 時寫進程式；Railway 要在 Dockerfile 用 ARG 宣告才帶得進建置階段。

const measurementIdPattern = /^G-[A-Z0-9]{4,20}$/;

/** 有效的 GA4 評估 ID（G- 開頭）；沒設或格式不對就回傳 null。 */
export function gaMeasurementId(value: string | undefined = process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID): string | null {
  const id = value?.trim().toUpperCase();
  return id && measurementIdPattern.test(id) ? id : null;
}

/** 後台（/studio）不送 GA，同事操作不算進流量。 */
export function isAnalyticsExcludedPath(pathname: string | null | undefined) {
  return !pathname || pathname === "/studio" || pathname.startsWith("/studio/");
}
