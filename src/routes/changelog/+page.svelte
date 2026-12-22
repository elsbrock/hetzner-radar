<script lang="ts">
	import { resolve } from '$app/paths';
	import Seo from '#lib/components/shell/Seo.svelte';
	import PageHeader from '#lib/ui/PageHeader.svelte';

	const canonical = 'https://radar.iodev.org/changelog';
	const ogImage = 'https://radar.iodev.org/og.png';
	const description =
		'Release notes for Server Radar: new features, filters, alerts, and data improvements across Hetzner auction and cloud server tracking, in reverse order.';

	type Entry = { headline: string; datePublished: string };
	const entries: Entry[] = [
		{ headline: 'Alerts in your browser', datePublished: '2026-12-22' },
		{ headline: 'CPU value and age over time', datePublished: '2026-12-20' },
		{ headline: 'Cloud prices, next to the auction', datePublished: '2026-12-19' },
		{ headline: 'Is the auction worth it right now?', datePublished: '2026-12-19' },
		{ headline: 'Alerts that keep watching', datePublished: '2026-12-19' },
		{ headline: 'Price history beyond 90 days', datePublished: '2026-12-07' },
		{ headline: 'Server Radar, rebuilt', datePublished: '2026-12-07' },
		{ headline: 'Ask your AI assistant about Hetzner servers', datePublished: '2026-07-26' },
		{ headline: 'Availability history, straight from the grid', datePublished: '2026-07-25' },
		{ headline: 'Webhook notifications for alerts', datePublished: '2026-07-24' },
		{ headline: 'New guide: the Hetzner server auction, explained', datePublished: '2026-07-23' },
		{ headline: 'Run your own SQL with the SQL Console', datePublished: '2026-06-17' },
		{
			headline: 'Availability heatmap shows uptime, not just in/out of stock',
			datePublished: '2026-06-16'
		},
		{ headline: 'Smarter configuration picks', datePublished: '2026-04-24' },
		{ headline: 'Availability timeline heatmap', datePublished: '2026-03-25' },
		{ headline: 'Cloud alerts that auto-disarm', datePublished: '2026-03-24' },
		{ headline: 'CPU specs and benchmark scores on every listing', datePublished: '2026-03-22' },
		{ headline: 'Standard dedicated server support', datePublished: '2026-01-03' },
		{ headline: 'Cloud status page redesign', datePublished: '2025-11-06' },
		{ headline: 'Cloud availability alerts', datePublished: '2025-06-03' },
		{ headline: 'Discord integration', datePublished: '2025-06-01' },
		{ headline: 'Statistics & sold price tracking', datePublished: '2025-05-06' },
		{ headline: 'Auction alert management', datePublished: '2025-05-02' },
		{ headline: 'Cloud server availability monitoring', datePublished: '2025-04-22' },
		// Older entries only have month-level granularity in the page copy.
		{ headline: 'Advanced filtering', datePublished: '2024-08-01' }
	];

	const blogJsonLd = {
		'@context': 'https://schema.org',
		'@type': 'Blog',
		name: 'Server Radar Changelog',
		description,
		url: canonical,
		publisher: {
			'@type': 'Person',
			name: 'Simon Elsbrock',
			url: 'https://radar.iodev.org/'
		},
		blogPost: entries.map((e) => ({
			'@type': 'BlogPosting',
			headline: e.headline,
			datePublished: e.datePublished,
			url: canonical,
			author: {
				'@type': 'Person',
				name: 'Simon Elsbrock'
			}
		}))
	};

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
				name: 'Changelog',
				item: canonical
			}
		]
	};
</script>

<Seo
	title="Changelog"
	{description}
	path="/changelog"
	image={ogImage}
	jsonLd={[breadcrumbJsonLd, blogJsonLd]}
/>

<div class="mx-auto max-w-7xl px-4 pb-16 sm:px-6">
	<PageHeader
		title="Changelog"
		lede="Noteworthy features and improvements to Server Radar, in reverse chronological order."
	/>

	<div class="max-w-3xl pt-8">
		<!-- 2026 -->
		<section class="mb-12">
			<h2 class="eyebrow mb-6 border-b border-line pb-2">2026</h2>
			<div class="space-y-8">
				<article class="sm:grid sm:grid-cols-[8.5rem_1fr] sm:gap-6">
					<time class="figure mb-1 block text-sm text-ink-3 sm:pt-0.5 sm:text-right">Dec 22</time>
					<div>
						<h3 class="mb-2 text-lg font-semibold text-ink">Alerts in your browser</h3>
						<p class="text-base text-ink-2">
							Half of the servers our price alerts announce are gone within minutes. Tick “Browser”
							in an <a href="/alerts" class="link">alert</a> and a notification appears on your screen
							the moment it fires, even with Server Radar closed; on a computer, the browser has to be
							running. It does not replace the email. On an iPhone or iPad, add Server Radar to the Home
							Screen first.
						</p>
					</div>
				</article>
				<article class="sm:grid sm:grid-cols-[8.5rem_1fr] sm:gap-6">
					<time class="figure mb-1 block text-sm text-ink-3 sm:pt-0.5 sm:text-right">Dec 20</time>
					<div>
						<h3 class="mb-2 text-lg font-semibold text-ink">CPU value and age over time</h3>
						<p class="text-base text-ink-2">
							The <a href="/statistics" class="link">statistics</a> have a new section on CPUs: what
							the cheapest 1,000 Geekbench points cost each day, AMD against Intel, and how old the
							CPUs in the auction are, by the year each came out. A small 90-day price line now sits
							beside the servers in the <a href="/analyze" class="link">search</a>, on
							<a href="/configurations" class="link">Best deals</a> and on the
							<a href="/servers/cpu" class="link">CPU pages</a>, so you can see at a glance whether
							a price is low for its machine.
						</p>
					</div>
				</article>
				<article class="sm:grid sm:grid-cols-[8.5rem_1fr] sm:gap-6">
					<time class="figure mb-1 block text-sm text-ink-3 sm:pt-0.5 sm:text-right">Dec 19</time>
					<div>
						<h3 class="mb-2 text-lg font-semibold text-ink">Cloud prices, next to the auction</h3>
						<p class="text-base text-ink-2">
							<a href="/cloud-status" class="link">Cloud availability</a> now shows what each server
							type costs in each location, and from what size a dedicated server from the auction is
							the cheaper choice. Set a memory or CPU size in the
							<a href="/analyze" class="link">search</a>, and it shows the closest Hetzner Cloud
							types beside the servers it found.
						</p>
					</div>
				</article>
				<article class="sm:grid sm:grid-cols-[8.5rem_1fr] sm:gap-6">
					<time class="figure mb-1 block text-sm text-ink-3 sm:pt-0.5 sm:text-right">Dec 19</time>
					<div>
						<h3 class="mb-2 text-lg font-semibold text-ink">Is the auction worth it right now?</h3>
						<p class="text-base text-ink-2">
							<a href="/configurations" class="link">Best deals</a> now answers that for five common
							needs: storage, memory, NVMe, many cores and a fast CPU. Each shows the cheapest
							auction server next to Hetzner’s cheapest standard one, and what the auction usually
							costs. The
							<a href="/analyze" class="link">search</a> shows what is available now and keeps price history
							in its own tab. It can sort by how close a server is to its 90-day low or show only servers
							below their usual price, and a server’s details list comparable machines and CPUs.
						</p>
					</div>
				</article>
				<article class="sm:grid sm:grid-cols-[8.5rem_1fr] sm:gap-6">
					<time class="figure mb-1 block text-sm text-ink-3 sm:pt-0.5 sm:text-right">Dec 19</time>
					<div>
						<h3 class="mb-2 text-lg font-semibold text-ink">Alerts that keep watching</h3>
						<p class="text-base text-ink-2">
							A <a href="/alerts" class="link">price alert</a> no longer has to close when it fires. Ask
							it to keep watching and it tells you about every new matching server for 30 days, each one
							once: by email up to three times a day, on Discord and webhooks without a limit. An alert
							that has already fired can be set up again from its list of servers.
						</p>
						<p class="mt-3 text-base text-ink-2">
							<a href="/alerts?tab=cloud-alerts" class="link">Cloud alerts</a> can do the same: instead
							of pausing after the first change, they stay on for 30 days. Discord and webhooks tell you
							every time. Cloud stock can change many times a day, so an email comes at most every 8 hours
							and then also names what came back in between and is still in stock. To switch on an alert
							that is paused, choose Re-arm.
						</p>
					</div>
				</article>
				<article class="sm:grid sm:grid-cols-[8.5rem_1fr] sm:gap-6">
					<time class="figure mb-1 block text-sm text-ink-3 sm:pt-0.5 sm:text-right">Dec 7</time>
					<div>
						<h3 class="mb-2 text-lg font-semibold text-ink">Price history beyond 90 days</h3>
						<p class="text-base text-ink-2">
							The price chart under every <a href="/analyze" class="link">search</a> and the
							<a href="/statistics" class="link">Statistics</a> page now reach back further than 90 days:
							pick 1 year or All, back to May 2025. Days before September 2026 are rebuilt from the price
							changes the old site recorded, which can miss a server on the days it kept its price; a
							note under the chart says where that applies.
						</p>
					</div>
				</article>
				<article class="sm:grid sm:grid-cols-[8.5rem_1fr] sm:gap-6">
					<time class="figure mb-1 block text-sm text-ink-3 sm:pt-0.5 sm:text-right">Dec 7</time>
					<div>
						<h3 class="mb-2 text-lg font-semibold text-ink">Server Radar, rebuilt</h3>
						<p class="text-base text-ink-2">
							A new site under the same address. The auction is now checked every minute instead of
							every five, so alerts arrive sooner. Pages no longer download a database into your
							browser, so they load faster, especially on a phone. Locations pick as country, city
							and datacenter, and CPUs as vendor, family and model. Each part of a search shows
							above the results, with how many more servers you would see without it, and every
							auction server says how its price compares with what that machine usually costs. The
							<a href="/servers/cpu" class="link">CPU index</a> maps every CPU's price against its
							benchmark and marks the fastest at each price. The SQL Console is gone; the daily
							prices behind it are an
							<a href="/data/history.json" class="link">open dataset</a> instead. Your account, alerts
							and shared search links carry over unchanged.
						</p>
					</div>
				</article>
				<article class="sm:grid sm:grid-cols-[8.5rem_1fr] sm:gap-6">
					<time class="figure mb-1 block text-sm text-ink-3 sm:pt-0.5 sm:text-right">Jul 26</time>
					<div>
						<h3 class="mb-2 text-lg font-semibold text-ink">
							Ask your AI assistant about Hetzner servers
						</h3>
						<p class="text-base text-ink-2">
							Server Radar now speaks the Model Context Protocol, so Claude and other MCP clients
							can search the auction directly — "cheapest 64&nbsp;GB EPYC in Falkenstein", "servers
							with exactly three disks under €50". Searching needs no account. Connect one and your
							assistant can also create and manage price and cloud availability alerts, after you
							approve exactly what it may do; access is revocable any time from
							<a href="/settings" class="link">Settings</a>. See the
							<a href="/guide#mcp" class="link">guide</a> to connect.
						</p>
					</div>
				</article>
				<article class="sm:grid sm:grid-cols-[8.5rem_1fr] sm:gap-6">
					<time class="figure mb-1 block text-sm text-ink-3 sm:pt-0.5 sm:text-right">Jul 25</time>
					<div>
						<h3 class="mb-2 text-lg font-semibold text-ink">
							Availability history, straight from the grid
						</h3>
						<p class="text-base text-ink-2">
							On <a href="/cloud-status" class="link">Cloud Status</a>, click any server type,
							location column or single cell to open its availability history right below the table
							— no more picking the same thing twice from a separate dropdown. The heatmap also
							gained previous/next buttons to step back through earlier intervals.
						</p>
					</div>
				</article>
				<article class="sm:grid sm:grid-cols-[8.5rem_1fr] sm:gap-6">
					<time class="figure mb-1 block text-sm text-ink-3 sm:pt-0.5 sm:text-right">Jul 24</time>
					<div>
						<h3 class="mb-2 text-lg font-semibold text-ink">Webhook notifications for alerts</h3>
						<p class="text-base text-ink-2">
							Price and cloud availability alerts can now call your own HTTPS endpoint with a JSON
							payload — perfect for home automation, ntfy, or custom bots. Configure the endpoint in
							<a href="/settings" class="link">Settings</a>, then enable it per alert.
						</p>
					</div>
				</article>
				<article class="sm:grid sm:grid-cols-[8.5rem_1fr] sm:gap-6">
					<time class="figure mb-1 block text-sm text-ink-3 sm:pt-0.5 sm:text-right">Jul 23</time>
					<div>
						<h3 class="mb-2 text-lg font-semibold text-ink">
							New guide: the Hetzner server auction, explained
						</h3>
						<p class="text-base text-ink-2">
							A new <a href="/guide" class="link">guide page</a> covers how the Hetzner server auction
							works, what happened to prices in 2026, and how to get the most out of Server Radar — from
							the auction search and cloud availability tracking to price alerts.
						</p>
					</div>
				</article>
				<article class="sm:grid sm:grid-cols-[8.5rem_1fr] sm:gap-6">
					<time class="figure mb-1 block text-sm text-ink-3 sm:pt-0.5 sm:text-right">Jun 17</time>
					<div>
						<h3 class="mb-2 text-lg font-semibold text-ink">
							Run your own SQL with the SQL Console
						</h3>
						<p class="text-base text-ink-2">
							Query the auction dataset right from the data pages: a floating button opens a SQL
							console with syntax highlighting, schema-aware autocomplete, and CSV/JSON export.
							Ready-made views cover current listings and price history, with IPv4, VAT, and
							currency already applied. Everything runs in your browser — instant and private.
						</p>
					</div>
				</article>
				<article class="sm:grid sm:grid-cols-[8.5rem_1fr] sm:gap-6">
					<time class="figure mb-1 block text-sm text-ink-3 sm:pt-0.5 sm:text-right">Jun 16</time>
					<div>
						<h3 class="mb-2 text-lg font-semibold text-ink">
							Availability heatmap shows uptime, not just in/out of stock
						</h3>
						<p class="text-base text-ink-2">
							Cells in the Cloud Status availability chart are now shaded by how much of the period
							a server type was actually in stock — so a day with one brief restock no longer reads
							the same as a fully available one.
						</p>
					</div>
				</article>
				<article class="sm:grid sm:grid-cols-[8.5rem_1fr] sm:gap-6">
					<time class="figure mb-1 block text-sm text-ink-3 sm:pt-0.5 sm:text-right">Apr 24</time>
					<div>
						<h3 class="mb-2 text-lg font-semibold text-ink">Smarter configuration picks</h3>
						<p class="text-base text-ink-2">
							The Configurations page now ranks deals by what actually matters instead of absolute
							price alone: best price/performance (€ per Geekbench 5 multicore point), cheapest
							absolute with ancient hardware filtered out, and best € per core, GB of RAM, and TB of
							NVMe or bulk storage.
						</p>
					</div>
				</article>
				<article class="sm:grid sm:grid-cols-[8.5rem_1fr] sm:gap-6">
					<time class="figure mb-1 block text-sm text-ink-3 sm:pt-0.5 sm:text-right">Mar 25</time>
					<div>
						<h3 class="mb-2 text-lg font-semibold text-ink">Availability timeline heatmap</h3>
						<p class="text-base text-ink-2">
							The Cloud Status page shows exactly when each server type was in and out of stock
							across every location over the past 24 hours, 7 days, or 30 days — good for spotting
							the windows when your target type usually frees up.
						</p>
					</div>
				</article>
				<article class="sm:grid sm:grid-cols-[8.5rem_1fr] sm:gap-6">
					<time class="figure mb-1 block text-sm text-ink-3 sm:pt-0.5 sm:text-right">Mar 24</time>
					<div>
						<h3 class="mb-2 text-lg font-semibold text-ink">Cloud alerts that auto-disarm</h3>
						<p class="text-base text-ink-2">
							When a cloud availability alert fires it switches itself off, so you aren't pinged
							repeatedly while the server is still available. Re-arm it whenever you want to watch
							again.
						</p>
					</div>
				</article>
				<article class="sm:grid sm:grid-cols-[8.5rem_1fr] sm:gap-6">
					<time class="figure mb-1 block text-sm text-ink-3 sm:pt-0.5 sm:text-right">Mar 22</time>
					<div>
						<h3 class="mb-2 text-lg font-semibold text-ink">
							CPU specs and benchmark scores on every listing
						</h3>
						<p class="text-base text-ink-2">
							Every server card shows cores, threads, CPU generation, and Geekbench 5 scores. Sort
							by CPU score to find the strongest processor within your budget.
						</p>
					</div>
				</article>
				<article class="sm:grid sm:grid-cols-[8.5rem_1fr] sm:gap-6">
					<time class="figure mb-1 block text-sm text-ink-3 sm:pt-0.5 sm:text-right">Jan 3</time>
					<div>
						<h3 class="mb-2 text-lg font-semibold text-ink">Standard dedicated server support</h3>
						<p class="text-base text-ink-2">
							Browse Hetzner's standard dedicated servers alongside auction listings in one
							filterable view, with badges to tell them apart and direct links to Hetzner's product
							pages.
						</p>
					</div>
				</article>
			</div>
		</section>

		<!-- 2025 -->
		<section class="mb-12">
			<h2 class="eyebrow mb-6 border-b border-line pb-2">2025</h2>
			<div class="space-y-8">
				<article class="sm:grid sm:grid-cols-[8.5rem_1fr] sm:gap-6">
					<time class="figure mb-1 block text-sm text-ink-3 sm:pt-0.5 sm:text-right">Nov 6</time>
					<div>
						<h3 class="mb-2 text-lg font-semibold text-ink">Cloud status page redesign</h3>
						<p class="text-base text-ink-2">
							Summary cards for overall availability and scarcest types, interactive filters,
							collapsible server groups, and a mobile-friendly availability matrix.
						</p>
					</div>
				</article>
				<article class="sm:grid sm:grid-cols-[8.5rem_1fr] sm:gap-6">
					<time class="figure mb-1 block text-sm text-ink-3 sm:pt-0.5 sm:text-right">Jun 3</time>
					<div>
						<h3 class="mb-2 text-lg font-semibold text-ink">Cloud availability alerts</h3>
						<p class="text-base text-ink-2">
							Get notified when your preferred cloud server type becomes available in a specific
							location.
						</p>
					</div>
				</article>
				<article class="sm:grid sm:grid-cols-[8.5rem_1fr] sm:gap-6">
					<time class="figure mb-1 block text-sm text-ink-3 sm:pt-0.5 sm:text-right">Jun 1</time>
					<div>
						<h3 class="mb-2 text-lg font-semibold text-ink">Discord integration</h3>
						<p class="text-base text-ink-2">
							Receive auction and cloud availability alerts directly in your Discord server via
							webhooks, alongside or instead of email.
						</p>
					</div>
				</article>
				<article class="sm:grid sm:grid-cols-[8.5rem_1fr] sm:gap-6">
					<time class="figure mb-1 block text-sm text-ink-3 sm:pt-0.5 sm:text-right">May 6</time>
					<div>
						<h3 class="mb-2 text-lg font-semibold text-ink">Statistics & sold price tracking</h3>
						<p class="text-base text-ink-2">
							Sold auction prices are now tracked and shown on the statistics page, with price
							trends and volume comparisons — what servers actually sell for, not just asking
							prices.
						</p>
					</div>
				</article>
				<article class="sm:grid sm:grid-cols-[8.5rem_1fr] sm:gap-6">
					<time class="figure mb-1 block text-sm text-ink-3 sm:pt-0.5 sm:text-right">May 2</time>
					<div>
						<h3 class="mb-2 text-lg font-semibold text-ink">Auction alert management</h3>
						<p class="text-base text-ink-2">
							Track and manage your auction alerts with a detailed history of which servers matched
							and when.
						</p>
					</div>
				</article>
				<article class="sm:grid sm:grid-cols-[8.5rem_1fr] sm:gap-6">
					<time class="figure mb-1 block text-sm text-ink-3 sm:pt-0.5 sm:text-right">Apr 22</time>
					<div>
						<h3 class="mb-2 text-lg font-semibold text-ink">
							Cloud server availability monitoring
						</h3>
						<p class="text-base text-ink-2">
							Live monitoring of Hetzner cloud server availability across all locations, with
							color-coded indicators designed to work for color-blind users too.
						</p>
					</div>
				</article>
			</div>
		</section>

		<!-- 2024 -->
		<section>
			<h2 class="eyebrow mb-6 border-b border-line pb-2">2024</h2>
			<div class="space-y-8">
				<article class="sm:grid sm:grid-cols-[8.5rem_1fr] sm:gap-6">
					<time class="figure mb-1 block text-sm text-ink-3 sm:pt-0.5 sm:text-right">Aug</time>
					<div>
						<h3 class="mb-2 text-lg font-semibold text-ink">Advanced filtering</h3>
						<p class="text-base text-ink-2">
							Where it all started: dual range sliders, a recently-seen filter, and shareable filter
							URLs for the auction search.
						</p>
					</div>
				</article>
			</div>
		</section>

		<div class="mt-12 text-center">
			<p class="text-sm text-ink-2">
				Want to suggest a feature or report a bug?
				<a href={resolve('contact')} class="link">Get in touch</a>
			</p>
		</div>
	</div>
</div>
