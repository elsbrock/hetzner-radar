import { error, fail, type Actions } from '@sveltejs/kit';
import type { CloudStatusData } from '@server-radar/core';
import {
	createAlert,
	deleteAlert,
	getAlertsForUser,
	isBelowMaxAlerts,
	MAX_ALERTS,
	MAX_NAME_LENGTH,
	updateAlert
} from '$lib/api/backend/alerts';
import { getCloudAlertsForUser, MAX_CLOUD_ALERTS } from '$lib/api/backend/cloud-alerts';
import { getUser } from '$lib/api/backend/user';
import { MAX_PRICE, MIN_PRICE } from '$lib/constants';
import { parseFilter } from '@server-radar/core';
import { USD_PER_EUR } from '$lib/format';
import type { PageServerLoad } from './$types';

/** Cloud availability from the engine; null when it can't be reached. */
async function cloudStatusOf(
	env: NonNullable<App.Platform['env']>
): Promise<CloudStatusData | null> {
	if (!env.RADAR_WORKER) return null;
	try {
		return (await env.RADAR_WORKER.getStatus()) as CloudStatusData;
	} catch (e) {
		console.error('cloud status unavailable', e);
		return null;
	}
}

export const load: PageServerLoad = async ({ platform, locals }) => {
	const env = platform?.env;
	if (!env?.DB) error(500, 'Database binding is not configured');
	const userId = locals.user!.id.toString();

	const [alerts, cloudAlerts, user, cloudStatus] = await Promise.all([
		getAlertsForUser(env.DB, userId),
		getCloudAlertsForUser(env.DB, userId),
		getUser(env.DB, userId),
		cloudStatusOf(env)
	]);

	return {
		alerts: { active: alerts.activeResults, triggered: alerts.triggeredResults },
		cloudAlerts: { active: cloudAlerts.activeAlerts, triggered: cloudAlerts.triggeredAlerts },
		cloudStatus,
		channels: { discord: Boolean(user?.discord_webhook_url), webhook: Boolean(user?.webhook_url) },
		limits: { price: MAX_ALERTS, cloud: MAX_CLOUD_ALERTS }
	};
};

type Channels = { email: boolean; discord: boolean; webhook: boolean };

function readChannels(form: FormData): Channels {
	return {
		email: form.get('emailNotifications') === 'true',
		discord: form.get('discordNotifications') === 'true',
		webhook: form.get('webhookNotifications') === 'true'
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
	if (!channels.email && !channels.discord && !channels.webhook)
		errors.channels = 'Pick at least one way to be notified.';
	return errors;
}

export const actions: Actions = {
	add: async ({ request, platform, locals }) => {
		const db = platform?.env?.DB;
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

		try {
			await createAlert(
				db,
				userId,
				name.trim(),
				JSON.stringify(filter),
				String(price),
				vatRate,
				channels.email,
				channels.discord,
				channels.webhook,
				includesIpv4
			);
		} catch (e) {
			console.error(e);
			return fail(500, { error: 'Could not create the alert. Please try again.' });
		}
		return { success: true };
	},

	edit: async ({ request, platform, locals }) => {
		const db = platform?.env?.DB;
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
			await updateAlert(
				db,
				locals.user!.id.toString(),
				alertId,
				name.trim(),
				String(price),
				channels.email,
				channels.discord,
				channels.webhook
			);
		} catch (e) {
			console.error(e);
			return fail(500, { error: 'Could not save the alert. Please try again.' });
		}
		return { success: true };
	},

	delete: async ({ request, platform, locals }) => {
		const db = platform?.env?.DB;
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
