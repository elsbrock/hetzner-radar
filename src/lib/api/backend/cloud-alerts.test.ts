import { expect, it } from 'vitest';
import { parseIds } from './cloud-alerts.ts';

it('reads lists of Hetzner IDs, each once', () => {
	expect(parseIds([22, 1, 22])).toEqual([22, 1]);
	for (const bad of [null, '1', [1.5], ['1'], [null], [0], [-1], Array(201).fill(1)]) {
		expect(parseIds(bad), JSON.stringify(bad)).toBeNull();
	}
});
