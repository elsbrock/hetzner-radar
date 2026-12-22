export type ToastTone = 'info' | 'success' | 'warn' | 'danger';

/** A button in a toast. */
export interface ToastAction {
	label: string;
	run: () => void;
	/** Dismissed instead. */
	declined?: () => void;
}

export interface Toast {
	id: number;
	message: string;
	tone: ToastTone;
	action?: ToastAction;
}

let nextId = 1;

/** Visible toasts, newest last. Rendered by <Toaster />. */
export const toasts = $state<Toast[]>([]);

export function dismissToast(id: number) {
	const i = toasts.findIndex((t) => t.id === id);
	if (i >= 0) toasts.splice(i, 1);
}

/** Shows a short message; it disappears after `timeout` ms (0 keeps it). */
export function toast(
	message: string,
	tone: ToastTone = 'info',
	timeout = 5000,
	action?: ToastAction
) {
	const id = nextId++;
	toasts.push({ id, message, tone, action });
	if (timeout > 0 && typeof window !== 'undefined') {
		setTimeout(() => dismissToast(id), timeout);
	}
	return id;
}
