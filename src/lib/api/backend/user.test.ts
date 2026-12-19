import { describe, expect, it } from 'vitest';
import { validateWebhookUrl } from './user';

describe('validateWebhookUrl', () => {
	it('accepts a public HTTPS endpoint, self-hosted ntfy included', () => {
		expect(validateWebhookUrl('https://hooks.example.com/x')).toBe(true);
		expect(validateWebhookUrl('https://ntfy.example.com/topic')).toBe(true);
	});

	it('refuses ntfy.sh', () => {
		expect(validateWebhookUrl('https://ntfy.sh/topic')).toBe(false);
		expect(validateWebhookUrl('https://NTFY.sh/topic?auth=abc')).toBe(false);
	});
});
