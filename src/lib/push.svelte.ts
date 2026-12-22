import { dev } from '$app/env';
import { refreshAll } from '$app/navigation';
import type { AlertRef, Browser } from '#lib/api/backend/push.ts';
import { dismissToast, toast } from '#lib/ui/toast.svelte.ts';

export type PushResult = { ok: true } | { ok: false; reason: string };

const OFFER_DECLINED = 'push-offer-declined';
const CLAIMED = 'push-claimed';

async function send(path: string, body: unknown, method = 'POST') {
	const response = await fetch(path, {
		method,
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify(body)
	});
	const data = await response.json().catch(() => null);
	if (!response.ok) {
		throw new Error((data as { message?: string } | null)?.message ?? 'Please try again.');
	}
	return data;
}

function sameKey(subscription: PushSubscription, key: string): boolean {
	const used = subscription.options.applicationServerKey;
	if (!used) return false;
	const text = btoa(String.fromCharCode(...new Uint8Array(used)));
	return text.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') === key;
}

/** Notifications in this browser, and the user's other browsers that get them. */
class BrowserPush {
	/** What to subscribe with; null while unknown, signed out, or not offered by the server. */
	#key: string | null = $state(null);
	#endpoint: string | null = $state(null);
	browsers: Browser[] = $state([]);
	loaded = $state(false);
	/** The user refused, which only the browser's own settings can undo. */
	blocked = $state(false);
	busy = $state(false);
	/** The open offer, and the alerts created since that it is about. */
	#offer: { toast: number; alerts: AlertRef[] } | null = null;

	/** Whether the site offers browser notifications at all. */
	get offered() {
		return this.#key !== null;
	}
	get supported() {
		return (
			typeof window !== 'undefined' &&
			'serviceWorker' in navigator &&
			'PushManager' in window &&
			'Notification' in window
		);
	}
	/** An iPhone or iPad, where only a site opened from the Home Screen can show notifications. */
	get needsHomeScreen() {
		if (typeof window === 'undefined' || this.supported) return false;
		// iPadOS calls itself a Mac, but no Mac has a touch screen.
		const ios =
			/iPhone|iPad/.test(navigator.userAgent) ||
			(/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
		return ios && !window.matchMedia('(display-mode: standalone)').matches;
	}
	/** This browser gets notifications. */
	get on() {
		return this.browsers.some((b) => this.isThis(b));
	}
	isThis(browser: Browser) {
		return browser.endpoint === this.#endpoint;
	}

	/** Asks browser and server how things stand. Failures leave push out of the page. */
	async check(): Promise<void> {
		try {
			let subscription: PushSubscription | null | undefined = null;
			if (this.supported) {
				this.blocked = Notification.permission === 'denied';
				const registration = await navigator.serviceWorker.getRegistration('/');
				subscription = await registration?.pushManager.getSubscription();
			}
			this.#endpoint = subscription?.endpoint ?? null;
			const state = (await send('/api/push/state', { endpoint: this.#endpoint })) as {
				key: string | null;
				browsers: Browser[];
			};
			this.#key = state.key;
			this.browsers = state.browsers;
		} catch (e) {
			console.error('browser notifications unavailable', e);
			this.#key = null;
		} finally {
			this.loaded = true;
		}
	}

	/** Call from a click: browsers ask for permission only then. `alerts`: turns it on for these too. */
	async enable(alerts: AlertRef[] = []): Promise<PushResult> {
		const key = this.#key;
		if (!this.supported || !key) {
			return { ok: false, reason: 'This browser cannot show notifications from websites.' };
		}
		this.busy = true;
		try {
			const permission = await Notification.requestPermission();
			this.blocked = permission === 'denied';
			if (permission !== 'granted') {
				return {
					ok: false,
					reason: this.blocked
						? 'Notifications from this site are blocked. Allow them in your browser’s site settings, then try again.'
						: 'Your browser needs your permission to show notifications.'
				};
			}
			const registration = await navigator.serviceWorker.register('/service-worker.js', {
				type: dev ? 'module' : 'classic'
			});
			await navigator.serviceWorker.ready;
			let subscription = await registration.pushManager.getSubscription();
			// Made for a key that is no longer in use.
			if (subscription && !sameKey(subscription, key)) {
				await subscription.unsubscribe();
				subscription = null;
			}
			subscription ??= await registration.pushManager.subscribe({
				userVisibleOnly: true,
				applicationServerKey: key
			});
			await send('/api/push', { subscription, alerts });
			await this.check();
			// The page may show these alerts, and would save them as they were.
			if (alerts.length > 0) await refreshAll();
			return { ok: true };
		} catch (e) {
			console.error('could not turn on browser notifications', e);
			return {
				ok: false,
				reason: `Could not turn on notifications. ${e instanceof Error ? e.message : ''}`.trim()
			};
		} finally {
			this.busy = false;
		}
	}

	async remove(browser: Browser): Promise<void> {
		await send('/api/push', { endpoint: browser.endpoint }, 'DELETE');
		if (this.isThis(browser)) {
			const registration = await navigator.serviceWorker.getRegistration('/');
			await (await registration?.pushManager.getSubscription())?.unsubscribe();
		}
		await this.check();
	}

	async test(browser: Browser): Promise<void> {
		try {
			await send('/api/push/test', { endpoint: browser.endpoint });
		} catch (e) {
			await this.check();
			throw e;
		}
	}

	/**
	 * After an alert was created without it: offers this browser, until that is
	 * declined once. One offer at a time, for every alert created meanwhile.
	 */
	offer(alert: AlertRef, created: string): boolean {
		if (!this.supported || !this.offered || this.blocked || this.on) return false;
		try {
			if (localStorage.getItem(OFFER_DECLINED)) return false;
		} catch {
			// Storage is off: offer it.
		}
		const alerts = [...(this.#offer?.alerts ?? []), alert];
		this.#show(
			`${created} Offers go fast. Get a notification in this browser as well?`,
			'success',
			alerts
		);
		return true;
	}

	#show(message: string, tone: 'success' | 'danger', alerts: AlertRef[]) {
		if (this.#offer) dismissToast(this.#offer.toast);
		const id = toast(message, tone, 0, {
			label: tone === 'danger' ? 'Try again' : 'Notify this browser',
			run: async () => {
				this.#offer = null;
				const result = await this.enable(alerts);
				if (result.ok) {
					const what = alerts.length === 1 ? 'the new alert' : 'the new alerts';
					toast(`This browser notifies you about ${what}.`, 'success');
				} else if (this.blocked) toast(result.reason, 'danger', 10_000);
				else this.#show(result.reason, 'danger', alerts);
			},
			declined: () => {
				this.#offer = null;
				try {
					localStorage.setItem(OFFER_DECLINED, '1');
				} catch {
					// Then it is offered again.
				}
			}
		});
		this.#offer = { toast: id, alerts };
	}

	/**
	 * Once per sign-in: ties this browser to it, so that signing out removes it
	 * also when it was set up before an earlier session expired.
	 */
	async claim(sessionId: string): Promise<void> {
		if (!this.supported || Notification.permission !== 'granted') return;
		try {
			if (sessionStorage.getItem(CLAIMED) === sessionId) return;
			await this.check();
			sessionStorage.setItem(CLAIMED, sessionId);
		} catch {
			// Settings and the page to sign out do it as well.
		}
	}
}

export const push = new BrowserPush();
