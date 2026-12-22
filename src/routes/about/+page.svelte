<script lang="ts">
	import MessageCircle from '@lucide/svelte/icons/message-circle';
	import Mail from '@lucide/svelte/icons/mail';
	import Seo from '#lib/components/shell/Seo.svelte';
	import Button from '#lib/ui/Button.svelte';
	import PageHeader from '#lib/ui/PageHeader.svelte';
	import { GITHUB_URL, DISCORD_URL } from '#lib/components/shell/nav.ts';
	import GitHubMark from '#lib/components/icons/GitHubMark.svelte';

	const pageTitle = 'About Server Radar, an independent Hetzner price tracker';
	const pageDescription =
		'Server Radar is a free, open-source tracker for Hetzner server auction prices and cloud availability. What it does, how the project is run and who maintains it.';
	const canonical = 'https://radar.iodev.org/about';
	const ogImage = 'https://radar.iodev.org/og.png';
	const datePublished = '2024-08-18T12:12:01+02:00';
	const dateModified = '2026-12-22T12:00:00+01:00';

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
		headline: 'About Server Radar',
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

<div class="mx-auto max-w-7xl px-4 pb-16 sm:px-6">
	<PageHeader
		title="About Server Radar"
		lede="An independent, open-source tracker for Hetzner server prices and availability."
	/>

	<div class="max-w-3xl pt-8">
		<div class="prose-ui">
			<section>
				<p class="text-lg">
					Server Radar tracks Hetzner's dedicated server auction, its standard dedicated servers and
					the availability of Hetzner Cloud. It records prices and stock every minute, shows how
					they have developed, and sends an alert when a server reaches your price or a cloud type
					is back in stock.
				</p>
				<p>
					Hetzner's own auction page shows only what is listed now and what it costs now. It does
					not say whether a price is good, or how it compares with last week's. Server Radar began
					in 2024 as a script that recorded auction prices to answer that question. The
					<a href="/guide">guide</a> explains how the auction works and how the data is collected.
				</p>
			</section>

			<section>
				<h2>How the project is run</h2>
				<ul>
					<li>
						<strong>Independent.</strong> Server Radar is not affiliated with Hetzner, and there is no
						company behind it.
					</li>
					<li>
						<strong>Free.</strong> Every feature is free, including alerts. There are no paid plans, and
						no plans to monetize your data.
					</li>
					<li>
						<strong>Open source.</strong> The code is on
						<a href={GITHUB_URL} rel="noopener">GitHub</a>. Bug reports and pull requests are
						welcome.
					</li>
					<li>
						<strong>Maintained in spare time.</strong> There is no support team and no guaranteed uptime
						or response time.
					</li>
				</ul>
			</section>

			<section>
				<h2>Maintainer</h2>
				<div class="flex flex-col items-start gap-5 sm:flex-row sm:gap-8">
					<img
						src="/images/operator.webp"
						alt="Simon Elsbrock"
						class="size-24 shrink-0 rounded-full border border-line sm:mt-1.5 sm:size-28"
					/>
					<p>
						Server Radar is developed and operated by Simon Elsbrock, a software engineer based in
						Germany. For questions and feedback, use GitHub, Discord or the
						<a href="/contact">contact page</a>.
					</p>
				</div>
			</section>
		</div>

		<!-- Links -->
		<section class="mt-10 flex flex-wrap gap-3" aria-label="Elsewhere">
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
