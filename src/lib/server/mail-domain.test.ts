import { describe, expect, it, vi } from 'vitest';
import { acceptsMail, domainAcceptsMail, type DnsAnswer } from './mail-domain';

const MX = 15;
const A = 1;

const answer = (Status: number, records: Array<[number, string]> = []): DnsAnswer => ({
	Status,
	Answer: records.map(([type, data]) => ({ type, data }))
});

describe('acceptsMail', () => {
	it('accepts a domain with MX records', () => {
		expect(acceptsMail(answer(0, [[MX, '10 mx.example.net.']]))).toBe(true);
	});

	it('refuses a domain that does not exist', () => {
		expect(acceptsMail(answer(3))).toBe(false);
	});

	it('refuses a null MX (RFC 7505)', () => {
		expect(acceptsMail(answer(0, [[MX, '0 .']]))).toBe(false);
	});

	it('asks for an address record when there is no MX', () => {
		expect(acceptsMail(answer(0))).toBe('ask-address');
		expect(acceptsMail(answer(0), answer(0, [[A, '192.0.2.1']]))).toBe(true);
		expect(acceptsMail(answer(0), answer(0))).toBe(false);
	});
});

/** A fake DoH resolver: type to answer; anything else is a network error. */
function resolver(answers: Record<string, DnsAnswer | number>) {
	return vi.fn(async (input: string | URL | Request) => {
		const type = new URL(String(input)).searchParams.get('type') ?? '';
		const a = answers[type];
		if (a === undefined) throw new Error('network down');
		if (typeof a === 'number') return new Response('', { status: a });
		return Response.json(a);
	}) as unknown as typeof fetch;
}

describe('domainAcceptsMail', () => {
	it('says no for a domain DNS does not know', async () => {
		expect(await domainAcceptsMail('gmial.con', resolver({ MX: answer(3) }))).toBe(false);
	});

	it('falls back to address records without MX', async () => {
		const fetcher = resolver({ MX: answer(0), A: answer(0, [[A, '192.0.2.1']]), AAAA: answer(0) });
		expect(await domainAcceptsMail('example.org', fetcher)).toBe(true);
	});

	it('sends anyway when DNS cannot answer', async () => {
		expect(await domainAcceptsMail('example.org', resolver({}))).toBe(true);
		expect(await domainAcceptsMail('example.org', resolver({ MX: 502 }))).toBe(true);
		expect(await domainAcceptsMail('example.org', resolver({ MX: answer(2) }))).toBe(true);
	});
});
