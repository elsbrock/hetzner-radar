import { invalidate } from '$app/navigation';

/** The engine imports the auction and polls the cloud once a minute. */
export const REFRESH_MS = 60_000;

/**
 * Re-runs the loaders that `depends(key)` every minute while the tab is
 * visible and online, and at once on returning to a tab that missed one.
 * Call from `onMount` and return its result, which stops it.
 */
export function refreshEvery(key: `app:${string}`, everyMs: number = REFRESH_MS): () => void {
	let last = Date.now();
	const refresh = () => {
		if (document.visibilityState !== 'visible' || !navigator.onLine) return;
		last = Date.now();
		// A failed refresh keeps the page as it is; the next tick tries again.
		// The page's state stays: an open dialog has its history entry there.
		invalidate(key, true).catch(() => {});
	};
	const timer = setInterval(refresh, everyMs);
	const onVisible = () => {
		if (Date.now() - last > everyMs) refresh();
	};
	document.addEventListener('visibilitychange', onVisible);
	return () => {
		clearInterval(timer);
		document.removeEventListener('visibilitychange', onVisible);
	};
}
