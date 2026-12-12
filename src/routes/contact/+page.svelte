<script lang="ts">
	import Mail from '@lucide/svelte/icons/mail';
	import MessageCircle from '@lucide/svelte/icons/message-circle';
	import Seo from '#lib/components/shell/Seo.svelte';
	import PageHeader from '#lib/ui/PageHeader.svelte';
	import { GITHUB_URL, DISCORD_URL } from '#lib/components/shell/nav.ts';
	import GitHubMark from '#lib/components/icons/GitHubMark.svelte';

	const channels = [
		{
			href: `${GITHUB_URL}/issues`,
			icon: GitHubMark,
			name: 'GitHub issues',
			use: 'Bug reports and feature requests, in the open.'
		},
		{
			href: 'mailto:mail@radar.iodev.org',
			icon: Mail,
			name: 'Email',
			use: 'Questions and feedback: mail@radar.iodev.org'
		},
		{
			href: DISCORD_URL,
			icon: MessageCircle,
			name: 'Discord',
			use: 'Questions and community discussion; usually the fastest answer.'
		}
	];
</script>

<Seo
	title="Contact"
	description="Get in touch with Server Radar: report bugs and request features on GitHub, or reach us via email or Discord."
	path="/contact"
/>

<div class="mx-auto max-w-7xl px-4 pb-16 sm:px-6">
	<PageHeader
		title="Get in touch"
		lede="For bug reports and feature requests, please use GitHub Issues. For general questions or feedback, you can reach me via email or Discord."
		rule={false}
	/>

	<div class="max-w-3xl pt-8">
		<ul class="border-t border-line-strong">
			{#each channels as c (c.name)}
				<li
					class="relative grid grid-cols-[1.25rem_minmax(0,1fr)] items-baseline gap-x-3 border-b border-line py-4 transition-colors hover:bg-surface-2 sm:grid-cols-[1.25rem_9rem_minmax(0,1fr)]"
				>
					<span class="self-center text-ink-3" aria-hidden="true"><c.icon class="size-4" /></span>
					<a
						href={c.href}
						class="font-semibold text-ink after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-(--focus)"
					>
						{c.name}
					</a>
					<p class="text-ink-2 max-sm:col-start-2">{c.use}</p>
				</li>
			{/each}
		</ul>

		<p class="mt-6 text-sm text-ink-3">I usually answer within a few days.</p>
	</div>
</div>
