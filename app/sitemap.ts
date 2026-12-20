import type { MetadataRoute } from "next";
import { publishedNews } from "@/lib/news";
import { getSiteContentWithMeta } from "@/lib/site-content";
import { listedTrips } from "@/lib/withdrawn-trips";
import { getSiteOrigin } from "@/lib/site-url";
import { tripPath } from "@/lib/trip-values";
import { tripDestinations } from "@/lib/destinations";
import { allThemes, themeIndexable, themePath, themeTrips } from "@/lib/themes";
import { personaPath, personas } from "@/lib/travel-quiz";
import {
  departureMonthOptions,
  departureRows,
  upcomingDepartureRows,
} from "@/lib/trip-filters";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const origin = await getSiteOrigin();
  const { content: saved, meta } = await getSiteContentWithMeta();
  // 下架分類的行程不送進索引（前台也讀不到）。
  const content = { ...saved, trips: listedTrips(saved.trips) };
  const lastModified = meta.updatedAt ? new Date(meta.updatedAt) : new Date();

  // 只列出還有未來團期的月份，避免把空頁面送進索引。
  const months = departureMonthOptions(
    upcomingDepartureRows(departureRows(content.trips)),
  );

  // 行程頁用各自的修改時間；還沒被改過的舊行程沒有紀錄，就不寫（寫錯比不寫糟）。
  const modified = (updatedAt?: string) => (updatedAt ? { lastModified: new Date(updatedAt) } : {});
  const destinations = tripDestinations(content.trips);
  const latest = (times: (string | undefined)[]) => times.filter((time): time is string => Boolean(time)).sort().at(-1);

  return [
    { url: `${origin}/about`, changeFrequency: "monthly", priority: 0.7 },
    { url: `${origin}/vip`, changeFrequency: "monthly", priority: 0.7 },
    { url: `${origin}/privacy`, changeFrequency: "yearly", priority: 0.3 },
    { url: `${origin}/find-trip`, lastModified, changeFrequency: "weekly", priority: 0.9 },
    { url: `${origin}/quiz`, changeFrequency: "monthly", priority: 0.8 },
    ...personas.map((persona) => ({ url: `${origin}${personaPath(persona)}`, changeFrequency: "monthly" as const, priority: 0.6 })),
    {
      url: `${origin}/`,
      lastModified,
      changeFrequency: "daily",
      priority: 1,
    },
    {
      url: `${origin}/dates`,
      lastModified,
      changeFrequency: "daily",
      priority: 0.9,
    },
    ...(destinations.length ? [{ url: `${origin}/destinations`, lastModified, changeFrequency: "weekly" as const, priority: 0.8 }] : []),
    ...destinations.map((destination) => ({
      url: `${origin}${destination.path}`,
      ...modified(latest(destination.trips.map((trip) => trip.updatedAt))),
      changeFrequency: "weekly" as const,
      priority: 0.9,
    })),
    // 地區頁只收錄行程夠多的（lib/destination-regions.ts 的 minRegionTrips）。
    ...destinations.flatMap((destination) => destination.regionPages.filter((region) => region.indexable)).map((region) => ({
      url: `${origin}${region.path}`,
      ...modified(latest(region.trips.map((trip) => trip.updatedAt))),
      changeFrequency: "weekly" as const,
      priority: 0.8,
    })),
    // 主題頁：服務主題一律收錄，行程主題只收行程夠多的（lib/themes.ts 的 minThemeTrips）。
    { url: `${origin}/themes`, lastModified, changeFrequency: "weekly" as const, priority: 0.8 },
    ...allThemes().filter((theme) => themeIndexable(theme, content.trips)).map((theme) => ({
      url: `${origin}${themePath(theme)}`,
      ...(theme.kind === "trips" ? modified(latest(themeTrips(theme, content.trips).map((trip) => trip.updatedAt))) : {}),
      changeFrequency: (theme.kind === "trips" ? "weekly" : "monthly") as "weekly" | "monthly",
      priority: theme.kind === "trips" ? 0.8 : 0.7,
    })),
    ...content.trips.map((trip) => ({
      url: `${origin}${tripPath(trip)}`,
      ...modified(trip.updatedAt),
      changeFrequency: "weekly" as const,
      priority: 0.8,
    })),
    ...months.map((month) => ({
      url: `${origin}/dates/month/${month.id}`,
      lastModified,
      changeFrequency: "daily" as const,
      priority: 0.7,
    })),
    { url: `${origin}/news`, changeFrequency: "weekly", priority: 0.7 },
    ...publishedNews().map((article) => ({
      url: `${origin}/news/${article.slug}`,
      lastModified: new Date(article.updatedAt ?? article.publishedAt),
      changeFrequency: "monthly" as const,
      priority: 0.7,
    })),
    {
      url: `${origin}/contact`,
      lastModified,
      changeFrequency: "monthly",
      priority: 0.6,
    },
  ];
}
