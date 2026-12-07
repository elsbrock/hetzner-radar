/**
 * Prices as people compare them: optionally with the IPv4 address and VAT.
 * Listing prices are always stored net of VAT and without IPv4.
 */

import type { Listing } from "./listing";

export interface PriceView {
  /** VAT rate in percent, e.g. 19. Zero for net prices. */
  vatRate: number;
  /** Add the monthly IPv4 cost to the server price. */
  includeIpv4: boolean;
}

export const NET_PRICE: PriceView = { vatRate: 0, includeIpv4: false };

function roundCents(value: number): number {
  return Math.round(value * 100) / 100;
}

/** Monthly price of a listing under a price view, in EUR, rounded to cents. */
export function monthlyPrice(
  listing: Pick<Listing, "price" | "ipv4_price">,
  view: PriceView,
): number {
  const base = listing.price + (view.includeIpv4 ? listing.ipv4_price : 0);
  return roundCents(base * (1 + view.vatRate / 100));
}

/** A bare net price under a price view (for history points, which carry no IPv4 price). */
export function applyView(
  netPrice: number,
  ipv4Price: number,
  view: PriceView,
): number {
  return monthlyPrice({ price: netPrice, ipv4_price: ipv4Price }, view);
}

/** The price fields a stored alert carries. */
export interface AlertPriceRule {
  /** Target monthly price, EUR, in the alert's own price view. */
  price: number;
  /** VAT rate in percent. */
  vat_rate: number;
  includes_ipv4_cost: boolean | number;
}

/**
 * Whether a listing's price meets an alert's target. The listing price is
 * brought into the alert's price view (VAT, IPv4) before comparing.
 */
export function meetsTarget(
  alert: AlertPriceRule,
  listing: Pick<Listing, "price" | "ipv4_price">,
): boolean {
  const price = monthlyPrice(listing, {
    vatRate: alert.vat_rate,
    includeIpv4: Boolean(alert.includes_ipv4_cost),
  });
  return price <= alert.price;
}
