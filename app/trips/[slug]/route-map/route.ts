import { NextResponse } from "next/server";
import { getSiteContent } from "@/lib/site-content";
import { findTripByPathKey } from "@/lib/trip-values";
import { getTripPdfItinerary } from "@/lib/trip-pdf-content";
import { resolveTripItinerary } from "@/lib/trip-itinerary";
import { getTripRouteGeo, routeGeoInput } from "@/lib/trip-route-geo";
import { dayRoute, legMode, parseDayStops } from "@/lib/trip-route";

export const runtime = "nodejs";

// 行程頁的地圖資料：路線形狀比較大，不放在頁面裡，等客人捲到地圖才來拿。
export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const content = await getSiteContent();
  const trip = findTripByPathKey(content.trips, slug);
  if (!trip) return NextResponse.json({ days: [] }, { status: 404 });
  const itinerary = resolveTripItinerary(trip, await getTripPdfItinerary(trip));
  const geo = await getTripRouteGeo(routeGeoInput(trip, itinerary.days));
  const days = itinerary.days.map((day, index) => {
    const route = dayRoute(day, geo?.days[index]);
    const stops = parseDayStops(day.title);
    return {
      stops: route.stops.map((stop) => ({ name: stop.name, kind: stop.kind, point: stop.point })),
      legs: route.legs.map((leg, legIndex) => ({
        mode: legMode(stops[legIndex], stops[legIndex + 1]),
        minutes: leg.minutes,
        path: geo?.days[index]?.legs[legIndex]?.path ?? [],
      })),
    };
  });
  return NextResponse.json({ days }, { headers: { "Cloudflare-CDN-Cache-Control": "public, max-age=300" } });
}
