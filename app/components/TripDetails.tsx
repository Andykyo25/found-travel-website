import type { Trip } from "@/lib/site-content";
import { listLines, type ResolvedItinerary } from "@/lib/trip-itinerary";
import {
  dayDriveSummary,
  dayRoute,
  formatMinutes,
  parseMeals,
  visitKind,
  visitLabel,
  type DayRoute,
  type RouteLeg,
  type StopKind,
  type TripRouteGeo,
} from "@/lib/trip-route";
import { TripRouteMapLoader } from "./TripRouteMapLoader";

function SectionHead({ eyebrow, title, lede }: { eyebrow: string; title: string; lede?: string }) {
  return (
    <div className="trip-plans-intro">
      <p className="eyebrow">
        <span />
        {eyebrow}
      </p>
      <h2>{title}</h2>
      {lede ? <p>{lede}</p> : null}
    </div>
  );
}

function itineraryNote({ source, planLabel }: ResolvedItinerary) {
  if (source !== "pdf") return "實際航班時間與景點順序，以出發前說明會資料為準。";
  const plan = planLabel ? `「${planLabel}」版本` : "";
  return `內容自動整理自${plan}行程 PDF，實際航班、景點順序與住宿以 PDF 及出發前說明會資料為準。`;
}

type IconName = "plane" | "bed" | "pin" | "car" | "meal";

// 線條小圖示，顏色跟著文字走；不用 emoji，各平台顯示一致。
function Icon({ name }: { name: IconName }) {
  const paths: Record<IconName, string> = {
    plane: "M3 13.5 21 7l-2.5 3.5L21 17l-18-6.5 4 1.5 3-4.5 2 .7-1.6 5.3",
    bed: "M3 18V7m0 7h18v4m0-4v-2a3 3 0 0 0-3-3h-7v5M7 11.5a1.5 1.5 0 1 0 0-.01",
    pin: "M12 21s-6.5-6.2-6.5-11a6.5 6.5 0 0 1 13 0C18.5 14.8 12 21 12 21Zm0-8.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z",
    car: "M4 16.5V12l2-5h12l2 5v4.5M4 16.5h16M4 16.5V19m16-2.5V19M7.5 13.5h.01m9 0h.01",
    meal: "M7 3v8m-2.5-8v5a2.5 2.5 0 0 0 5 0V3M7 11v10m10-18c-2 0-3.5 2.5-3.5 6s1.5 4 3.5 4m0-10v18",
  };
  return (
    <svg className="trip-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d={paths[name]} />
    </svg>
  );
}

const stopIcon: Record<StopKind, IconName> = { airport: "plane", hotel: "bed", sight: "pin" };

/** 標題太長是文字牆的主因：有路線時，標題只留當天的重點景點。 */
function dayHeadline(route: DayRoute, fallback: string) {
  if (!route.stops.length) return fallback;
  const sights = route.stops.filter((stop) => stop.kind === "sight").map((stop) => stop.name);
  return sights.length ? sights.join("・") : route.stops.map((stop) => stop.name).join(" → ");
}

function legText(leg: RouteLeg) {
  if (leg.mode === "flight") return "飛行";
  return leg.minutes !== null ? `車程約 ${formatMinutes(leg.minutes)}` : "";
}

function DayTimeline({ route }: { route: DayRoute }) {
  return (
    <ol className="trip-route" aria-label="當天路線">
      {route.stops.map((stop, index) => {
        const leg = route.legs[index];
        const text = leg ? legText(leg) : "";
        return (
          <li key={index} className={`trip-route-stop is-${stop.kind}`}>
            <span className="trip-route-dot">
              <Icon name={stopIcon[stop.kind]} />
            </span>
            <span className="trip-route-name">
              {stop.name}
              {stop.visit ? <em className={`trip-visit is-${stop.visit}`}>{visitLabel[stop.visit]}</em> : null}
              {/* 備註只有「含門票」「車覽」這類字時，標籤已經說了，不重複。 */}
              {stop.note && !(stop.visit && visitKind(stop.note) === stop.visit && stop.note.length <= 6) ? <small>{stop.note}</small> : null}
            </span>
            {leg ? (
              <span className={`trip-route-leg is-${leg.mode}${text ? "" : " is-empty"}`}>
                {text ? (
                  <>
                    <Icon name={leg.mode === "flight" ? "plane" : "car"} />
                    {text}
                  </>
                ) : null}
              </span>
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}

function DayMeals({ meals }: { meals: string }) {
  const slots = parseMeals(meals);
  if (!slots.length) return <p className="trip-day-meals-raw">{meals}</p>;
  return (
    <ul className="trip-meals">
      {slots.map((slot) => (
        <li key={slot.label} className={slot.included ? "" : "is-off"}>
          <b>{slot.label}</b>
          <span>{slot.text}</span>
        </li>
      ))}
    </ul>
  );
}

/** 當天車程合計。只在每段都查得到，或只缺往返飯店時顯示；缺景點之間的段落就不顯示，避免少報。 */
function driveTotal(route: DayRoute) {
  const summary = dayDriveSummary(route);
  if (!summary || (!summary.complete && !summary.hotelOnlyMissing)) return null;
  return { minutes: summary.minutes, note: summary.complete ? "" : "不含往返飯店" };
}

function DriveTag({ route }: { route: DayRoute }) {
  const total = driveTotal(route);
  if (!total) return route.legs.some((leg) => leg.mode === "flight") ? <span className="trip-pace is-flight">飛行日</span> : null;
  return (
    <span className="trip-pace">
      本日車程約 {formatMinutes(total.minutes)}
      {total.note ? `（${total.note}）` : ""}
    </span>
  );
}

/** 每天坐車多久的總覽：一眼看出哪幾天比較趕，解決「走馬看花」的疑慮。 */
function DriveOverview({ routes }: { routes: DayRoute[] }) {
  const totals = routes.map(driveTotal);
  const known = totals.filter((total) => total !== null);
  if (!known.length) return null;
  const longest = Math.max(...known.map((total) => total.minutes), 180);
  const hasHotelGap = known.some((total) => total.note);
  return (
    <div className="trip-pace-overview">
      <div className="trip-pace-head">
        <h3>每天坐車多久？</h3>
        <p>
          依地圖路線自動估算的開車時間，不含塞車與休息站停留{hasHotelGap ? "；標「＊」的日子不含往返飯店的路程（實際入住飯店出發前才確定）" : ""}。
          查不到的日子不顯示。
        </p>
      </div>
      <ol className="trip-pace-bars">
        {routes.map((route, index) => {
          const total = totals[index];
          const flightDay = route.legs.some((leg) => leg.mode === "flight");
          return (
            <li key={index} className={total ? "" : "is-empty"}>
              <span className="trip-pace-day">D{index + 1}</span>
              <span className="trip-pace-track">
                {total ? <span style={{ width: `${Math.max(4, (total.minutes / longest) * 100)}%` }} /> : null}
              </span>
              <span className="trip-pace-value">
                {total ? `${formatMinutes(total.minutes)}${total.note ? "＊" : ""}` : flightDay ? "飛行日" : "—"}
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/** 每日行程與費用說明：放在方案與團期之前，旅客先看內容再選日期。 */
export function TripItinerary({
  itinerary,
  routeGeo,
  mapSource,
}: {
  itinerary: ResolvedItinerary;
  routeGeo?: TripRouteGeo | null;
  /** 地圖資料的網址；有座標時才給，地圖捲到才載入。 */
  mapSource?: string;
}) {
  const { days, includes, excludes, source } = itinerary;
  if (days.length === 0 && includes.length === 0 && excludes.length === 0) return null;
  const routes = days.map((day, index) => dayRoute(day, routeGeo?.days[index]));
  const mappable = routes.some((route) => route.stops.filter((stop) => stop.point).length >= 2);

  return (
    <>
      {days.length > 0 ? (
        <section className="trip-plans-section trip-itinerary" id="itinerary">
          <SectionHead eyebrow="ITINERARY" title={`每日行程・${days.length} 天`} lede={itineraryNote(itinerary)} />
          <DriveOverview routes={routes} />
          {mapSource && mappable ? <TripRouteMapLoader source={mapSource} days={days.length} /> : null}
          <ol className="trip-days">
            {days.map((day, index) => {
              const route = routes[index];
              const title = day.title || `第 ${index + 1} 天`;
              return (
                <li key={day.id} className="trip-day">
                  <span className="trip-day-no">
                    DAY <b>{String(index + 1).padStart(2, "0")}</b>
                  </span>
                  <div className="trip-day-body">
                    <div className="trip-day-title">
                      <h3 title={route.stops.length ? title : undefined}>{dayHeadline(route, title)}</h3>
                      <DriveTag route={route} />
                    </div>
                    <div className={route.stops.length ? "trip-day-grid" : undefined}>
                      {route.stops.length ? <DayTimeline route={route} /> : null}
                      <div className="trip-day-side">
                        {day.meals ? (
                          <div className="trip-day-fact">
                            <span className="trip-day-fact-label">
                              <Icon name="meal" />
                              餐食
                            </span>
                            <DayMeals meals={day.meals} />
                          </div>
                        ) : null}
                        {day.hotel ? (
                          <div className="trip-day-fact">
                            <span className="trip-day-fact-label">
                              <Icon name="bed" />
                              住宿
                            </span>
                            <p className="trip-day-hotel">{day.hotel}</p>
                          </div>
                        ) : null}
                      </div>
                    </div>
                    {day.description && source === "pdf" ? (
                      // PDF 的景點介紹很長，預設收起來；收起來的文字搜尋引擎一樣讀得到。
                      <details className="trip-day-more">
                        <summary>景點介紹</summary>
                        {day.description.split("\n").map((paragraph, at) => (
                          <p key={at}>{paragraph}</p>
                        ))}
                      </details>
                    ) : day.description ? (
                      <p>{day.description}</p>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ol>
        </section>
      ) : null}

      {includes.length > 0 || excludes.length > 0 ? (
        <section className="trip-plans-section trip-costs" id="costs">
          <SectionHead eyebrow="WHAT'S INCLUDED" title="費用說明" />
          <div className="trip-cost-grid">
            {includes.length > 0 ? (
              <div>
                <h3>費用包含</h3>
                <ul>
                  {includes.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </div>
            ) : null}
            {excludes.length > 0 ? (
              <div className="is-excluded">
                <h3>費用不含</h3>
                <ul>
                  {excludes.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
        </section>
      ) : null}
    </>
  );
}

/** 注意事項與常見問題：放在團期之後。 */
export function TripNotes({ trip }: { trip: Pick<Trip, "notes" | "faqs"> }) {
  const notes = listLines(trip.notes);
  const faqs = trip.faqs ?? [];
  if (notes.length === 0 && faqs.length === 0) return null;

  return (
    <>
      {notes.length > 0 ? (
        <section className="trip-departures-section trip-notes" id="notes">
          <SectionHead eyebrow="GOOD TO KNOW" title="注意事項" />
          <ul>
            {notes.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </section>
      ) : null}

      {faqs.length > 0 ? (
        <section className="trip-departures-section trip-faq" id="faq">
          <SectionHead eyebrow="FAQ" title="常見問題" />
          <div className="trip-faq-list">
            {faqs.map((faq) => (
              <details key={faq.id}>
                <summary>{faq.question}</summary>
                <p>{faq.answer}</p>
              </details>
            ))}
          </div>
        </section>
      ) : null}
    </>
  );
}
