import type { EmailMessage } from './render';

/** Structural subset of the Cloudflare Email Sending binding. */
export interface EmailBinding {
	send(message: { from: { name: string; email: string }; to: string; subject: string; text: string }): Promise<unknown>;
}

/**
 * A domain of its own: Cloudflare blocks an address for good, per sending
 * domain, once its owner reports a mail as spam. Sign-in codes come from
 * radar.iodev.org and must still arrive then.
 */
const FROM = { name: 'Server Radar', email: 'no-reply@alerts.radar.iodev.org' };

/**
 * Delivers mail; throws on failure. Without a binding (development) the message
 * is printed instead, which is also where local login codes show up.
 */
export async function sendEmail(binding: EmailBinding | undefined, to: string, message: EmailMessage): Promise<void> {
	if (!binding) {
		console.log(`[email] no EMAIL binding; to=${to} subject=${message.subject}\n${message.text}`);
		return;
	}
	await binding.send({ from: FROM, to, subject: message.subject, text: message.text });
}
