/**
 * Shows alert notifications and opens what they are about. Nothing else: no
 * caching, no offline mode. Registered only in browsers whose user asked for
 * notifications (src/lib/push.svelte.ts).
 */

const worker = globalThis as unknown as ServiceWorkerGlobalScope;

/** As the engine sends it (`PushPayload` in worker/src/notify/render.ts). */
interface Payload {
	title: string;
	body: string;
	url: string;
	tag?: string;
	id?: string;
}

function post(path: string, body: unknown) {
	return fetch(path, {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify(body),
		keepalive: true
	}).catch(() => undefined);
}

worker.addEventListener('install', () => void worker.skipWaiting());

worker.addEventListener('push', (event) => {
	// Browsers end a subscription whose pushes show nothing, so always show something.
	let payload: Payload = {
		title: 'Server Radar',
		body: 'One of your alerts fired.',
		url: '/alerts'
	};
	try {
		payload = { ...payload, ...(event.data?.json() as Payload) };
	} catch {
		// Not ours to read; the default says enough.
	}
	const options: NotificationOptions & { renotify?: boolean } = {
		body: payload.body,
		icon: '/apple-touch-icon.png',
		tag: payload.tag,
		// One that replaces another still makes itself heard.
		renotify: Boolean(payload.tag),
		data: { url: payload.url, id: payload.id }
	};
	event.waitUntil(worker.registration.showNotification(payload.title, options));
});

worker.addEventListener('notificationclick', (event) => {
	event.notification.close();
	const { url, id } = event.notification.data as { url: string; id?: string };
	const target = new URL(url, worker.location.origin);
	event.waitUntil(
		Promise.all([
			worker.clients.openWindow(target.origin === worker.location.origin ? target.href : '/'),
			id && post('/api/push/clicked', { id })
		])
	);
});

/** The push service replaced the subscription. Neither property is in the types, and either may be missing. */
worker.addEventListener('pushsubscriptionchange', (event) => {
	const change = event as ExtendableEvent & {
		oldSubscription?: PushSubscription | null;
		newSubscription?: PushSubscription | null;
	};
	const old = change.oldSubscription;
	if (!old) return;
	const renew = async () => {
		const subscription =
			change.newSubscription ??
			(await worker.registration.pushManager.subscribe({
				userVisibleOnly: true,
				applicationServerKey: old.options.applicationServerKey
			}));
		await post('/api/push/renew', { old: old.endpoint, subscription });
	};
	change.waitUntil(renew());
});
