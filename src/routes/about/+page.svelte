<script lang="ts">
	import MessageCircle from '@lucide/svelte/icons/message-circle';
	import Mail from '@lucide/svelte/icons/mail';
	import Seo from '$lib/components/shell/Seo.svelte';
	import Button from '$lib/ui/Button.svelte';
	import PageHeader from '$lib/ui/PageHeader.svelte';
	import Panel from '$lib/ui/Panel.svelte';
	import { GITHUB_URL, DISCORD_URL } from '$lib/components/shell/nav';
	import GitHubMark from '$lib/components/icons/GitHubMark.svelte';

	const pageTitle = 'Why I run Server Radar — a spare-time Hetzner auction tracker';
	const pageDescription =
		'Server Radar is a free, open-source Hetzner auction price tracker built and run by one person in his spare time. Why it exists and how it is maintained.';
	const canonical = 'https://radar.iodev.org/about';
	const ogImage = 'https://radar.iodev.org/images/og-image.webp';
	const datePublished = '2024-08-18T12:12:01+02:00';
	const dateModified = '2026-07-23T12:00:00+02:00';

	const breadcrumbJsonLd = {
		'@context': 'https://schema.org',
		'@type': 'BreadcrumbList',
		itemListElement: [
			{
				'@type': 'ListItem',
				position: 1,
				name: 'Home',
				item: 'https://radar.iodev.org/'
			},
			{
				'@type': 'ListItem',
				position: 2,
				name: 'About',
				item: canonical
			}
		]
	};

	const articleJsonLd = {
		'@context': 'https://schema.org',
		'@type': 'Article',
		headline: 'Why I run Server Radar',
		description: pageDescription,
		mainEntityOfPage: {
			'@type': 'WebPage',
			'@id': canonical
		},
		author: {
			'@type': 'Person',
			name: 'Simon Elsbrock',
			url: 'https://github.com/elsbrock'
		},
		datePublished,
		dateModified,
		image: ogImage
	};
</script>

<Seo
	title={pageTitle}
	description={pageDescription}
	path="/about"
	image={ogImage}
	jsonLd={[breadcrumbJsonLd, articleJsonLd]}
/>

<div class="mx-auto max-w-3xl px-4 pb-16 sm:px-6">
	<PageHeader
		title="Why I run Server Radar"
		lede="A spare-time project that watches Hetzner's server market so you don't have to."
	/>

	<div class="pt-8">
		<div class="prose-ui">
			<!-- The story -->
			<section>
				<p class="text-lg">
					Server Radar exists because I wanted a Hetzner auction server myself. The auction is a
					great place to find cheap dedicated hardware — but the official interface only shows the
					current price of what's listed right now. Is €45 a good deal for that machine? Was it
					cheaper last week? Will something better show up tomorrow? There was no way to tell, and
					refreshing the page all day is not a hobby.
				</p>
				<p class="text-lg">
					So I wrote a small script that recorded auction prices. The script grew charts, the charts
					grew filters, the filters grew alerts — and at some point it was a proper application that
					seemed too useful to keep to myself. Today Server Radar tracks the auction, standard
					dedicated servers, and cloud availability around the clock, and the
					<a href="/guide">guide</a> explains how it all works.
				</p>
			</section>

			<!-- Spare-time project -->
			<section>
				<h2>A spare-time project, and that's the point</h2>
				<Panel class="border-l-4 border-l-accent">
					<p>
						There is no company behind Server Radar. I build and run it in my spare time — evenings,
						weekends, and the occasional lunch break. It's free to use, the code is
						<a href={GITHUB_URL} rel="noopener">open source</a>, and it's not affiliated with
						Hetzner.
					</p>
					<p>
						That cuts both ways. There's no SLA and no support team — fixes happen when I'm at the
						keyboard. But it also means there's nothing to sell you: no upsells and no plans to
						monetize your data. The best ways to support the project are a star on GitHub, a bug
						report, a pull request, or simply telling the next person who's hunting for a server
						deal.
					</p>
				</Panel>
			</section>

			<!-- Author -->
			<section>
				<h2>Who's behind it</h2>
				<div class="flex flex-col items-center gap-6 md:flex-row md:items-start md:gap-8">
					<img
						src="/images/operator.webp"
						alt="Simon"
						class="size-40 shrink-0 rounded-full border border-line"
					/>
					<div>
						<p>
							I'm Simon, a software engineer based in Germany. By day I build software for other
							people; Server Radar is what happens by night when an engineer gets annoyed by a
							missing feature in a pricing page.
						</p>
						<p>
							If Server Radar found you a good deal, told you when your cloud type was back in
							stock, or just saved you some refreshing — that's exactly what it's for. Come say hi
							on Discord or GitHub.
						</p>
					</div>
				</div>
			</section>
		</div>

		<!-- Links -->
		<section class="mt-12 flex flex-wrap justify-center gap-3">
			<Button href={GITHUB_URL}><GitHubMark class="size-4" /> GitHub</Button>
			<Button href={DISCORD_URL}>
				<MessageCircle class="size-4" aria-hidden="true" />
				Discord
			</Button>
			<Button href="/contact">
				<Mail class="size-4" aria-hidden="true" />
				Contact
			</Button>
		</section>
	</div>
</div>
