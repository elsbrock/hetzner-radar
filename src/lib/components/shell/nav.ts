export const NAV = [
	{ href: '/analyze', label: 'Search' },
	{ href: '/configurations', label: 'Best deals' },
	{ href: '/servers/cpu', label: 'CPUs' },
	{ href: '/cloud-status', label: 'Cloud' },
	{ href: '/statistics', label: 'Statistics' }
] as const;

/** The bar at the bottom on phones; the rest of `NAV` is behind its "More". */
export const BOTTOM_NAV = [
	{ href: '/analyze', label: 'Search' },
	{ href: '/configurations', label: 'Deals' },
	{ href: '/cloud-status', label: 'Cloud' },
	{ href: '/alerts', label: 'Alerts' }
] as const;

export function isActive(pathname: string, href: string): boolean {
	return pathname === href || pathname.startsWith(`${href}/`);
}

export const GITHUB_URL = 'https://github.com/elsbrock/hetzner-radar';
export const DISCORD_URL = 'https://discord.gg/dcuGfURbdc';
