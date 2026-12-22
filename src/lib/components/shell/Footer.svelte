<script lang="ts">
	import Logo from './Logo.svelte';
	import { DISCORD_URL, GITHUB_URL, NAV } from './nav';

	const columns = [
		{ title: 'Product', links: [...NAV, { href: '/#mcp', label: 'MCP server' }] },
		{
			title: 'Project',
			links: [
				{ href: '/guide', label: 'Auction guide' },
				{ href: '/about', label: 'About' },
				{ href: '/changelog', label: 'Changelog' },
				{ href: GITHUB_URL, label: 'GitHub' },
				{ href: DISCORD_URL, label: 'Discord' }
			]
		},
		{
			title: 'Legal',
			links: [
				{ href: '/privacy', label: 'Privacy' },
				{ href: '/terms', label: 'Terms' },
				{ href: '/imprint', label: 'Imprint' },
				{ href: '/contact', label: 'Contact' }
			]
		}
	];
</script>

<footer class="mt-16 border-t border-line bg-surface">
	<div class="mx-auto grid max-w-7xl gap-8 px-4 py-10 sm:px-6 md:grid-cols-[1.4fr_3fr] md:gap-10">
		<div class="max-w-xs">
			<a href="/" class="flex items-center gap-2 font-semibold"><Logo /> Server Radar</a>
			<p class="mt-3 text-sm text-ink-2">
				Prices and availability for Hetzner’s dedicated server auction and cloud, with alerts when a
				server reaches your price.
			</p>
		</div>
		<div class="grid grid-cols-2 gap-x-6 gap-y-8 sm:grid-cols-3">
			{#each columns as column (column.title)}
				<div>
					<h2 class="eyebrow">{column.title}</h2>
					<ul class="mt-3 grid gap-2 text-sm">
						{#each column.links as link (link.href)}
							<li>
								<a
									href={link.href}
									class="text-ink-2 hover:text-ink"
									rel={link.href.startsWith('http') ? 'noopener' : undefined}
								>
									{link.label}
								</a>
							</li>
						{/each}
					</ul>
				</div>
			{/each}
		</div>
	</div>
	<div class="border-t border-line">
		<div
			class="mx-auto flex max-w-7xl flex-wrap items-baseline justify-between gap-x-6 gap-y-1 px-4 py-4 text-label text-ink-3 sm:px-6"
		>
			<p>An independent, open-source project. Not affiliated with Hetzner Online GmbH.</p>
			<p class="figure" title="Version">{__APP_VERSION__}</p>
		</div>
	</div>
</footer>
