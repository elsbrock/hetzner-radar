/**
 * Whether an address's domain can receive mail at all, asked before a sign-in
 * code goes out. A typo'd or made-up domain is a certain hard bounce, and
 * bounces cost the sender reputation every other mail depends on.
 *
 * DNS over HTTPS (Cloudflare's resolver). When DNS cannot answer, the code is
 * sent anyway: a slow resolver must never lock anyone out.
 */

const DOH = 'https://cloudflare-dns.com/dns-query';
const TIMEOUT_MS = 3000;

/** The parts of a DNS JSON answer this reads. */
export interface DnsAnswer {
	/** 0 NOERROR, 3 NXDOMAIN. */
	Status: number;
	Answer?: Array<{ type: number; data: string }>;
}

const TYPE = { A: 1, MX: 15, AAAA: 28 } as const;

/**
 * Pure. `mx` is the MX answer; `address` the A or AAAA answer, needed only
 * when there is no MX (a host without MX receives mail itself, RFC 5321).
 * A lone "0 ." MX says the domain takes no mail (RFC 7505).
 */
export function acceptsMail(mx: DnsAnswer, address?: DnsAnswer): boolean | 'ask-address' {
	if (mx.Status === 3) return false;
	const records = (mx.Answer ?? []).filter((r) => r.type === TYPE.MX);
	if (records.length > 0) {
		const nullMx = records.every((r) => r.data.trim().split(/\s+/)[1] === '.');
		return !nullMx;
	}
	if (!address) return 'ask-address';
	if (address.Status === 3) return false;
	return (address.Answer ?? []).some((r) => r.type === TYPE.A || r.type === TYPE.AAAA);
}

async function resolve(fetcher: typeof fetch, name: string, type: string): Promise<DnsAnswer> {
	const url = `${DOH}?name=${encodeURIComponent(name)}&type=${type}`;
	const response = await fetcher(url, {
		headers: { accept: 'application/dns-json' },
		signal: AbortSignal.timeout(TIMEOUT_MS)
	});
	if (!response.ok) throw new Error(`DNS answered HTTP ${response.status}`);
	const body = (await response.json()) as DnsAnswer;
	// SERVFAIL and the like: DNS could not say, which is not a "no".
	if (body.Status !== 0 && body.Status !== 3) throw new Error(`DNS status ${body.Status}`);
	return body;
}

/** True unless DNS says the domain takes no mail. Never throws. */
export async function domainAcceptsMail(
	domain: string,
	fetcher: typeof fetch = fetch
): Promise<boolean> {
	try {
		const mx = await resolve(fetcher, domain, 'MX');
		const first = acceptsMail(mx);
		if (first !== 'ask-address') return first;
		const [a, aaaa] = await Promise.all([
			resolve(fetcher, domain, 'A'),
			resolve(fetcher, domain, 'AAAA')
		]);
		const merged: DnsAnswer = {
			Status: a.Status === 3 && aaaa.Status === 3 ? 3 : 0,
			Answer: [...(a.Answer ?? []), ...(aaaa.Answer ?? [])]
		};
		return acceptsMail(mx, merged) === true;
	} catch (error) {
		console.warn(`[mail-domain] could not check ${domain}; sending anyway:`, error);
		return true;
	}
}
