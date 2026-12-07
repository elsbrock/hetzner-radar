/**
 * Price history.
 *
 * The engine keeps one **day file** per UTC day in R2: every listing seen that
 * day, with the lowest price it had. Day files are the archive.
 *
 * From the last 90 of them it builds the **history**: one entry per listing
 * (its latest observation) plus one price point per listing per day it was
 * seen. The history is stored in KV and published as a dataset, so it is
 * encoded column by column to stay small and quick to parse.
 */

import type { Listing } from "./listing";
import { applyView, NET_PRICE, type PriceView } from "./pricing";

export const DAY_FILE_VERSION = 1;
export const HISTORY_VERSION = 1;
export const HISTORY_KEY = "history:90d";
export const HISTORY_WINDOW_DAYS = 90;

export function dayFileKey(day: string): string {
  return `history/days/${day}.json`;
}

/** The UTC calendar day of a timestamp, as YYYY-MM-DD. */
export function utcDay(at: Date | string | number): string {
  return new Date(at).toISOString().slice(0, 10);
}

/** The UTC day `n` days before `day`. */
export function daysBefore(day: string, n: number): string {
  const t = Date.parse(`${day}T00:00:00Z`) - n * 86_400_000;
  return utcDay(t);
}

export interface DayFile {
  version: typeof DAY_FILE_VERSION;
  day: string;
  updated_at: string;
  /** Latest observation of each listing that day, `price` lowered to the day's minimum. */
  listings: Listing[];
}

export function parseDayFile(value: unknown): DayFile | null {
  if (!value || typeof value !== "object") return null;
  const d = value as Partial<DayFile>;
  if (
    d.version !== DAY_FILE_VERSION ||
    typeof d.day !== "string" ||
    !Array.isArray(d.listings)
  )
    return null;
  return d as DayFile;
}

/** Adds one import's listings to a day file, keeping each listing's lowest price. */
export function foldIntoDay(
  existing: DayFile | null,
  day: string,
  listings: Listing[],
  now: string,
): DayFile {
  const byId = new Map<number, Listing>();
  for (const l of existing?.listings ?? []) byId.set(l.id, l);
  for (const l of listings) {
    const prev = byId.get(l.id);
    byId.set(l.id, prev && prev.price < l.price ? { ...l, price: prev.price } : l);
  }
  return {
    version: DAY_FILE_VERSION,
    day,
    updated_at: now,
    listings: [...byId.values()],
  };
}

export interface History {
  generated_at: string;
  /** Ascending UTC days covered. */
  days: string[];
  /** One per listing id: its latest observation. */
  listings: Listing[];
  /** Parallel arrays, one entry per (listing, day): lowest net price that day. */
  points: { listing: number[]; day: number[]; price: number[] };
}

export type HistoryState = "available" | "unavailable";

/** Builds the history from day files (any order); keeps the newest `windowDays`. */
export function buildHistory(
  dayFiles: DayFile[],
  generatedAt: string,
  windowDays: number = HISTORY_WINDOW_DAYS,
): History {
  const files = [...dayFiles]
    .sort((a, b) => a.day.localeCompare(b.day))
    .slice(-windowDays);
  const listings: Listing[] = [];
  const indexById = new Map<number, number>();
  const points = { listing: [] as number[], day: [] as number[], price: [] as number[] };

  files.forEach((file, dayIndex) => {
    for (const l of file.listings) {
      let i = indexById.get(l.id);
      if (i === undefined) {
        i = listings.length;
        indexById.set(l.id, i);
        listings.push(l);
      } else {
        listings[i] = l; // later days carry the newer observation
      }
      points.listing.push(i);
      points.day.push(dayIndex);
      points.price.push(l.price);
    }
  });

  return {
    generated_at: generatedAt,
    days: files.map((f) => f.day),
    listings,
    points,
  };
}

/* ------------------------------------------------------------ encoding */

type Column = { values: unknown[] } | { dict: unknown[]; index: number[] };

export interface EncodedHistory {
  version: typeof HISTORY_VERSION;
  generated_at: string;
  days: string[];
  listing_count: number;
  /** One column per Listing field; repeated values are dictionary-encoded. */
  listings: Record<string, Column>;
  points: History["points"];
}

function encodeColumn(values: unknown[]): Column {
  if (values.every((v) => typeof v === "number")) return { values };
  const dict: unknown[] = [];
  const seen = new Map<string, number>();
  const index: number[] = [];
  for (const v of values) {
    const key = JSON.stringify(v);
    let i = seen.get(key);
    if (i === undefined) {
      i = dict.length;
      dict.push(v);
      seen.set(key, i);
    }
    index.push(i);
  }
  return { dict, index };
}

function decodeColumn(column: Column): unknown[] {
  if ("values" in column) return column.values;
  return column.index.map((i) => column.dict[i]);
}

export function encodeHistory(history: History): EncodedHistory {
  const fields = new Set<string>();
  for (const l of history.listings) for (const k of Object.keys(l)) fields.add(k);
  const listings: Record<string, Column> = {};
  for (const field of fields) {
    listings[field] = encodeColumn(
      history.listings.map((l) => (l as unknown as Record<string, unknown>)[field] ?? null),
    );
  }
  return {
    version: HISTORY_VERSION,
    generated_at: history.generated_at,
    days: history.days,
    listing_count: history.listings.length,
    listings,
    points: history.points,
  };
}

/** Decodes a stored history; returns null for anything this version cannot read. */
export function decodeHistory(value: unknown): History | null {
  if (!value || typeof value !== "object") return null;
  const e = value as Partial<EncodedHistory>;
  if (
    e.version !== HISTORY_VERSION ||
    !Array.isArray(e.days) ||
    !e.listings ||
    !e.points ||
    typeof e.listing_count !== "number"
  )
    return null;

  const columns = Object.entries(e.listings).map(
    ([field, column]) => [field, decodeColumn(column)] as const,
  );
  const listings: Listing[] = [];
  for (let i = 0; i < e.listing_count; i++) {
    const l: Record<string, unknown> = {};
    for (const [field, values] of columns) l[field] = values[i];
    listings.push(l as unknown as Listing);
  }
  return {
    generated_at: e.generated_at ?? "",
    days: e.days,
    listings,
    points: e.points,
  };
}

/* ------------------------------------------------------------ queries */

export interface DailyPrice {
  day: string;
  /** Listings matching that day. */
  count: number;
  min: number;
  median: number;
}

function median(sorted: number[]): number {
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/**
 * Per day, the lowest and median price among listings that `include` accepts.
 * Days with no matching listing are omitted — a gap, not a zero.
 */
export function dailyPrices(
  history: History,
  include: (listing: Listing) => boolean,
  view: PriceView = NET_PRICE,
): DailyPrice[] {
  const accepted = history.listings.map(include);
  const perDay: number[][] = history.days.map(() => []);
  const { listing, day, price } = history.points;
  for (let i = 0; i < listing.length; i++) {
    const l = listing[i];
    if (!accepted[l]) continue;
    perDay[day[i]].push(applyView(price[i], history.listings[l].ipv4_price, view));
  }
  const out: DailyPrice[] = [];
  perDay.forEach((prices, i) => {
    if (prices.length === 0) return;
    prices.sort((a, b) => a - b);
    out.push({
      day: history.days[i],
      count: prices.length,
      min: prices[0],
      median: median(prices),
    });
  });
  return out;
}

/** One listing's lowest price per day it was seen. */
export function listingPrices(
  history: History,
  id: number,
  view: PriceView = NET_PRICE,
): { day: string; price: number }[] {
  const index = history.listings.findIndex((l) => l.id === id);
  if (index < 0) return [];
  const ipv4 = history.listings[index].ipv4_price;
  const out: { day: string; price: number }[] = [];
  const { listing, day, price } = history.points;
  for (let i = 0; i < listing.length; i++) {
    if (listing[i] === index)
      out.push({ day: history.days[day[i]], price: applyView(price[i], ipv4, view) });
  }
  return out;
}
