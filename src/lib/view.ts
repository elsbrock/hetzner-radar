import type { PriceView } from '@server-radar/core';

/** The price view from `?vat=19&ipv4=1`; net without IPv4 when absent. */
export function viewFromQuery(params: URLSearchParams): PriceView {
	const vat = Number(params.get('vat') ?? 0);
	return {
		vatRate: Number.isFinite(vat) && vat >= 0 && vat < 100 ? vat : 0,
		includeIpv4: params.get('ipv4') === '1'
	};
}

/** The query string for a price view, the inverse of viewFromQuery. */
export function viewQuery(view: PriceView): string {
	return `vat=${view.vatRate}&ipv4=${view.includeIpv4 ? 1 : 0}`;
}
