import { env } from 'cloudflare:workers';
import { dev } from '$app/env';
import { error } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';

/** Name and address come from the secret OPERATOR_ADDRESS, the lines separated by commas. */
export const load: PageServerLoad = () => {
	const value =
		env?.OPERATOR_ADDRESS?.trim() ||
		(dev ? 'Example Name, Example Street 1, 12345 Example City' : '');
	if (!value) {
		console.error('OPERATOR_ADDRESS is not set: the imprint has no name and address');
		error(503, 'The imprint is not available right now.');
	}
	return { address: value.split(',').map((line) => line.trim()) };
};
