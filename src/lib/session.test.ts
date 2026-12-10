import { describe, expect, it } from 'vitest';
import { networkKey } from './session';

describe('networkKey', () => {
	it('keeps an IPv4 address', () => {
		expect(networkKey('192.0.2.7')).toBe('192.0.2.7');
	});

	it('reads an IPv4-mapped IPv6 address as IPv4', () => {
		expect(networkKey('::ffff:192.0.2.7')).toBe('192.0.2.7');
	});

	it('groups IPv6 by /64', () => {
		expect(networkKey('2001:db8:1:2:aaaa:bbbb:cccc:dddd')).toBe('2001:db8:1:2::/64');
		expect(networkKey('2001:db8:1:2::1')).toBe('2001:db8:1:2::/64');
		expect(networkKey('2001:DB8:0001:0002::ffff')).toBe('2001:db8:1:2::/64');
		expect(networkKey('2001:db8::1')).toBe('2001:db8:0:0::/64');
	});
});
