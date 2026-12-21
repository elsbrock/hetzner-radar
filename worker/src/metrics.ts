/**
 * Metrics for the infra dashboard ("Server Radar" in Grafana, job `server-radar-worker`), pushed
 * over OTLP. Without OTLP_ENDPOINT and OTLP_AUTH_TOKEN, as in development, nothing is sent.
 */

import { createMetrics, type Metrics } from '@else42/cf-worker-otel';
import type { Env } from './env';

export interface AlarmRun {
	metrics: Metrics;
	/** Records the run and sends it; pass the promise to `ctx.waitUntil`. */
	done(failed: boolean): Promise<void>;
}

/** One alarm run of a Durable Object: counted, timed, and counted again when it failed. */
export function alarmRun(env: Env, doClass: string): AlarmRun {
	const metrics = createMetrics({
		serviceName: 'server-radar-worker',
		endpoint: env.OTLP_ENDPOINT,
		token: env.OTLP_AUTH_TOKEN,
	});
	const start = Date.now();
	const attributes = { do_class: doClass };
	return {
		metrics,
		done(failed) {
			metrics.counter('cf_worker_do_alarm_total', 1, attributes);
			metrics.histogram('cf_worker_do_alarm_duration_ms', Date.now() - start, attributes);
			if (failed) metrics.counter('cf_worker_do_alarm_errors_total', 1, attributes);
			return metrics.flush();
		},
	};
}
