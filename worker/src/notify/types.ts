/** Who gets a notification, and which channels the user enabled for it. */

import type { PushTarget } from './push';

export type ChannelName = 'email' | 'discord' | 'webhook' | 'push';

export interface Recipient {
	email: string | null;
	discordWebhookUrl: string | null;
	webhookUrl: string | null;
	browsers: PushTarget[];
}

export interface ChannelPrefs {
	email: boolean;
	discord: boolean;
	webhook: boolean;
	push: boolean;
	/** An email may stand in when push is on and nothing got through, although email is off. */
	emailIfUnreached: boolean;
}

export interface PriceAlertEvent {
	alertId: number;
	/** The history row of this firing, which the links open. */
	firingId: number;
	alertName: string;
	/** Target price in the alert's own price view. */
	targetPrice: number;
	vatRate: number;
	includesIpv4: boolean;
	triggerPrice: number;
	/** Net price of the cheapest matched listing. */
	lowestAuctionPrice: number;
	matches: Array<{ id: number; price: number; seen: string }>;
	/** The matches as the email lists them: cheapest first, priced in the alert's own view. */
	servers: MatchedServer[];
	/** When the alert stops watching; null when this firing closed it. */
	keepUntil: string | null;
	/** An email about this firing is the last the alert may send today. */
	lastEmailToday: boolean;
}

export interface MatchedServer {
	id: number;
	/** Monthly, in the alert's price view. */
	price: number;
	/** "Intel Core i7-6700 · 64 GB · 2 × 512 GB NVMe · FSN1-DC14" */
	spec: string;
	/** Where to buy it on hetzner.com. */
	url: string;
}

export interface CloudChange {
	serverTypeId: number;
	serverTypeName: string;
	locationId: number;
	locationName: string;
	eventType: 'available' | 'unavailable';
}

export interface CloudMatch {
	alert: {
		id: string;
		name: string;
		notify: ChannelPrefs;
		/** When the alert stops watching; null when this firing paused it. */
		keepUntil: string | null;
	};
	change: CloudChange;
	/** Told by push when it happened; now it is only the email's turn. */
	pushedBefore?: boolean;
}

/**
 * `emailToken`: the email's link to keep its alerts watching or stop them,
 * stored before sending. Without one, the email points at the alerts page.
 * `pushId`: the stored `push_message`, which a click on the notification names.
 */
export type Notification =
	| {
			kind: 'price-alert';
			recipient: Recipient;
			channels: ChannelPrefs;
			alert: PriceAlertEvent;
			emailToken?: string | null;
			pushId?: string | null;
	  }
	| {
			kind: 'cloud-availability';
			recipient: Recipient;
			channels: ChannelPrefs;
			matches: CloudMatch[];
			emailToken?: string | null;
			pushId?: string | null;
	  };

export interface ChannelResult {
	channel: ChannelName;
	success: boolean;
	error?: string;
	/** Push: how many browsers' push services took the message. */
	accepted?: number;
	/** Push: endpoints of the browsers that took it. */
	took?: string[];
	/** Push: endpoints of browsers that no longer take notifications, by their push service. */
	gone?: string[];
}
