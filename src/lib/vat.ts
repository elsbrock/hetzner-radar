/**
 * Standard VAT rates for the countries Hetzner sells to with VAT.
 * EU: https://europa.eu/youreurope/business/taxation/vat/vat-rules-rates/index_en.htm
 * EFTA and UK: https://taxsummaries.pwc.com/
 */
export const VAT_RATES: Record<string, { name: string; rate: number }> = {
	NET: { name: 'No VAT (net)', rate: 0 },
	AT: { name: 'Austria', rate: 0.2 },
	BE: { name: 'Belgium', rate: 0.21 },
	BG: { name: 'Bulgaria', rate: 0.2 },
	CH: { name: 'Switzerland', rate: 0.081 },
	HR: { name: 'Croatia', rate: 0.25 },
	CY: { name: 'Cyprus', rate: 0.19 },
	CZ: { name: 'Czech Republic', rate: 0.21 },
	DK: { name: 'Denmark', rate: 0.25 },
	EE: { name: 'Estonia', rate: 0.22 },
	FI: { name: 'Finland', rate: 0.255 },
	FR: { name: 'France', rate: 0.2 },
	DE: { name: 'Germany', rate: 0.19 },
	GR: { name: 'Greece', rate: 0.24 },
	HU: { name: 'Hungary', rate: 0.27 },
	IS: { name: 'Iceland', rate: 0.24 },
	IE: { name: 'Ireland', rate: 0.23 },
	IT: { name: 'Italy', rate: 0.22 },
	LV: { name: 'Latvia', rate: 0.21 },
	LI: { name: 'Liechtenstein', rate: 0.081 },
	LT: { name: 'Lithuania', rate: 0.21 },
	LU: { name: 'Luxembourg', rate: 0.17 },
	MT: { name: 'Malta', rate: 0.18 },
	NL: { name: 'Netherlands', rate: 0.21 },
	NO: { name: 'Norway', rate: 0.25 },
	PL: { name: 'Poland', rate: 0.23 },
	PT: { name: 'Portugal', rate: 0.23 },
	RO: { name: 'Romania', rate: 0.19 },
	SK: { name: 'Slovakia', rate: 0.2 },
	SI: { name: 'Slovenia', rate: 0.22 },
	ES: { name: 'Spain', rate: 0.21 },
	SE: { name: 'Sweden', rate: 0.25 },
	GB: { name: 'United Kingdom', rate: 0.2 }
};

export const DEFAULT_VAT_COUNTRY = 'DE';

export function vatRate(country: string): number {
	return VAT_RATES[country]?.rate ?? VAT_RATES[DEFAULT_VAT_COUNTRY].rate;
}

/** VAT in percent, the unit PriceView and stored alerts use: "DE" → 19. */
export function vatPercent(country: string): number {
	return Math.round(vatRate(country) * 1000) / 10;
}

export const VAT_OPTIONS = Object.entries(VAT_RATES)
	.map(([code, { name, rate }]) => ({
		value: code,
		label: code === 'NET' ? name : `${name} · ${Math.round(rate * 1000) / 10}%`
	}))
	.sort((a, b) =>
		a.value === 'NET' ? -1 : b.value === 'NET' ? 1 : a.label.localeCompare(b.label)
	);
