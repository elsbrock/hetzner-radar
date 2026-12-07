import { dev } from '$app/environment';
import { error } from '@sveltejs/kit';

// The component showcase exists for development only.
export const load = () => {
	if (!dev) error(404, 'Not found');
};
