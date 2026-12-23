<script lang="ts">
	import { browser } from '$app/env';
	import Seo from '#lib/components/shell/Seo.svelte';
	import PageHeader from '#lib/ui/PageHeader.svelte';

	const pageTitle = 'How the Hetzner Server Auction Works: Prices & Timing';
	const pageDescription =
		'There is no bidding: the price falls until someone orders. What 25,000 listings show about price drops, how fast servers go, and when waiting pays off.';
	const canonical = 'https://radar.iodev.org/guide';
	const ogImage = 'https://radar.iodev.org/og.png';
	const datePublished = '2026-07-23T12:00:00+02:00';
	const dateModified = '2026-12-22T12:00:00+01:00';

	const sections = [
		{ id: 'auction', label: 'The auction in brief' },
		{ id: 'drops', label: 'How prices fall' },
		{ id: 'included', label: 'What you get' },
		{ id: 'standard', label: 'Auction or standard server?' },
		{ id: 'prices', label: 'Is this a good price?' },
		{ id: 'wait', label: 'Buy now or wait?' },
		{ id: 'cloud', label: 'Sold-out cloud servers' },
		{ id: 'alerts', label: 'Alerts' },
		{ id: 'mcp', label: 'AI assistants (MCP)' }
	];

	let activeId = $state('');

	$effect(() => {
		if (!browser) return;
		const observer = new IntersectionObserver(
			(entries) => {
				for (const entry of entries) {
					if (entry.isIntersecting) {
						activeId = entry.target.id;
					}
				}
			},
			{ rootMargin: '-20% 0px -70% 0px' }
		);
		for (const section of sections) {
			const el = document.getElementById(section.id);
			if (el) observer.observe(el);
		}
		return () => observer.disconnect();
	});

	const breadcrumbJsonLd = {
		'@context': 'https://schema.org',
		'@type': 'BreadcrumbList',
		itemListElement: [
			{ '@type': 'ListItem', position: 1, name: 'Home', item: 'https://radar.iodev.org/' },
			{ '@type': 'ListItem', position: 2, name: 'Guide', item: canonical }
		]
	};

	const articleJsonLd = {
		'@context': 'https://schema.org',
		'@type': 'Article',
		headline: 'How the Hetzner server auction works',
		description: pageDescription,
		mainEntityOfPage: { '@type': 'WebPage', '@id': canonical },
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
	path="/guide"
	image={ogImage}
	jsonLd={[breadcrumbJsonLd, articleJsonLd]}
/>

<div class="mx-auto max-w-7xl px-4 pb-16 sm:px-6">
	<PageHeader
		title="How the Hetzner server auction works"
		lede="What you get, how fast prices fall, and how to tell when to order and when to wait."
	/>

	<div class="pt-8">
		<!-- Mobile: "On this page" quick nav -->
		<nav
			class="mb-8 rounded-lg border border-line bg-surface p-4 lg:hidden"
			aria-label="On this page"
		>
			<p class="eyebrow mb-2">On this page</p>
			<ul class="space-y-1">
				{#each sections as section (section.id)}
					<li>
						<a
							href="#{section.id}"
							class="text-sm text-ink-2 underline-offset-2 hover:text-ink hover:underline"
						>
							{section.label}
						</a>
					</li>
				{/each}
			</ul>
		</nav>

		<div class="lg:grid lg:grid-cols-[220px_1fr] lg:gap-12">
			<!-- Desktop: sticky side navigation -->
			<aside class="hidden lg:block">
				<nav class="sticky top-24" aria-label="On this page">
					<p class="eyebrow mb-3">On this page</p>
					<ul class="space-y-2 border-l border-line">
						{#each sections as section (section.id)}
							<li>
								<a
									href="#{section.id}"
									class="-ml-px block border-l-2 py-0.5 pl-3 text-sm transition-colors {activeId ===
									section.id
										? 'border-accent font-medium text-accent'
										: 'border-transparent text-ink-3 hover:border-line-strong hover:text-ink'}"
								>
									{section.label}
								</a>
							</li>
						{/each}
					</ul>
				</nav>
			</aside>

			<article class="prose-ui min-w-0 pb-8">
				<section id="auction" class="scroll-mt-24">
					<h2 class="mt-0!">The auction in brief</h2>
					<p>
						The <a href="https://www.hetzner.com/sb/" rel="noopener">Hetzner server auction</a>, in
						German
						<span lang="de">Serverbörse</span>, rents out refurbished dedicated servers that earlier
						customers have cancelled. Despite the name, and the older name “server bidding”, you
						don’t place bids:
					</p>
					<ul>
						<li>Every server has a price that falls over time.</li>
						<li>The first person to order gets it, at the price shown at that moment.</li>
						<li>There is no setup fee, and you can usually cancel at any time.</li>
					</ul>
					<p>
						Server Radar checks the auction every minute and keeps the prices, so you can
						<a href="/analyze">search what is listed now</a> and see what it usually costs.
					</p>
				</section>

				<section id="drops" class="scroll-mt-24">
					<h2>How prices fall</h2>
					<p>
						Hetzner sets one starting price per server model. From there the price drops in steps,
						and software picks the time between two drops at random. Hetzner
						<a href="https://docs.hetzner.com/robot/general/server-auction-faqs/" rel="noopener">
							explains this in its FAQ
						</a>, but doesn’t say how low a price can go. The time of the next drop is public: each
						auction server on Server Radar shows it, unless its price is final.
					</p>
					<p>
						The drops are small. We looked at about 25,000 auction listings from September to
						December 2026:
					</p>
					<dl class="mb-4 border-t border-line-strong">
						<div
							class="flex flex-wrap items-baseline justify-between gap-x-6 border-b border-line py-2.5"
						>
							<dt>Gone on the day they appeared</dt>
							<dd class="figure text-ink">about 3 in 4</dd>
						</div>
						<div
							class="flex flex-wrap items-baseline justify-between gap-x-6 border-b border-line py-2.5"
						>
							<dt>Gone by the end of the next day</dt>
							<dd class="figure text-ink">more than 9 in 10</dd>
						</div>
						<div
							class="flex flex-wrap items-baseline justify-between gap-x-6 border-b border-line py-2.5"
						>
							<dt>Still listed after a week</dt>
							<dd class="figure text-ink">fewer than 1 in 100</dd>
						</div>
						<div
							class="flex flex-wrap items-baseline justify-between gap-x-6 border-b border-line py-2.5"
						>
							<dt>Typical fall from one day to the next</dt>
							<dd class="figure text-ink">€1, about 1%</dd>
						</div>
					</dl>
					<p class="text-sm">
						“Gone” means no longer listed. Most were probably ordered, but Hetzner can also withdraw
						a server.
					</p>
				</section>

				<section id="included" class="scroll-mt-24">
					<h2>What you get</h2>
					<dl class="mb-4 border-t border-line-strong">
						<div
							class="grid gap-x-6 border-b border-line py-2.5 sm:grid-cols-[10rem_minmax(0,1fr)]"
						>
							<dt class="font-medium text-ink">Hardware</dt>
							<dd>
								Used, and tested by Hetzner before it is listed. Defective parts are replaced free
								of charge. You can’t add or change parts.
							</dd>
						</div>
						<div
							class="grid gap-x-6 border-b border-line py-2.5 sm:grid-cols-[10rem_minmax(0,1fr)]"
						>
							<dt class="font-medium text-ink">Location</dt>
							<dd>Germany or Finland. The server can’t be moved.</dd>
						</div>
						<div
							class="grid gap-x-6 border-b border-line py-2.5 sm:grid-cols-[10rem_minmax(0,1fr)]"
						>
							<dt class="font-medium text-ink">Network</dt>
							<dd>1 Gbit/s with unlimited traffic.</dd>
						</div>
						<div
							class="grid gap-x-6 border-b border-line py-2.5 sm:grid-cols-[10rem_minmax(0,1fr)]"
						>
							<dt class="font-medium text-ink">IPv4 address</dt>
							<dd>
								€1.70 a month before VAT, on top of the server’s price. You can leave it out and use
								IPv6 only.
							</dd>
						</div>
						<div
							class="grid gap-x-6 border-b border-line py-2.5 sm:grid-cols-[10rem_minmax(0,1fr)]"
						>
							<dt class="font-medium text-ink">Delivery</dt>
							<dd>
								Usually within one business day. It can take longer for new customers, whose details
								Hetzner checks first.
							</dd>
						</div>
						<div
							class="grid gap-x-6 border-b border-line py-2.5 sm:grid-cols-[10rem_minmax(0,1fr)]"
						>
							<dt class="font-medium text-ink">Operating system</dt>
							<dd>
								None installed. The server starts in Hetzner’s rescue system, and you install from
								there.
							</dd>
						</div>
						<div
							class="grid gap-x-6 border-b border-line py-2.5 sm:grid-cols-[10rem_minmax(0,1fr)]"
						>
							<dt class="font-medium text-ink">Administration</dt>
							<dd>
								Yours: updates, security, monitoring and backups. Hetzner supports the hardware, not
								the software.
							</dd>
						</div>
					</dl>
					<p>The drives have been in use before, so plan for RAID and backups from the start.</p>
				</section>

				<section id="standard" class="scroll-mt-24">
					<h2>Auction or standard server?</h2>
					<ul>
						<li>
							<strong>Take the auction</strong> if price matters more than the exact machine: you want
							a lot of memory or storage for the money, an older CPU is fast enough, or you don’t want
							to pay a setup fee.
						</li>
						<li>
							<strong>Take a standard server</strong> if you need current hardware, several identical
							machines, or a model you can order again later.
						</li>
					</ul>
					<p>
						Which is cheaper changes with the market. <a href="/configurations">Best deals</a> compares
						the cheapest auction server with the cheapest standard one for storage, memory, NVMe, many
						cores and a fast CPU.
					</p>
				</section>

				<section id="prices" class="scroll-mt-24">
					<h2>Is this a good price?</h2>
					<p>
						Compare a server with its own past, not with the rest of the list. For machines listed
						often enough, Server Radar shows two figures from the last 90 days:
					</p>
					<ul>
						<li>
							<strong>The usual price:</strong> what the cheapest server of that configuration cost on
							a typical day.
						</li>
						<li><strong>The 90-day low:</strong> the least it cost on any day.</li>
					</ul>
					<p>
						In the <a href="/analyze">search</a> you can show only servers below their usual price,
						or sort by how close they are to their low. The Price history tab covers everything your
						filter matches, and the
						<a href="/servers/cpu">CPU pages</a> do the same for each processor.
					</p>
					<p>
						Check which price you are looking at. Server Radar shows prices with or without VAT and
						the IPv4 address, as you choose at the top of the page.
					</p>
					<p>
						Old bargains can mislead: Hetzner
						<a href="https://www.hetzner.com/pressroom/statement-price-adjustment/" rel="noopener">
							raised prices in April 2026
						</a>. The <a href="/statistics">statistics</a> show how the whole market has moved.
					</p>
				</section>

				<section id="wait" class="scroll-mt-24">
					<h2>Buy now or wait?</h2>
					<p>
						Waiting for one particular server rarely pays. A day saves you about €1 a month, and
						most servers are gone by then.
					</p>
					<p>
						But missing one is rarely final. In the same data, 9 times in 10 a server with the same
						CPU, memory and drives was newly listed within a week. It isn’t necessarily cheaper, so
						what matters is how today’s price compares with the usual one:
					</p>
					<ul>
						<li>
							<strong>Order now</strong> if the server fits and costs its usual price or less.
						</li>
						<li>
							<strong>Wait</strong> if it costs more than usual and the configuration is a common
							one. Set an <a href="#alerts">alert</a> at the usual price or just below.
						</li>
						<li>
							<strong>Don’t count on another</strong> if the configuration is rare, such as one with a
							GPU or very large memory.
						</li>
					</ul>
				</section>

				<section id="cloud" class="scroll-mt-24">
					<h2>Sold-out cloud servers</h2>
					<p>
						The auction has dedicated servers only. Hetzner Cloud servers (VPS) have fixed prices,
						but popular types sell out in some locations, and there is no waiting list.
					</p>
					<p>
						<a href="/cloud-status">Cloud availability</a> shows which type is in stock where, checked
						every minute. Pick the cell for a type and a location to see how often it came back in the
						last 30 days and how long it stayed:
					</p>
					<ul>
						<li>
							<strong>It comes back several times a day:</strong> set an alert and be ready to order.
						</li>
						<li><strong>It has been gone for weeks:</strong> choose another type or location.</li>
					</ul>
				</section>

				<section id="alerts" class="scroll-mt-24">
					<h2>Alerts</h2>
					<p>
						Alerts are free and need an account, which only takes an email address. They reach you
						by email, in your browser, on Discord or by webhook, usually within minutes. For Discord
						or a webhook, enter its address in your <a href="/settings">settings</a> first.
					</p>
					<p>
						Good offers are often gone within minutes. Tick “Browser” in an alert to get a
						notification on your screen the moment it fires. It does not replace the email. It
						arrives also while Server Radar is closed; on a computer, the browser has to be running.
						If your device is offline for longer than about 10 minutes, a price notification is
						dropped, because the server is probably gone. On an iPhone or iPad, add Server Radar to
						the Home Screen first: your
						<a href="/settings#notifications">settings</a> show how.
					</p>
					<ul>
						<li>
							<strong>Price alerts</strong> fire when a server matches your search at your price or
							less. Set up a <a href="/analyze">search</a>, press “Alert me” and name the price. To
							watch for a server like one that is listed, open that server and press “Alert me”
							there.
						</li>
						<li>
							<strong>Cloud alerts</strong> fire when a server type becomes available, or sells out,
							in the locations you choose. Press “Create cloud alert” under
							<a href="/cloud-status">Cloud availability</a>.
						</li>
					</ul>
					<p>
						An alert fires once: a price alert then closes, and a cloud alert pauses until you
						re-arm it. You can also ask it to keep watching for 30 days. Emails are then limited: up
						to three a day for a price alert, and one every 8 hours for a cloud alert. The other
						ways have no limit.
					</p>
				</section>

				<section id="mcp" class="scroll-mt-24">
					<h2>AI assistants (MCP)</h2>
					<p>
						Claude and other assistants that support the
						<a href="https://modelcontextprotocol.io" rel="noopener noreferrer">
							Model Context Protocol
						</a>
						can search the same live data. In Claude, open Settings → Connectors → Add custom connector
						and enter this address. Other clients take the same one:
					</p>
					<p><code>https://radar.iodev.org/mcp</code></p>
					<p>
						Then ask, for example, “What is the cheapest 64&nbsp;GB EPYC in Falkenstein?”, “Is that
						a good price for it?” or “Which cloud types are sold out in Helsinki?”
					</p>
					<ul>
						<li><strong>Searching</strong> needs no account.</li>
						<li>
							<strong>Managing alerts</strong> does. The alert tools appear once you connect your
							account in the assistant’s connector settings, where you approve what it may do. You
							can withdraw that in your <a href="/settings">settings</a>.
						</li>
						<li>
							<strong>Prices</strong> for auction servers are before VAT and include the IPv4 address.
							Cloud prices list the address separately.
						</li>
					</ul>
				</section>
			</article>
		</div>
	</div>
</div>
