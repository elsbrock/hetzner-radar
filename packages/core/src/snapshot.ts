/**
 * The snapshot: every listing currently offered, written to KV by the engine
 * after each import and read by the app and MCP.
 */

import type { Listing } from "./listing";

export const SNAPSHOT_VERSION = 2;
export const SNAPSHOT_KEY = "snapshot:v2";

/** A snapshot older than this is shown as stale. Imports run every 5 minutes. */
export const SNAPSHOT_STALE_AFTER_MS = 30 * 60 * 1000;

export interface Snapshot {
  version: typeof SNAPSHOT_VERSION;
  /** When the engine built it (ISO 8601). */
  generated_at: string;
  listings: Listing[];
}

export type SnapshotState = "fresh" | "stale" | "unavailable";

/** Validates the envelope; returns null for anything this version cannot read. */
export function parseSnapshot(value: unknown): Snapshot | null {
  if (!value || typeof value !== "object") return null;
  const s = value as Partial<Snapshot>;
  if (
    s.version !== SNAPSHOT_VERSION ||
    typeof s.generated_at !== "string" ||
    !Array.isArray(s.listings)
  ) {
    return null;
  }
  return s as Snapshot;
}

export function snapshotState(
  snapshot: Snapshot | null,
  now: number = Date.now(),
): SnapshotState {
  if (!snapshot) return "unavailable";
  const age = now - Date.parse(snapshot.generated_at);
  return age > SNAPSHOT_STALE_AFTER_MS ? "stale" : "fresh";
}
