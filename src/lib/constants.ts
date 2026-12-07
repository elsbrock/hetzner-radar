import type { HistoryRange } from '@server-radar/core';

export const HETZNER_IPV4_COST_CENTS = 170; // €1.70 net
export const MIN_PRICE = 20;
export const MAX_PRICE = 1000;

export const HISTORY_RANGE_LABELS: Record<HistoryRange, string> = {
	'90d': '90 days',
	'1y': '1 year',
	all: 'All'
};
