import { describe, expect, it } from 'vitest';
import { hetznerUrl, type Listing } from './listing';

describe('hetznerUrl', () => {
	const utm = 'utm_source=server-radar&utm_medium=referral&utm_campaign=cpu%20page';

	it('filters the auction to the listing with a query, which Hetzner keeps', () => {
		const auction = { id: 3124384, server_type: 'auction', information: [] } as unknown as Listing;
		expect(hetznerUrl(auction, 'cpu page')).toBe(
			`https://www.hetzner.com/sb/?freetext=3124384&${utm}`
		);
	});

	it("links a catalogue product to the product's own page", () => {
		const standard = {
			id: 1,
			server_type: 'standard',
			information: ['EX63']
		} as unknown as Listing;
		expect(hetznerUrl(standard, 'cpu page')).toBe(
			`https://www.hetzner.com/dedicated-rootserver/ex63/?${utm}`
		);
		const unnamed = { ...standard, information: [] };
		expect(hetznerUrl(unnamed, 'cpu page')).toBe(
			`https://www.hetzner.com/dedicated-rootserver/?${utm}`
		);
	});
});
