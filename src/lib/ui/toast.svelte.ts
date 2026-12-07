export type ToastTone = 'info' | 'success' | 'warn' | 'danger';

export interface Toast {
	id: number;
	message: string;
	tone: ToastTone;
}

let nextId = 1;

/** Visible toasts, newest last. Rendered by <Toaster />. */
export const toasts = $state<Toast[]>([]);

export function dismissToast(id: number) {
	const i = toasts.findIndex((t) => t.id === id);
	if (i >= 0) toasts.splice(i, 1);
}

/** Shows a short message; it disappears after `timeout` ms (0 keeps it). */
export function toast(message: string, tone: ToastTone = 'info', timeout = 5000) {
	const id = nextId++;
	toasts.push({ id, message, tone });
	if (timeout > 0 && typeof window !== 'undefined') {
		setTimeout(() => dismissToast(id), timeout);
	}
	return id;
}
