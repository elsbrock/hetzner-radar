import type { Listing } from '@server-radar/core';

export type Currency = 'EUR' | 'USD';

/**
 * Hetzner bills USD customers from its own USD price list, which sits at a
 * fixed 1.10 to the euro prices; listings are published in euro.
 */
export const USD_PER_EUR = 1.1;

const formatters = new Map<string, Intl.NumberFormat>();
function formatter(currency: Currency, whole: boolean): Intl.NumberFormat {
	const key = `${currency}${whole}`;
	let f = formatters.get(key);
	if (!f) {
		f = new Intl.NumberFormat(currency === 'EUR' ? 'en-IE' : 'en-US', {
			style: 'currency',
			currency,
			minimumFractionDigits: whole ? 0 : 2,
			maximumFractionDigits: whole ? 0 : 2
		});
		formatters.set(key, f);
	}
	return f;
}

/** A euro amount in the chosen currency: "€38.40", "$42.24"; `whole` drops the cents. */
export function formatPrice(eur: number, currency: Currency = 'EUR', whole = false): string {
	return formatter(currency, whole).format(currency === 'USD' ? eur * USD_PER_EUR : eur);
}

/**
 * A price as people type it: "49,5", "€50", "1.000". A separator before three
 * digits groups thousands. Null for anything else, another currency included.
 */
export function parsePrice(text: string, currency: Currency = 'EUR'): number | null {
	const sign = currency === 'USD' ? /^(\$|USD)\s*|\s*(\$|USD)$/gi : /^(€|EUR)\s*|\s*(€|EUR)$/gi;
	const match = /^(\d+|[1-9]\d{0,2}(?:[.,\s'’]\d{3})+)(?:[.,](\d{0,2}))?$/.exec(
		text.trim().replace(sign, '')
	);
	return match && Number(`${match[1].replace(/\D/g, '')}.${match[2] || 0}`);
}

/** Hetzner sizes are decimal: 3840 GB is "3.84 TB". */
export function formatSize(gb: number): string {
	if (gb >= 1000) {
		const tb = gb / 1000;
		return `${Number.isInteger(tb) ? tb : Number(tb.toFixed(2))} TB`;
	}
	return `${gb} GB`;
}

/** "2 × 3.84 TB" for equal drives, "512 GB + 2 × 1 TB" for a mix. */
export function formatDrives(sizes: number[]): string {
	return [...new Set(sizes)]
		.map((size) => {
			const count = sizes.filter((s) => s === size).length;
			return count === 1 ? formatSize(size) : `${count} × ${formatSize(size)}`;
		})
		.join(' + ');
}

/** One line per drive type, e.g. ["2 × 3.84 TB NVMe", "2 × 16 TB HDD"]. */
export function storageLines(listing: Listing): string[] {
	const lines: string[] = [];
	if (listing.nvme_drives.length) lines.push(`${formatDrives(listing.nvme_drives)} NVMe`);
	if (listing.sata_drives.length) lines.push(`${formatDrives(listing.sata_drives)} SATA`);
	if (listing.hdd_drives.length) lines.push(`${formatDrives(listing.hdd_drives)} HDD`);
	return lines;
}

const rtf = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });

/**
 * A date from an ISO string, epoch or Date. Zone-less timestamps, which is how
 * D1/SQLite writes CURRENT_TIMESTAMP ("2026-12-07 10:31:00"), are UTC.
 */
export function toDate(at: string | number | Date): Date {
	if (typeof at === 'string' && /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/.test(at)) {
		return new Date(`${at.replace(' ', 'T')}Z`);
	}
	return new Date(at);
}

/** "3 minutes ago", "in 2 hours", "yesterday". */
export function relativeTime(at: string | number | Date, now: number = Date.now()): string {
	const seconds = Math.round((toDate(at).getTime() - now) / 1000);
	const abs = Math.abs(seconds);
	if (abs < 60) return rtf.format(seconds, 'second');
	if (abs < 3600) return rtf.format(Math.round(seconds / 60), 'minute');
	if (abs < 86_400) return rtf.format(Math.round(seconds / 3600), 'hour');
	return rtf.format(Math.round(seconds / 86_400), 'day');
}

const SHORT_MONTHS = [
	'Jan',
	'Feb',
	'Mar',
	'Apr',
	'May',
	'Jun',
	'Jul',
	'Aug',
	'Sep',
	'Oct',
	'Nov',
	'Dec'
];

/**
 * A date as British English writes it ("Mon 7 Dec, 14:00"), with every short
 * month in three letters: recent ICU writes September as "Sept". Local time
 * unless the options say `timeZone: 'UTC'`.
 */
/** A countdown, departures-board style: "03:41", "1:12:05"; never negative. */
export function formatCountdown(ms: number): string {
	const total = Math.max(0, Math.floor(ms / 1000));
	const h = Math.floor(total / 3600);
	const m = Math.floor((total % 3600) / 60);
	const s = total % 60;
	const pad = (n: number) => String(n).padStart(2, '0');
	return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

export function formatDate(t: number | Date, options: Intl.DateTimeFormatOptions): string {
	const date = typeof t === 'number' ? new Date(t) : t;
	const month = options.timeZone === 'UTC' ? date.getUTCMonth() : date.getMonth();
	return new Intl.DateTimeFormat('en-GB', options)
		.formatToParts(date)
		.map((p) => (p.type === 'month' && options.month === 'short' ? SHORT_MONTHS[month] : p.value))
		.join('');
}

/** "7 Dec" or "7 Dec 2025" when not this year. */
export function formatDay(day: string | number | Date): string {
	const date = toDate(day);
	const sameYear = date.getUTCFullYear() === new Date().getUTCFullYear();
	return formatDate(date, {
		day: 'numeric',
		month: 'short',
		year: sameYear ? undefined : 'numeric',
		timeZone: 'UTC'
	});
}

export const LOCATION_NAMES: Record<string, string> = {
	FSN: 'Falkenstein',
	NBG: 'Nuremberg',
	HEL: 'Helsinki'
};

/** "FSN1-DC14" → "Falkenstein · DC14". */
export function datacenterName(datacenter: string): string {
	const city = LOCATION_NAMES[datacenter.slice(0, 3).toUpperCase()];
	const dc = datacenter.split('-')[1];
	return city ? (dc ? `${city} · ${dc}` : city) : datacenter;
}
