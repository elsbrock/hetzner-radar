import { env } from 'cloudflare:workers';
import { error, fail, type Actions } from '@sveltejs/kit';
import {
	matchesFilter,
	monthlyPrice,
	parseFilter,
	type CloudStatusData,
	type Listing
} from '@server-radar/core';
import {
	createAlert,
	deleteAlert,
	getAlertsForUser,
	isBelowMaxAlerts,
	MAX_ALERTS,
	MAX_NAME_LENGTH,
	updateAlert,
	type PriceAlert
} from '#lib/api/backend/alerts.ts';
import { getCloudAlertsForUser, MAX_CLOUD_ALERTS } from '#lib/api/backend/cloud-alerts.ts';
import { getUser } from '#lib/api/backend/user.ts';
import { MAX_PRICE, MIN_PRICE } from '#lib/constants.ts';
import { cheapestListing } from '#lib/cpu-pages.ts';
import { USD_PER_EUR } from '#lib/format.ts';
import { getSnapshot } from '#lib/server/data.ts';
import type { PageServerLoad } from './$types';

/** Cloud availability from the engine; null when it can't be reached. */
async function cloudStatusOf(env: PlatformEnv): Promise<CloudStatusData | null> {
	if (!env.RADAR_WORKER) return null;
	try {
		return (await env.RADAR_WORKER.getStatus()) as CloudStatusData;
	} catch (e) {
		console.error('cloud status unavailable', e);
		return null;
	}
}

/** The lowest price among the servers an alert watches, in the alert's own price view; null when none is listed. */
function cheapestNow(alert: PriceAlert, listings: Listing[]): number | null {
	const filter = parseFilter(alert.filter);
	if (!filter) return null;
	const cost = (l: Listing) =>
		monthlyPrice(l, { vatRate: alert.vat_rate, includeIpv4: alert.includes_ipv4_cost });
	const best = cheapestListing(
		listings.filter((l) => matchesFilter(filter, l)),
		cost
	);
	return best && cost(best);
}

export const load: PageServerLoad = async ({ locals, depends }) => {
	// The page re-runs this every minute while it is open.
	depends('app:alerts');
	if (!env?.DB) error(500, 'Database binding is not configured');
	const userId = locals.user!.id.toString();

	const [alerts, cloudAlerts, user, cloudStatus, { snapshot, state }] = await Promise.all([
		getAlertsForUser(env.DB, userId),
		getCloudAlertsForUser(env.DB, userId),
		getUser(env.DB, userId),
		cloudStatusOf(env),
		getSnapshot(env.DATA)
	]);

	return {
		auction: { state, generatedAt: snapshot?.generated_at ?? null },
		alerts: {
			active: alerts.activeResults.map((alert) => ({
				...alert,
				cheapest: cheapestNow(alert, snapshot?.listings ?? [])
			})),
			triggered: alerts.triggeredResults
		},
		cloudAlerts: { active: cloudAlerts.activeAlerts, triggered: cloudAlerts.triggeredAlerts },
		cloudStatus,
		channels: { discord: Boolean(user?.discord_webhook_url), webhook: Boolean(user?.webhook_url) },
		limits: { price: MAX_ALERTS, cloud: MAX_CLOUD_ALERTS }
	};
};

type Channels = { email: boolean; discord: boolean; webhook: boolean; push: boolean };

function readChannels(form: FormData): Channels {
	return {
		email: form.get('emailNotifications') === 'true',
		discord: form.get('discordNotifications') === 'true',
		webhook: form.get('webhookNotifications') === 'true',
		push: form.get('pushNotifications') === 'true'
	};
}

/** The target in whole euros; entered in EUR or USD. */
function readPrice(form: FormData): number {
	const value = Number(form.get('price'));
	const eur = form.get('currency') === 'USD' ? value / USD_PER_EUR : value;
	return Math.round(eur);
}

function validate(name: string, price: number, channels: Channels): Record<string, string> {
	const errors: Record<string, string> = {};
	if (!name.trim()) errors.name = 'Give the alert a name.';
	else if (name.length > MAX_NAME_LENGTH)
		errors.name = `Keep the name under ${MAX_NAME_LENGTH} characters.`;
	if (!Number.isFinite(price) || price < MIN_PRICE || price > MAX_PRICE)
		errors.price = `Pick a price between €${MIN_PRICE} and €${MAX_PRICE}.`;
	if (!Object.values(channels).some(Boolean))
		errors.channels = 'Pick at least one way to be notified.';
	return errors;
}

/** The error when a unique index refused the alert: a user has one per name and per filter. */
function taken(e: unknown): string | null {
	const cause = String(e instanceof Error ? e.cause : e);
	if (!cause.includes('UNIQUE constraint failed')) return null;
	return cause.includes('price_alert.name')
		? 'You already have an alert with this name. Pick another one.'
		: 'You already have an alert for this filter. Edit that one under Alerts.';
}

export const actions: Actions = {
	add: async ({ request, locals }) => {
		const db = env.DB;
		if (!db) return fail(500, { error: 'Database binding is not configured.' });
		const userId = locals.user!.id.toString();
		const form = await request.formData();

		const name = String(form.get('name') ?? '');
		const price = readPrice(form);
		const channels = readChannels(form);
		const vatRate = Number(form.get('vatRate'));
		const includesIpv4 = form.get('includesIpv4') !== 'false';
		const filter = parseFilter(String(form.get('filter') ?? ''));

		const errors = validate(name, price, channels);
		if (!Number.isFinite(vatRate) || vatRate < 0 || vatRate >= 100)
			errors.vatRate = 'Invalid VAT rate.';
		if (!filter) errors.filter = 'The filter could not be read.';
		if (Object.keys(errors).length) return fail(400, { errors });

		if (!(await isBelowMaxAlerts(db, userId))) {
			return fail(400, {
				error: `You already have ${MAX_ALERTS} price alerts. Delete one to add another.`
			});
		}

		let alertId: string;
		try {
			alertId = await createAlert(
				db,
				userId,
				name.trim(),
				JSON.stringify(filter),
				String(price),
				vatRate,
				channels.email,
				channels.discord,
				channels.webhook,
				includesIpv4,
				form.get('keepWatching') === 'true',
				channels.push
			);
		} catch (e) {
			console.error(e);
			const error = taken(e);
			return error
				? fail(400, { error })
				: fail(500, { error: 'Could not create the alert. Please try again.' });
		}
		return { success: true, alertId };
	},

	edit: async ({ request, locals }) => {
		const db = env.DB;
		if (!db) return fail(500, { error: 'Database binding is not configured.' });
		const form = await request.formData();

		const alertId = String(form.get('alertId') ?? '');
		const name = String(form.get('name') ?? '');
		const price = readPrice(form);
		const channels = readChannels(form);

		const errors = validate(name, price, channels);
		if (!alertId) errors.alertId = 'Missing alert.';
		if (Object.keys(errors).length) return fail(400, { errors });

		try {
			const found = await updateAlert(
				db,
				locals.user!.id.toString(),
				alertId,
				name.trim(),
				String(price),
				channels.email,
				channels.discord,
				channels.webhook,
				form.get('keepWatching') === 'true',
				channels.push
			);
			if (!found) {
				return fail(409, {
					error:
						'This alert has fired and closed in the meantime. To watch again, open its servers under “Recently fired”.'
				});
			}
		} catch (e) {
			console.error(e);
			const error = taken(e);
			return error
				? fail(400, { error })
				: fail(500, { error: 'Could not save the alert. Please try again.' });
		}
		return { success: true };
	},

	delete: async ({ request, locals }) => {
		const db = env.DB;
		if (!db) return fail(500, { error: 'Database binding is not configured.' });
		const alertId = String((await request.formData()).get('alertId') ?? '');
		if (!alertId) return fail(400, { error: 'Missing alert.' });
		try {
			await deleteAlert(db, alertId, locals.user!.id.toString());
		} catch (e) {
			console.error(e);
			return fail(500, { error: 'Could not delete the alert. Please try again.' });
		}
		return { success: true };
	}
};
