import type { AvailabilityDataPoint, CloudHistoryQuery, CloudStatusData } from './cloud';

/** A channel a user can send themselves a test notification on. */
export type TestChannel = 'discord' | 'webhook';

/** Outcome of a test send, with the endpoint's own answer when there was one. */
export interface TestNotificationResult {
	success: boolean;
	/** HTTP status, when the endpoint answered at all. */
	status?: number;
	/** Short reason, safe to show the user. */
	reason?: string;
}

export interface CloudHistoryResult {
	data: AvailabilityDataPoint[];
	query: CloudHistoryQuery;
	timestamp: string;
}

/**
 * The engine's RPC surface, as the app sees it through its `RADAR_WORKER`
 * service binding. The engine implements it, so a change breaks both sides.
 */
export interface EngineRpc {
	getStatus(): Promise<CloudStatusData>;
	getHistoricalAvailability(options: CloudHistoryQuery): Promise<CloudHistoryResult>;
	/** Sends the test message for a channel to a URL the app has validated. */
	sendTestNotification(channel: TestChannel, url: string): Promise<TestNotificationResult>;
}
