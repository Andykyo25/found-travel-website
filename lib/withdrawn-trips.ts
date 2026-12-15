// 下架的行程分類：公司要求大陸線全部下架（2026-12）。
//
// 後台資料不刪：行程、方案與團期都留在原處，業務系統同步也照常寫入，只是前台一律看不到
// （首頁、目的地、主題、團期、行程頁、AI 找行程、sitemap、llms.txt）。日後要恢復，把分類從這裡拿掉即可。
//
// 港澳不在內。只 import type，前後台都能用。
import type { Trip } from "@/lib/site-content";

/** 行程分類（trip.badge）寫成這些字樣就算大陸線。 */
const withdrawnCategory = /^(中國|大陸|中國大陸)$/;

export function isWithdrawnTrip(trip: Pick<Trip, "badge">) {
  return withdrawnCategory.test(trip.badge.trim());
}

/** 前台可以列出的行程：拿掉下架分類的行程。 */
export function listedTrips<T extends Pick<Trip, "badge">>(trips: T[]): T[] {
  return trips.filter((trip) => !isWithdrawnTrip(trip));
}
