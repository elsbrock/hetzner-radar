// src/app.d.ts

// See https://kit.svelte.dev/docs/types#app for information about these interfaces

declare global {
	interface RateLimitOptions {
		key: string;
		weight?: number;
		window?: number;
		expiration?: number;
	}

	interface RateLimitResult {
		success: boolean;
		remaining?: number;
		reset?: number;
		limit?: number;
	}

	interface RateLimitNamespace {
		limit(options: RateLimitOptions): Promise<RateLimitResult>;
	}

	interface CloudStatusService {
		getStatus(): Promise<unknown>;
	}

	interface RunResult {
		success: boolean;
		error?: string;
		changes?: number;
		duration?: number;
	}

	interface QueryResult<T> extends RunResult {
		meta?: {
			served_by?: string;
			duration?: number;
			changes?: number;
			last_row_id?: number;
			changed_db?: boolean;
			size_after?: number;
			rows_read?: number;
			rows_written?: number;
		};
		results: T[];
	}

	interface PreparedStatement {
		bind(...params: unknown[]): PreparedStatement;
		all<T = unknown>(): Promise<QueryResult<T>>;
		first<T = unknown>(column?: string): Promise<T | null>;
		run(): Promise<RunResult>;
	}

	interface DB {
		prepare(query: string): PreparedStatement;
		batch(statements: PreparedStatement[]): Promise<Array<QueryResult<unknown>>>;
	}

	interface PlatformEnv {
		DB: DB;
		RATE_LIMIT: RateLimitNamespace;
		/** One sign-in code per address a minute, whatever network asks. */
		OTP_ADDRESS_LIMIT?: RateLimitNamespace;
		/** Requests to /mcp a minute, by account or network. */
		MCP_LIMIT?: RateLimitNamespace;
		/** The engine, over a service binding. */
		RADAR_WORKER?: import('@server-radar/core').EngineRpc;
		/** Snapshot and history published by the engine (KV). */
		DATA?: import('#lib/server/data.ts').DataNamespace;
		/** Cloudflare Email Sending (`send_email` binding). */
		EMAIL?: import('#lib/mail.ts').EmailBinding;
		BETTER_AUTH_SECRET?: string;
		BETTER_AUTH_URL?: string;
		VITE_BUILD_STAMP?: string;
		/** Secret: the operator's name and postal address for /imprint, the lines separated by commas. */
		OPERATOR_ADDRESS?: string;
		OTLP_ENDPOINT?: string;
		OTLP_AUTH_TOKEN?: string;
	}

	namespace App {
		interface User {
			id: string;
			email?: string;
		}

		interface Session {
			id: string;
			userId: string;
			email?: string;
			expiresAt: Date;
		}

		interface Locals {
			user: User | null;
			session: Session | null;
		}

		// eslint-disable-next-line @typescript-eslint/no-empty-object-type
		interface PageData {}

		interface PageState {
			/** The dialogs open in this history entry, the top one last (Dialog). */
			dialogs?: string[];
		}

		interface Error {
			message: string;
			stack?: string;
			errorId?: string;
		}
	}

	/** `git describe` of the build (vite.config.ts), shown in the footer. */
	const __APP_VERSION__: string;
}

export {};
