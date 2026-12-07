import { browser } from '$app/environment';
import type { PriceView } from '@server-radar/core';
import { formatPrice, type Currency } from './format';
import { DEFAULT_VAT_COUNTRY, VAT_RATES, vatRate } from './vat';

/**
 * Per-browser preferences, persisted in localStorage under `sr-settings`
 * (the same key, `vatSelection` and `currencySelection` shapes v1 used, so
 * returning visitors keep their choices). app.html reads `theme` before first
 * paint.
 */
export type Theme = 'system' | 'light' | 'dark';

interface Stored {
	theme?: Theme;
	vatSelection?: { countryCode: string };
	currencySelection?: { code: string };
	includeIpv4?: boolean;
	[key: string]: unknown;
}

const KEY = 'sr-settings';

function read(): Stored {
	if (!browser) return {};
	try {
		const value = JSON.parse(localStorage.getItem(KEY) ?? '{}');
		return value && typeof value === 'object' ? value : {};
	} catch {
		return {};
	}
}

class Prefs {
	theme: Theme = $state('system');
	vatCountry: string = $state(DEFAULT_VAT_COUNTRY);
	currency: Currency = $state('EUR');
	includeIpv4: boolean = $state(true);

	constructor() {
		const stored = read();
		if (stored.theme === 'light' || stored.theme === 'dark') this.theme = stored.theme;
		const country = stored.vatSelection?.countryCode;
		if (country && country in VAT_RATES) this.vatCountry = country;
		if (stored.currencySelection?.code === 'USD') this.currency = 'USD';
		if (typeof stored.includeIpv4 === 'boolean') this.includeIpv4 = stored.includeIpv4;
	}

	/** A euro amount in the visitor's currency. Apply `view` first for VAT and IPv4. */
	price(eur: number, whole = false): string {
		return formatPrice(eur, this.currency, whole);
	}

	/** How prices are shown everywhere: the visitor's VAT, IPv4 included or not. */
	get view(): PriceView {
		return { vatRate: vatRate(this.vatCountry), includeIpv4: this.includeIpv4 };
	}

	get vatLabel(): string {
		return this.vatCountry === 'NET'
			? 'excl. VAT'
			: `incl. ${Math.round(vatRate(this.vatCountry) * 1000) / 10}% VAT`;
	}

	save() {
		if (!browser) return;
		const stored = read();
		stored.theme = this.theme;
		stored.vatSelection = { countryCode: this.vatCountry };
		stored.currencySelection = { code: this.currency };
		stored.includeIpv4 = this.includeIpv4;
		localStorage.setItem(KEY, JSON.stringify(stored));
		applyTheme(this.theme);
	}
}

export function applyTheme(theme: Theme) {
	if (!browser) return;
	if (theme === 'system') document.documentElement.removeAttribute('data-theme');
	else document.documentElement.dataset.theme = theme;
}

export const prefs = new Prefs();
