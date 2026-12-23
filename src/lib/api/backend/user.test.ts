import { describe, expect, it } from 'vitest';
import { validateDiscordWebhookUrl, validateWebhookUrl } from './user';

describe('validateWebhookUrl', () => {
	it('accepts a public HTTPS endpoint, self-hosted ntfy included', () => {
		expect(validateWebhookUrl('https://hooks.example.com/x')).toBe(true);
		expect(validateWebhookUrl('https://ntfy.example.com/topic')).toBe(true);
	});

	it('accepts hosts that only look like a private address', () => {
		// Chrome's push service: "fc" also starts private IPv6 addresses.
		expect(validateWebhookUrl('https://fcm.googleapis.com/fcm/send/x')).toBe(true);
		expect(validateWebhookUrl('https://10.example.com/x')).toBe(true);
		expect(validateWebhookUrl('https://8.8.8.8/x')).toBe(true);
		expect(validateWebhookUrl('https://100.128.0.1/x')).toBe(true);
		expect(validateWebhookUrl('https://[2606:4700::1111]/x')).toBe(true);
	});

	it('refuses private addresses, however they are written', () => {
		for (const host of [
			'localhost',
			'localhost.',
			'127.0.0.1',
			'2130706433',
			'0x7f.1',
			'10.0.0.1',
			'172.16.0.1',
			'192.168.1.1',
			'169.254.169.254',
			'100.64.0.1',
			'224.0.0.1',
			'255.255.255.255',
			'[::1]',
			'[::]',
			'[::ffff:127.0.0.1]',
			'[fd00::1]',
			'[fe80::1]'
		]) {
			expect(validateWebhookUrl(`https://${host}/x`), host).toBe(false);
		}
		expect(validateWebhookUrl('http://hooks.example.com/x')).toBe(false);
	});

	it('refuses ntfy.sh', () => {
		expect(validateWebhookUrl('https://ntfy.sh/topic')).toBe(false);
		expect(validateWebhookUrl('https://NTFY.sh/topic?auth=abc')).toBe(false);
	});
});

it('takes Discord webhooks over HTTPS only', () => {
	expect(validateDiscordWebhookUrl('https://discord.com/api/webhooks/1/x')).toBe(true);
	expect(validateDiscordWebhookUrl('http://discord.com/api/webhooks/1/x')).toBe(false);
	expect(validateDiscordWebhookUrl('https://discord.com.example.com/x')).toBe(false);
});
