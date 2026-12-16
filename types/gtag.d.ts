// GA4 的 gtag()，由 app/components/GoogleAnalytics.tsx 載入；沒設評估 ID 時不存在。
interface Window {
  gtag?: (...args: unknown[]) => void;
}
