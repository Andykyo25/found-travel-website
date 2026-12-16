"use client";

import Script from "next/script";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { isAnalyticsExcludedPath } from "@/lib/analytics";

// GA4 追蹤碼。站內換頁（Next.js 前端路由）由 GA4「加強型評估」的瀏覽記錄事件自動算成一次瀏覽，不用另外送。
// 已關閉 Google 信號與廣告個人化：只做流量統計，不拿去投廣告（隱私權政策也是這樣寫）。
export function GoogleAnalytics({ measurementId }: { measurementId: string }) {
  const pathname = usePathname();
  const excluded = isAnalyticsExcludedPath(pathname);
  // 只看這個分頁第一次打開的頁面：從後台打開的分頁，之後切到前台也不載入（多半是同事在看）。
  const [enabled] = useState(() => !excluded);

  // 已載入後又換到後台頁時，用 GA 官方的 ga-disable 旗標暫停送出。
  useEffect(() => {
    if (enabled) (window as unknown as Record<string, unknown>)[`ga-disable-${measurementId}`] = excluded;
  }, [enabled, excluded, measurementId]);

  if (!enabled) return null;
  return (
    <>
      <Script src={`https://www.googletagmanager.com/gtag/js?id=${measurementId}`} strategy="afterInteractive" />
      <Script id="ga4-init" strategy="afterInteractive">
        {`window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}gtag("js",new Date());gtag("config",${JSON.stringify(measurementId)},{allow_google_signals:false,allow_ad_personalization_signals:false});`}
      </Script>
    </>
  );
}
