import type { AuctionImportDO } from './auctions/import-do';
import type { CloudAvailabilityDO } from './cloud/availability-do';

/** Bindings and variables of the engine worker. The single source for `Env`. */
export interface Env {
	DB: D1Database;
	/** Snapshot, history and other derived JSON served to the app. */
	DATA: KVNamespace;
	/** Day files: the append-only archive of listings. */
	ARCHIVE: R2Bucket;
	ANALYTICS_ENGINE: AnalyticsEngineDataset;
	EMAIL?: SendEmail;
	CLOUD_STATUS_DO: DurableObjectNamespace<CloudAvailabilityDO>;
	AUCTION_IMPORT_DO: DurableObjectNamespace<AuctionImportDO>;

	ENVIRONMENT: string;
	/** `live` when unset; `dry-run` logs matched alerts and sends nothing. */
	ALERTS_MODE?: string;
	HETZNER_AUCTION_API_URL: string;
	HETZNER_STANDARD_API_URL: string;
	AUCTION_IMPORT_INTERVAL_MS?: string;
	FETCH_INTERVAL_MS?: string;
	MAIN_APP_URL: string;

	/** The key pair browsers know the engine by. Push is off without the private key, a secret. */
	VAPID_PUBLIC_KEY?: string;
	VAPID_PRIVATE_KEY?: string;

	HETZNER_API_TOKEN?: string;
	CF_ACCOUNT_ID?: string;
	CF_BEARER_TOKEN?: string;
	OTLP_ENDPOINT?: string;
	OTLP_AUTH_TOKEN?: string;
	OPS_NTFY_URL?: string;
	OPS_NTFY_TOKEN?: string;
}

export function isDevelopment(env: Pick<Env, 'ENVIRONMENT'>): boolean {
	return env.ENVIRONMENT === 'development';
}
