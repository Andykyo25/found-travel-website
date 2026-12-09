"use client";

import { useEffect, useRef, useState, type ComponentType } from "react";
import type { RouteMapDay } from "./TripRouteMap";

type MapProps = { days: RouteMapDay[] };

// 地圖延遲載入：客人捲到附近（300px 內）才下載地圖程式與路線資料，首屏完全不受影響。
export function TripRouteMapLoader({ source, days }: { source: string; days: number }) {
  const box = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<{ Map: ComponentType<MapProps>; days: RouteMapDay[] } | "loading" | "failed" | null>(null);

  useEffect(() => {
    const element = box.current;
    if (!element) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        observer.disconnect();
        setState("loading");
        Promise.all([
          import("./TripRouteMap"),
          fetch(source).then((response) => (response.ok ? (response.json() as Promise<{ days: RouteMapDay[] }>) : Promise.reject())),
        ])
          .then(([module, data]) => setState({ Map: module.TripRouteMap, days: data.days }))
          .catch(() => setState("failed"));
      },
      { rootMargin: "300px 0px" },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [source]);

  if (state === "failed") return null;
  return (
    <div ref={box} className="trip-map-shell" aria-label={`${days} 天路線地圖`}>
      {state && typeof state === "object" ? <state.Map days={state.days} /> : <p className="trip-map-wait">地圖載入中…</p>}
    </div>
  );
}
