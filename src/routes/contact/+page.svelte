<script lang="ts">
	import Mail from '@lucide/svelte/icons/mail';
	import MessageCircle from '@lucide/svelte/icons/message-circle';
	import Seo from '$lib/components/shell/Seo.svelte';
	import PageHeader from '$lib/ui/PageHeader.svelte';
	import { GITHUB_URL, DISCORD_URL } from '$lib/components/shell/nav';
	import GitHubMark from '$lib/components/icons/GitHubMark.svelte';

	const cardClass =
		'signal-edge flex flex-col rounded-lg border border-line bg-bg p-4 transition-colors hover:bg-surface';
	const indexClass =
		'mb-3 flex items-center justify-between font-mono text-[0.6875rem] tracking-[0.12em] text-ink-3';
</script>

<Seo
	title="Contact"
	description="Get in touch with Server Radar: report bugs and request features on GitHub, or reach us via email or Discord."
	path="/contact"
/>

<div class="mx-auto max-w-3xl px-4 pb-16 sm:px-6">
	<PageHeader
		eyebrow="Contact"
		title="Get in touch"
		lede="For bug reports and feature requests, please use GitHub Issues. For general questions or feedback, you can reach me via email or Discord."
	/>

	<div class="pt-8">
		<section class="grid gap-4 md:grid-cols-3">
			<a href="{GITHUB_URL}/issues" class={cardClass}>
				<span class={indexClass}>01 <GitHubMark class="size-4" /></span>
				<h2 class="font-medium text-ink">GitHub issues</h2>
				<p class="text-sm text-ink-2">Bug reports and feature requests</p>
			</a>

			<a href="mailto:mail@radar.iodev.org" class={cardClass}>
				<span class={indexClass}>02 <Mail class="size-4" aria-hidden="true" /></span>
				<h2 class="font-medium text-ink">Email</h2>
				<p class="figure text-sm text-ink-2">mail@radar.iodev.org</p>
			</a>

			<a href={DISCORD_URL} class={cardClass}>
				<span class={indexClass}>03 <MessageCircle class="size-4" aria-hidden="true" /></span>
				<h2 class="font-medium text-ink">Discord</h2>
				<p class="text-sm text-ink-2">Questions and community discussion</p>
			</a>
		</section>

		<p class="mt-6 text-sm text-ink-3">
			I typically respond within a few days. For urgent issues, Discord is usually fastest.
		</p>
	</div>
</div>
