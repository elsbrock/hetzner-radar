import { describe, expect, it } from "vitest";
import {
  buildHistory,
  dailyPrices,
  daysBefore,
  decodeHistory,
  encodeHistory,
  foldIntoDay,
  listingPrices,
  utcDay,
} from "./history";
import type { Listing } from "./listing";
import { meetsTarget, monthlyPrice } from "./pricing";

function listing(id: number, price: number, over: Partial<Listing> = {}): Listing {
  return {
    id,
    server_type: "auction",
    information: [],
    datacenter: "FSN1-DC1",
    location: "Germany",
    cpu: "AMD Ryzen 5 3600",
    cpu_vendor: "AMD",
    cpu_count: 1,
    cpu_cores: 6,
    cpu_threads: 12,
    cpu_generation: "Zen 2",
    cpu_score: 1613,
    cpu_multicore_score: 6896,
    ram_size: 64,
    is_ecc: false,
    nvme_drives: [512, 512],
    sata_drives: [],
    hdd_drives: [],
    is_highio: false,
    with_inic: false,
    with_hwr: false,
    with_gpu: false,
    with_rps: false,
    traffic: "Unlimited",
    bandwidth: 1000,
    price,
    ipv4_price: 1.7,
    setup_price: 0,
    fixed_price: false,
    next_reduce_at: null,
    seen: "2026-12-01T10:00:00Z",
    ...over,
  };
}

describe("day files", () => {
  it("keep each listing's lowest price of the day", () => {
    let day = foldIntoDay(null, "2026-12-01", [listing(1, 40), listing(2, 50)], "t1");
    day = foldIntoDay(day, "2026-12-01", [listing(1, 38), listing(2, 55)], "t2");
    const byId = new Map(day.listings.map((l) => [l.id, l.price]));
    expect(byId.get(1)).toBe(38);
    expect(byId.get(2)).toBe(50);
    expect(day.updated_at).toBe("t2");
  });

  it("use UTC calendar days", () => {
    expect(utcDay("2026-12-01T23:59:59+00:00")).toBe("2026-12-01");
    expect(utcDay("2026-12-02T00:30:00+02:00")).toBe("2026-12-01");
    expect(daysBefore("2026-03-01", 1)).toBe("2026-02-28");
  });
});

describe("history", () => {
  const days = [
    foldIntoDay(null, "2026-12-02", [listing(1, 38), listing(3, 70, { cpu_vendor: "Intel" })], "t"),
    foldIntoDay(null, "2026-12-01", [listing(1, 40), listing(2, 50)], "t"),
  ];
  const history = buildHistory(days, "now");

  it("orders days and keeps one entry per listing", () => {
    expect(history.days).toEqual(["2026-12-01", "2026-12-02"]);
    expect(history.listings.map((l) => l.id).sort()).toEqual([1, 2, 3]);
    expect(history.points.price).toHaveLength(4);
  });

  it("keeps only the newest window of days", () => {
    expect(buildHistory(days, "now", 1).days).toEqual(["2026-12-02"]);
  });

  it("survives encoding", () => {
    const encoded = JSON.parse(JSON.stringify(encodeHistory(history)));
    expect(decodeHistory(encoded)).toEqual(history);
    expect(decodeHistory({ ...encoded, version: 99 })).toBeNull();
    expect(decodeHistory(null)).toBeNull();
  });

  it("gives daily lowest and median prices for matching listings, skipping empty days", () => {
    const amd = dailyPrices(history, (l) => l.cpu_vendor === "AMD");
    expect(amd).toEqual([
      { day: "2026-12-01", count: 2, min: 40, median: 45 },
      { day: "2026-12-02", count: 1, min: 38, median: 38 },
    ]);
    const intel = dailyPrices(history, (l) => l.cpu_vendor === "Intel");
    expect(intel.map((d) => d.day)).toEqual(["2026-12-02"]);
  });

  it("applies a price view to history points", () => {
    const series = dailyPrices(history, (l) => l.id === 2, { vatRate: 19, includeIpv4: true });
    expect(series[0].min).toBe(61.52); // (50 + 1.70) × 1.19
  });

  it("gives one listing's price per day", () => {
    expect(listingPrices(history, 1)).toEqual([
      { day: "2026-12-01", price: 40 },
      { day: "2026-12-02", price: 38 },
    ]);
    expect(listingPrices(history, 404)).toEqual([]);
  });
});

describe("pricing", () => {
  const l = listing(1, 40);

  it("adds IPv4 and VAT on request", () => {
    expect(monthlyPrice(l, { vatRate: 0, includeIpv4: false })).toBe(40);
    expect(monthlyPrice(l, { vatRate: 0, includeIpv4: true })).toBe(41.7);
    expect(monthlyPrice(l, { vatRate: 19, includeIpv4: true })).toBe(49.62);
  });

  it("meets an alert target in the alert's own price view", () => {
    expect(meetsTarget({ price: 49.62, vat_rate: 19, includes_ipv4_cost: 1 }, l)).toBe(true);
    expect(meetsTarget({ price: 49.61, vat_rate: 19, includes_ipv4_cost: 1 }, l)).toBe(false);
    expect(meetsTarget({ price: 40, vat_rate: 0, includes_ipv4_cost: 0 }, l)).toBe(true);
  });
});
