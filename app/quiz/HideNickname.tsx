import { hideNicknameScript } from "@/lib/quiz-events";

// 網址帶著朋友暱稱（?name=）時才放：頁面解析到這裡就把暱稱從網址列拿掉，早於 GA 載入（見 lib/quiz-events.ts）。
export function HideNickname() {
  return <script dangerouslySetInnerHTML={{ __html: hideNicknameScript }} />;
}
