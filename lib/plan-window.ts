/**
 * 方案名稱裡寫的適用日期，例如「台北出發・10/15–12/31 適用」「11–3 月」「限 2/4、2/5 出發」「過年限定 2/3」
 * 「2027/1/1 後出發」「3/11 航次」。回傳判斷出發日（YYYY/MM/DD）在不在範圍內的函式；沒寫日期時回傳 null。
 * 只有月日的範圍每年都適用，跨年的（12/15–3/31、11–3 月）也算。
 */
const dash = "[–—~～-]";
const md = (month: number, day: number) => month * 100 + day;

function inRange(value: number, from: number, to: number) {
  return from <= to ? value >= from && value <= to : value >= from || value <= to;
}

/**
 * 方案寫的航班版本：「方案 2」「方案 1、2、4」。跟動態檔團號前的數字、Drive PDF 檔名的「(２)」是同一套編號。
 * 沒寫時回傳 null（收所有航班）。
 */
export function planFlights(title: string): Set<number> | null {
  const match = /方案\s*((?:\d\s*[、,，]?\s*)+)/.exec(title.normalize("NFKC"));
  if (!match) return null;
  const numbers = [...match[1].matchAll(/\d/g)].map((digit) => Number(digit[0]));
  return numbers.length ? new Set(numbers) : null;
}

export function planWindow(title: string): ((date: string) => boolean) | null {
  const text = title.normalize("NFKC");
  const checks: ((month: number, day: number, full: number) => boolean)[] = [];
  let rest = text;

  // 2027/1/1 後出發、2027/3/29 起出發
  for (const match of text.matchAll(/(\d{4})\/(\d{1,2})\/(\d{1,2})\s*(?:後|起)/g)) {
    const from = Number(match[1]) * 10000 + md(Number(match[2]), Number(match[3]));
    checks.push((_month, _day, full) => full >= from);
    rest = rest.replace(match[0], " ");
  }
  // 10/15–12/31、限 1/21–1/29 出發、過年限定 2/1–2/8
  for (const match of rest.matchAll(new RegExp(`(\\d{1,2})\\/(\\d{1,2})\\s*${dash}\\s*(\\d{1,2})\\/(\\d{1,2})`, "g"))) {
    const from = md(Number(match[1]), Number(match[2]));
    const to = md(Number(match[3]), Number(match[4]));
    checks.push((month, day) => inRange(md(month, day), from, to));
    rest = rest.replace(match[0], " ");
  }
  // 11–3 月、4–10 月
  for (const match of rest.matchAll(new RegExp(`(\\d{1,2})\\s*${dash}\\s*(\\d{1,2})\\s*月`, "g"))) {
    const from = Number(match[1]);
    const to = Number(match[2]);
    checks.push((month) => inRange(month, from, to));
    rest = rest.replace(match[0], " ");
  }
  // 限 11 月出發
  for (const match of rest.matchAll(/限\s*(\d{1,2})\s*月/g)) {
    const only = Number(match[1]);
    checks.push((month) => month === only);
    rest = rest.replace(match[0], " ");
  }
  // 限 2/4、2/5 出發、過年限定 2/3、6/23、7/20 航次：列出來的日子
  if (/限|航次/.test(rest)) {
    const days = new Set([...rest.matchAll(/(\d{1,2})\/(\d{1,2})/g)].map((match) => md(Number(match[1]), Number(match[2]))));
    if (days.size) checks.push((month, day) => days.has(md(month, day)));
  }
  if (checks.length === 0) return null;
  return (date: string) => {
    const [year, month, day] = date.slice(0, 10).split("/").map(Number);
    if (!year || !month || !day) return false;
    return checks.every((check) => check(month, day, year * 10000 + md(month, day)));
  };
}
