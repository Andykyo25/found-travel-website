"use client";

import "leaflet/dist/leaflet.css";
import { useEffect, useRef, useState } from "react";
import type { Map as LeafletMap, LayerGroup } from "leaflet";
import type { GeoPoint, LegMode, StopKind } from "@/lib/trip-route";

export type RouteMapDay = {
  stops: { name: string; kind: StopKind; point: GeoPoint | null }[];
  legs: { mode: LegMode; minutes: number | null; path: [number, number][] }[];
};

// 交通方式的顏色：地面交通實線、飛行虛線。只畫查得到的路段。
const modeStyle: Record<LegMode, { color: string; dashArray?: string; label: string }> = {
  drive: { color: "#6c7d5e", label: "車程（實際道路）" },
  flight: { color: "#8a8f86", dashArray: "6 8", label: "飛行" },
};
const dayColors = ["#223730", "#7a6540", "#c4195f", "#3a6ea5", "#8a4b26", "#6c7d5e", "#5b4a8a"];

// Leaflet 的提示框字串會當 HTML 放進頁面；景點名稱來自 PDF，用純文字節點比較安全。
function textNode(text: string) {
  const span = document.createElement("span");
  span.textContent = text;
  return span;
}

export function TripRouteMap({ days }: { days: RouteMapDay[] }) {
  const element = useRef<HTMLDivElement>(null);
  const map = useRef<LeafletMap | null>(null);
  const layer = useRef<LayerGroup | null>(null);
  const [day, setDay] = useState<number | "all">(() => {
    // 預設打開第一個畫得出車程路線的日子；都沒有就找有兩個以上景點的日子（飛行日只有兩個機場，看不出路線）。
    const withRoute = days.findIndex((item) => item.legs.some((leg) => leg.mode === "drive" && leg.path.length));
    const first = withRoute >= 0 ? withRoute : days.findIndex((item) => item.stops.filter((stop) => stop.point && stop.kind === "sight").length >= 2);
    return first >= 0 ? first : "all";
  });
  const modes = new Set(days.flatMap((item) => item.legs.filter((leg) => leg.path.length || leg.mode === "flight").map((leg) => leg.mode)));

  const [leaflet, setLeaflet] = useState<typeof import("leaflet") | null>(null);

  useEffect(() => {
    let cancelled = false;
    void import("leaflet").then((L) => {
      if (cancelled || !element.current || map.current) return;
      map.current = L.map(element.current, { scrollWheelZoom: false, zoomControl: true, attributionControl: true });
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 18,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>・路線 <a href="https://project-osrm.org/">OSRM</a>',
      }).addTo(map.current);
      layer.current = L.layerGroup().addTo(map.current);
      setLeaflet(L);
    });
    return () => {
      cancelled = true;
      map.current?.remove();
      map.current = null;
    };
  }, []);

  // 換天數就重畫路線與標記。
  useEffect(() => {
    const L = leaflet;
    if (!L || !map.current || !layer.current) return;
    layer.current.clearLayers();
    // 視野只框景點與地面路線；去回程的機場在另一個國家，一起框會把景點縮成一團。
    const bounds: [number, number][] = [];
    const fallback: [number, number][] = [];
    const shown = days.map((item, index) => ({ item, index })).filter(({ index }) => day === "all" || index === day);
    for (const { item, index } of shown) {
      item.legs.forEach((leg, legIndex) => {
        const from = item.stops[legIndex]?.point;
        const to = item.stops[legIndex + 1]?.point;
        const path: [number, number][] = leg.path.length ? leg.path : leg.mode === "flight" && from && to ? [[from.lat, from.lng], [to.lat, to.lng]] : [];
        if (!path.length) return;
        if (leg.mode === "drive") bounds.push(...path);
        else fallback.push(...path);
        const style = modeStyle[leg.mode];
        L.polyline(path, {
          color: day === "all" && leg.mode === "drive" ? dayColors[index % dayColors.length] : style.color,
          weight: 4,
          opacity: 0.85,
          dashArray: style.dashArray,
        }).addTo(layer.current!);
      });
      let order = 0;
      item.stops.forEach((stop) => {
        if (!stop.point) return;
        order += 1;
        const label = day === "all" ? `D${index + 1}` : String(order);
        L.marker([stop.point.lat, stop.point.lng], {
          icon: L.divIcon({ className: `trip-map-pin is-${stop.kind}`, html: `<span>${label}</span>`, iconSize: [26, 26], iconAnchor: [13, 13] }),
          title: stop.name,
        })
          .bindTooltip(textNode(stop.name), { direction: "top", offset: [0, -12] })
          .addTo(layer.current!);
        (stop.kind === "sight" ? bounds : fallback).push([stop.point.lat, stop.point.lng]);
      });
    }
    const frame = bounds.length ? bounds : fallback;
    if (frame.length) map.current.fitBounds(frame, { padding: [36, 36], maxZoom: 13 });
    }, [leaflet, day, days]);

  return (
    <div className="trip-map">
      <div className="trip-map-tabs" role="tablist" aria-label="選擇哪一天">
        <button type="button" role="tab" aria-selected={day === "all"} onClick={() => setDay("all")}>
          全部
        </button>
        {days.map((item, index) =>
          item.stops.some((stop) => stop.point) ? (
            <button key={index} type="button" role="tab" aria-selected={day === index} onClick={() => setDay(index)}>
              D{index + 1}
            </button>
          ) : null,
        )}
      </div>
      <div ref={element} className="trip-map-canvas" />
      <p className="trip-map-legend">
        {[...modes].map((mode) => (
          <span key={mode} className={`is-${mode}`}>
            {modeStyle[mode].label}
          </span>
        ))}
        {day === "all" ? <span>「全部」時每天的車程用不同顏色。</span> : null}
        <span>只標出查得到位置的景點；往返飯店不畫（入住哪間出發前才確定）。</span>
      </p>
    </div>
  );
}
