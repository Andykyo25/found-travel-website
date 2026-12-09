import type { Trip } from "@/lib/site-content";
import { listLines, type ResolvedItinerary } from "@/lib/trip-itinerary";
import {
  dayDriveTotal,
  dayPace,
  dayRoute,
  formatMinutes,
  paceLabel,
  parseMeals,
  type DayRoute,
  type RouteLeg,
  type StopKind,
  type TripDriveMinutes,
} from "@/lib/trip-route";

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
  if (!leg.minutes) return leg.mode === "flight" ? "飛行" : "";
  return `${leg.mode === "flight" ? "飛行" : "車程"}約 ${formatMinutes(leg.minutes)}`;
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
              {stop.note ? <small>{stop.note}</small> : null}
            </span>
            {leg ? (
              <span className={`trip-route-leg is-${leg.mode}${leg.minutes ? "" : " is-empty"}`}>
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

function PaceTag({ route }: { route: DayRoute }) {
  const pace = dayPace(route);
  if (pace === "unknown") return null;
  const total = dayDriveTotal(route);
  return (
    <span className={`trip-pace is-${pace}`}>
      {pace === "flight" ? paceLabel.flight : `車程約 ${formatMinutes(total ?? 0)}・${paceLabel[pace]}`}
    </span>
  );
}

/** 每天坐車多久的總覽：一眼看出哪幾天比較趕，解決「走馬看花」的疑慮。 */
function PaceOverview({ routes }: { routes: DayRoute[] }) {
  const totals = routes.map((route) => (dayPace(route) === "flight" ? null : dayDriveTotal(route)));
  const known = totals.filter((total): total is number => total !== null);
  if (!known.length) return null;
  const longest = Math.max(...known, 240);
  const average = Math.round(known.reduce((sum, total) => sum + total, 0) / known.length);
  return (
    <div className="trip-pace-overview">
      <div className="trip-pace-head">
        <h3>每天坐車多久？</h3>
        <p>
          有車程的日子平均每天約 <b>{formatMinutes(average)}</b>。時間為依過往帶團經驗預估的實際行車時間，會依路況、天候與休息站停留調整。
        </p>
      </div>
      <ol className="trip-pace-bars">
        {routes.map((route, index) => {
          const pace = dayPace(route);
          const total = totals[index];
          return (
            <li key={index} className={`is-${pace}`}>
              <span className="trip-pace-day">D{index + 1}</span>
              <span className="trip-pace-track">
                {total !== null ? <span style={{ width: `${Math.max(4, (total / longest) * 100)}%` }} /> : null}
              </span>
              <span className="trip-pace-value">
                {pace === "flight" ? "飛行日" : total !== null ? formatMinutes(total) : "—"}
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/** 每日行程與費用說明：放在方案與團期之前，旅客先看內容再選日期。 */
export function TripItinerary({ itinerary, driveMinutes }: { itinerary: ResolvedItinerary; driveMinutes?: TripDriveMinutes }) {
  const { days, includes, excludes, source } = itinerary;
  if (days.length === 0 && includes.length === 0 && excludes.length === 0) return null;
  const routes = days.map((day, index) => dayRoute(day, driveMinutes?.[String(index + 1)]));

  return (
    <>
      {days.length > 0 ? (
        <section className="trip-plans-section trip-itinerary" id="itinerary">
          <SectionHead eyebrow="ITINERARY" title={`每日行程・${days.length} 天`} lede={itineraryNote(itinerary)} />
          <PaceOverview routes={routes} />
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
                      <PaceTag route={route} />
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
