<script lang="ts">
	import Mail from '@lucide/svelte/icons/mail';
	import MessageCircle from '@lucide/svelte/icons/message-circle';
	import Seo from '$lib/components/shell/Seo.svelte';
	import PageHeader from '$lib/ui/PageHeader.svelte';
	import { GITHUB_URL, DISCORD_URL } from '$lib/components/shell/nav';
	import GitHubMark from '$lib/components/icons/GitHubMark.svelte';

	const cardClass =
		'signal-edge flex flex-col items-center rounded-lg border border-line bg-surface p-6 text-center transition-colors hover:border-line-strong';
</script>

<Seo
	title="Contact"
	description="Get in touch with Server Radar: report bugs and request features on GitHub, or reach us via email or Discord."
	path="/contact"
/>

<div class="mx-auto max-w-3xl px-4 pb-16 sm:px-6">
	<PageHeader
		title="Contact"
		lede="For bug reports and feature requests, please use GitHub Issues. For general questions or feedback, you can reach me via email or Discord."
	/>

	<div class="pt-8">
		<section class="grid gap-4 md:grid-cols-3">
			<a href="{GITHUB_URL}/issues" class={cardClass}>
				<GitHubMark class="mb-3 size-6 text-ink-3" />
				<h2 class="mb-1 font-semibold text-ink">GitHub Issues</h2>
				<p class="text-sm text-ink-2">Bug reports & features</p>
			</a>

			<a href="mailto:mail@radar.iodev.org" class={cardClass}>
				<Mail class="mb-3 size-6 text-ink-3" aria-hidden="true" />
				<h2 class="mb-1 font-semibold text-ink">Email</h2>
				<p class="text-sm text-ink-2">mail@radar.iodev.org</p>
			</a>

			<a href={DISCORD_URL} class={cardClass}>
				<MessageCircle class="mb-3 size-6 text-ink-3" aria-hidden="true" />
				<h2 class="mb-1 font-semibold text-ink">Discord</h2>
				<p class="text-sm text-ink-2">Community discussion</p>
			</a>
		</section>

		<p class="mt-12 text-center text-sm text-ink-3">
			I typically respond within a few days. For urgent issues, Discord is usually fastest.
		</p>
	</div>
</div>
