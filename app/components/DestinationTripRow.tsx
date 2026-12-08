import Link from "next/link";
import type { Trip } from "@/lib/site-content";
import { nextDepartureLabel } from "@/lib/trip-filters";
import { formatPrice, tripPath } from "@/lib/trip-values";

// 目的地頁與地區頁共用的行程列：天數、名稱、地區與下一個團期、團費、兩個按鈕。
export function DestinationTripRow({ trip }: { trip: Trip }) {
  return (
    <article className="board-row">
      <div className="board-date">{trip.days}</div>
      <div className="board-trip">
        <h3><Link href={tripPath(trip)}>{trip.title}</Link></h3>
        <p>
          <span>{trip.region}</span>
          <span>{nextDepartureLabel(trip)}</span>
        </p>
      </div>
      <div className="board-price">
        {/洽詢/.test(trip.price) || !trip.price ? (
          <span className="board-price-ask">價格洽詢</span>
        ) : (
          <strong>{formatPrice(trip.price, true)}</strong>
        )}
      </div>
      <div className="board-actions">
        <Link className="board-link primary" href={tripPath(trip)} aria-label={`查看${trip.title}行程內容`}>
          看看這趟旅行怎麼玩
        </Link>
        <Link className="board-link" href={`/contact?trip=${encodeURIComponent(trip.id)}`} aria-label={`詢問${trip.title}`}>
          詢問報價
        </Link>
      </div>
    </article>
  );
}
