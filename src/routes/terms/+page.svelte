<script lang="ts">
	import Seo from '#lib/components/shell/Seo.svelte';
	import { DATASET_TERMS } from '#lib/dataset.ts';
	import { OPERATOR } from '#lib/operator.ts';
	import PageHeader from '#lib/ui/PageHeader.svelte';
</script>

<Seo
	title="Terms of Service"
	description="Terms of service for Server Radar, the independent price and availability tracker for the Hetzner server auction."
	path="/terms"
/>

<div class="mx-auto max-w-7xl px-4 pb-16 sm:px-6">
	<PageHeader title="Terms of Service">
		<p class="text-sm text-ink-3">Last updated: December 22, 2026</p>
	</PageHeader>

	<div class="max-w-3xl pt-8">
		<div class="prose-ui">
			<section>
				<h2>1. Who these terms are between</h2>
				<p>
					"We" are the operator of Server Radar, named in the <a href="/imprint">imprint</a>. These
					terms apply to your use of the site, its alerts, its MCP server and its dataset. You
					accept them when you create an account.
				</p>
				<p>
					Server Radar is an independent project. It is not affiliated with, endorsed by or
					sponsored by Hetzner.
				</p>
			</section>

			<section>
				<h2>2. What Server Radar does</h2>
				<p>
					Server Radar shows prices and availability of Hetzner's dedicated servers and cloud
					servers, now and over time, and sends alerts by email, browser notification, Discord or
					webhook. It is free of charge. We do not sell or broker servers: if you order one, your
					contract is with Hetzner alone, on Hetzner's terms.
				</p>
			</section>

			<section>
				<h2>3. Your account</h2>
				<ul>
					<li>
						You can use the site without an account. Alerts need one. The contract for it is
						concluded when you first sign in with the one-time code we email you.
					</li>
					<li>
						If you are a minor, you need your legal guardian's permission to create an account.
					</li>
					<li>Each person may have one account.</li>
					<li>
						Keep access to your mailbox safe, since the codes we send there open your account. An
						alert email also has a link that changes its alerts without signing in, for 30 days.
						Whoever has the email can use it.
					</li>
				</ul>
			</section>

			<section>
				<h2>4. Alerts, webhooks and connected apps</h2>
				<ul>
					<li>
						Alerts are sent on a best-effort basis. They can be late or fail to arrive, and a server
						can be gone by the time you read about it.
					</li>
					<li>
						Enter only Discord and webhook addresses that are yours or that you are allowed to use.
					</li>
					<li>
						An app you connect over MCP acts on your behalf and can change your alerts within what
						you allowed. You can disconnect it in your settings.
					</li>
				</ul>
			</section>

			<section>
				<h2>5. What is not allowed</h2>
				<ul>
					<li>using Server Radar for anything illegal,</li>
					<li>attacking or overloading it, or getting around its limits or access controls,</li>
					<li>using alerts to send unwanted messages to others,</li>
					<li>using someone else's account or email address without permission.</li>
				</ul>
				<p>
					Automated access through the MCP server and the dataset is welcome at a reasonable rate.
				</p>
			</section>

			<section>
				<h2>6. The dataset</h2>
				<p>
					These terms apply to the <a href="/statistics">open dataset</a>:
				</p>
				<ul>
					{#each DATASET_TERMS as term (term)}
						<li>{term}</li>
					{/each}
				</ul>
				<p>
					Rights the law gives you regardless of our permission are unaffected. The source code has
					its own license, which is in its repository.
				</p>
			</section>

			<section>
				<h2>7. Availability and accuracy</h2>
				<p>
					We run Server Radar with care, but do not promise that it is always available. Prices and
					availability come from Hetzner and can be out of date, incomplete or wrong. Check them
					with Hetzner before you order. We may change or discontinue features. Your statutory
					rights are unaffected.
				</p>
			</section>

			<section>
				<h2>8. Liability</h2>
				<ul>
					<li>
						We are liable without limit for intent and gross negligence, for injury to life, body or
						health, under the German Product Liability Act (Produkthaftungsgesetz), and as far as we
						have given a guarantee or fraudulently concealed a defect.
					</li>
					<li>
						In cases of slight negligence, we are liable only for breach of an essential duty: one
						whose fulfilment makes the proper performance of the contract possible in the first
						place and on which you may regularly rely. Liability is then limited to the damage that
						is typical for this kind of contract and foreseeable.
					</li>
					<li>Otherwise, liability for slight negligence is excluded.</li>
					<li>The same applies to the liability of those who act for us.</li>
				</ul>
			</section>

			<section>
				<h2>9. Ending the contract</h2>
				<ul>
					<li>
						You can end it at any time, without notice, by deleting your account in the
						<a href="/settings">settings</a>.
					</li>
					<li>
						We can end it with 30 days' notice by email, for example if an account has long been
						unused or we shut down Server Radar.
					</li>
					<li>
						Both sides can end it without notice for good cause. For us, that includes a serious or
						repeated breach of section 5. Where reasonable, we warn you first. We may block an
						account for as long as needed to stop abuse, and tell you why.
					</li>
				</ul>
			</section>

			<section>
				<h2>10. Personal data</h2>
				<p>
					The <a href="/privacy">privacy policy</a> explains what data we process and why. It informs
					you and is not part of this contract.
				</p>
			</section>

			<section>
				<h2>11. Law and disputes</h2>
				<ul>
					<li>
						German law applies, excluding the UN Convention on Contracts for the International Sale
						of Goods. If you are a consumer living in another country, you keep the protection of
						that country's mandatory rules.
					</li>
					<li>The courts with jurisdiction are those the law provides for.</li>
					<li>
						We are neither willing nor obliged to take part in dispute resolution proceedings before
						a consumer arbitration board (§ 36 VSBG).
					</li>
					<li>If a provision of these terms is invalid, the others remain in effect.</li>
				</ul>
			</section>

			<section>
				<h2>12. Contact</h2>
				<p>
					Write to <a href="mailto:{OPERATOR.email}">{OPERATOR.email}</a>.
				</p>
			</section>
		</div>
	</div>
</div>
