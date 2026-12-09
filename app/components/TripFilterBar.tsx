"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  budgetBuckets,
  tripFilterHref,
  withTripRegion,
  type MonthOption,
  type TripFilters,
} from "@/lib/trip-filters";

function CalendarIcon() {
  return (
    <svg viewBox="0 0 18 18" aria-hidden="true" focusable="false">
      <rect
        x="2.4"
        y="3.8"
        width="13.2"
        height="11.8"
        rx="2.2"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.4"
      />
      <path
        d="M2.4 7.4h13.2M6.3 2.4v2.8M11.7 2.4v2.8"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
    </svg>
  );
}

function WalletIcon() {
  return (
    <svg viewBox="0 0 18 18" aria-hidden="true" focusable="false">
      <rect
        x="2.2"
        y="4.4"
        width="13.6"
        height="10.2"
        rx="2.4"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.4"
      />
      <path
        d="M2.2 7.8h9.4"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
      <circle cx="12.6" cy="11" r="1.1" fill="currentColor" />
    </svg>
  );
}

export function TripFilterBar({
  months,
  regions = [],
  regionMap = {},
  filters,
  tone = "light",
}: {
  months: MonthOption[];
  regions?: string[];
  regionMap?: Record<string, string[]>;
  filters: TripFilters;
  tone?: "light" | "on-image";
}) {
  const router = useRouter();
  const [region, setRegion] = useState(filters.region ?? "");
  const [month, setMonth] = useState(filters.month);
  const [budget, setBudget] = useState(filters.budget);
  const [keyword, setKeyword] = useState(filters.keyword ?? "");
  // 選了分類頁籤時，下拉先列該分類的目的地；選其他目的地，送出時分類會跟著換。
  const category = filters.category;
  const inCategory = category
    ? regions.filter((item) => (regionMap[item] ?? []).includes(category))
    : [];
  const otherRegions = category
    ? regions.filter((item) => !inCategory.includes(item))
    : regions;

  return (
    <form
      className={`trip-filter-bar fh-filter${tone === "on-image" ? " on-image" : ""}`}
      onSubmit={(event) => {
        event.preventDefault();
        router.push(
          tripFilterHref(
            withTripRegion({ ...filters, month, budget, keyword }, region, regionMap),
          ),
        );
      }}
    >
      <label className="trip-filter-field trip-filter-keyword">
        <svg viewBox="0 0 18 18" aria-hidden="true"><circle cx="7.5" cy="7.5" r="4.8" fill="none" stroke="currentColor" strokeWidth="1.5" /><path d="m11.2 11.2 4 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /></svg>
        <input type="search" aria-label="行程關鍵字" name="q" placeholder="關鍵字：東北、日本…" maxLength={60} value={keyword} onChange={event => setKeyword(event.target.value)} />
      </label>
      {regions.length > 0 ? (
        <label className="trip-filter-field">
          <svg viewBox="0 0 18 18" aria-hidden="true" focusable="false"><path d="M9 1.9c-2.7 0-4.8 2.1-4.8 4.8 0 3.5 4.8 9.4 4.8 9.4s4.8-5.9 4.8-9.4c0-2.7-2.1-4.8-4.8-4.8Z" fill="none" stroke="currentColor" strokeWidth="1.4" /><circle cx="9" cy="6.7" r="1.7" fill="none" stroke="currentColor" strokeWidth="1.4" /></svg>
          <select
            value={region}
            onChange={(e) => setRegion(e.target.value)}
            aria-label="目的地"
          >
            <option value="">目的地</option>
            {inCategory.length > 0 ? (
              <>
                <optgroup label={category}>
                  {inCategory.map((item) => (
                    <option key={item}>{item}</option>
                  ))}
                </optgroup>
                {otherRegions.length > 0 ? (
                  <optgroup label="其他目的地">
                    {otherRegions.map((item) => (
                      <option key={item}>{item}</option>
                    ))}
                  </optgroup>
                ) : null}
              </>
            ) : (
              otherRegions.map((item) => <option key={item}>{item}</option>)
            )}
          </select>
        </label>
      ) : null}
      <label className="trip-filter-field">
        <CalendarIcon />
        <select
          value={month}
          onChange={(event) => setMonth(event.target.value)}
          aria-label="出發月份"
        >
          <option value="">出發月份</option>
          {months.map((option) => (
            <option value={option.id} key={option.id}>
              {option.label}
            </option>
          ))}
        </select>
      </label>

      <span className="trip-filter-divider" aria-hidden="true" />

      <label className="trip-filter-field">
        <WalletIcon />
        <select
          value={budget}
          onChange={(event) => setBudget(event.target.value)}
          aria-label="預算區間"
        >
          <option value="">預算</option>
          {budgetBuckets.map((option) => (
            <option value={option.id} key={option.id}>
              {option.label}
            </option>
          ))}
        </select>
      </label>

      <button className="trip-filter-submit" type="submit">
        搜尋行程
      </button>
    </form>
  );
}
