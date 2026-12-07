import type { EmailMessage } from './render';

/** Structural subset of the Cloudflare Email Sending binding. */
export interface EmailBinding {
	send(message: { from: { name: string; email: string }; to: string; subject: string; text: string }): Promise<unknown>;
}

const FROM = { name: 'Server Radar', email: 'no-reply@radar.iodev.org' };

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
