<script lang="ts">
	import Seo from '#lib/components/shell/Seo.svelte';
	import { OPERATOR } from '#lib/operator.ts';
	import PageHeader from '#lib/ui/PageHeader.svelte';
</script>

<Seo
	title="Privacy Policy"
	description="What data Server Radar processes, why, on what legal basis, who receives it, how long it is kept, and your rights under the GDPR."
	path="/privacy"
/>

<div class="mx-auto max-w-7xl px-4 pb-16 sm:px-6">
	<PageHeader title="Privacy Policy">
		<p class="text-sm text-ink-3">Last updated: December 22, 2026</p>
	</PageHeader>

	<div class="max-w-3xl pt-8">
		<div class="prose-ui">
			<section>
				<p>
					You can use Server Radar without an account. An account is needed only for alerts. We show
					no advertising and do not sell your data.
				</p>
			</section>

			<section>
				<h2>1. Who is responsible</h2>
				<p>
					The controller under the General Data Protection Regulation (GDPR) is the operator of
					Server Radar. Name and postal address are in the <a href="/imprint">imprint</a>. Email:
					<a href="mailto:{OPERATOR.email}">{OPERATOR.email}</a>.
				</p>
			</section>

			<section>
				<h2>2. When you visit the site</h2>

				<h3>Delivering and protecting the site</h3>
				<p>
					The site runs on Cloudflare. Each request carries technical data: your IP address, the
					time, the address requested, the referring page, and your browser and operating system. We
					need it to deliver the site, find faults and fend off abuse. For example, we limit how
					often one network can ask for a sign-in code. Our request logs are kept for up to 7 days.
					Your browser may also report failed connections to Cloudflare.
				</p>
				<p>
					Legal basis: Art. 6(1)(f) GDPR. Our legitimate interest is a site that is secure and
					works.
				</p>

				<h3>Visitor statistics</h3>
				<p>
					We use Cloudflare Web Analytics to see which pages are used and how fast they load. Your
					browser loads a script from Cloudflare and sends it the page address, the referring page,
					loading times and technical data about the browser. According to Cloudflare, it stores
					nothing on your device and does not fingerprint visitors to show these statistics.
				</p>
				<p>
					Legal basis: Art. 6(1)(f) GDPR. Our legitimate interest is improving the site with
					aggregate figures.
				</p>
			</section>

			<section>
				<h2>3. Cookies and storage on your device</h2>
				<ul>
					<li>
						<strong>Session cookie:</strong> set only when you sign in, to keep you signed in. It lasts
						30 days, is renewed while you use the site, and is deleted when you sign out.
					</li>
					<li>
						<strong>Settings (localStorage):</strong> your theme, country for VAT, currency, IPv4 price
						setting and the last news you dismissed. They stay in your browser until you clear this site's
						data.
					</li>
					<li>
						<strong>Browser notifications:</strong> only if you turn them on, a small script (service
						worker) that shows them and the address your browser gets for them. If you decline our offer
						to turn them on, we remember that in localStorage.
					</li>
				</ul>
				<p>
					All of these are strictly necessary for functions you ask for, so they need no consent (§
					25(2) no. 2 TDDDG). We set no advertising or tracking cookies.
				</p>
			</section>

			<section>
				<h2>4. When you have an account</h2>
				<p>We process:</p>
				<ul>
					<li>
						<strong>Account:</strong> your email address, a name derived from it for some older accounts,
						and when the account was created.
					</li>
					<li>
						<strong>Sign-in:</strong> the one-time codes we email you, and for each session its times,
						IP address and browser. Before we send a code, we check through Cloudflare's DNS service that
						the domain of your address accepts mail. Only the domain is sent.
					</li>
					<li>
						<strong>Alerts:</strong> your alerts, their history, the servers that matched and your notification
						settings, including any Discord or webhook address you enter.
					</li>
					<li>
						<strong>Connected apps:</strong> if you connect an AI assistant or other app over MCP, which
						app it is, what you allowed and its access tokens.
					</li>
				</ul>
				<p>
					Legal basis: Art. 6(1)(b) GDPR, the contract for your account. For the IP address and
					browser of a session it is Art. 6(1)(f) GDPR: our legitimate interest is protecting
					accounts from misuse. You are not obliged to give us your email address, but without it we
					cannot provide an account or alerts.
				</p>

				<h3>Browser notifications</h3>
				<p>
					If you turn on notifications in a browser, we store the address and keys it gives us for
					them, its name, such as “Firefox on Linux”, and when you added it. We need them to send
					you the notifications you asked for (Art. 6(1)(b) GDPR). We also store when a notification
					was sent, how many of your browsers it went to and whether it was clicked, to learn
					whether they help. That is our legitimate interest under Art. 6(1)(f) GDPR.
				</p>
				<h3>Links in alert emails</h3>
				<p>
					An alert email has a link to keep its alerts watching or stop them without signing in.
					Whoever has the email can use the link for 30 days, so take care when forwarding it. We
					carry out your choice under Art. 6(1)(b) GDPR. We also store your answer, such as that you
					got a server, to learn whether alerts help. That is our legitimate interest under Art.
					6(1)(f) GDPR.
				</p>
			</section>

			<section>
				<h2>5. When you contact us</h2>
				<p>
					If you write to us, we process your message and contact details to answer you (Art.
					6(1)(b) GDPR if it concerns your account, otherwise Art. 6(1)(f) GDPR, our legitimate
					interest in answering). GitHub and Discord process what you post there under their own
					privacy policies.
				</p>
			</section>

			<section>
				<h2>6. Who receives your data</h2>
				<ul>
					<li>
						<strong>Cloudflare, Inc.</strong>, 101 Townsend St., San Francisco, CA 94107, USA, hosts
						the site and its database, sends our emails and provides the visitor statistics, as our
						processor (Art. 28 GDPR). See
						<a href="https://www.cloudflare.com/privacypolicy/">Cloudflare's privacy policy</a>.
					</li>
					<li>
						<strong>IONOS SE</strong>, Elgendorfer Str. 57, 56410 Montabaur, Germany, rents us the
						server that passes emails you send us on to our mail server, as our processor. It stores
						no messages.
					</li>
					<li>
						<strong>Discord or your webhook's operator</strong> receives the content of your alerts, only
						if you enter such an address.
					</li>
					<li>
						<strong>Your browser's push service</strong>, run by its maker, such as Google, Mozilla,
						Microsoft or Apple, delivers browser notifications, only if you turn them on. We encrypt
						their content so that it cannot read it. It sees the address of your browser and when we
						send.
					</li>
					<li>
						<strong>Apps you connect</strong> can read and change your alerts within what you
						allowed. You can disconnect them in your <a href="/settings">settings</a>.
					</li>
				</ul>
				<p>
					Otherwise we pass on personal data only where the law requires it or where it is needed to
					establish or defend legal claims.
				</p>
			</section>

			<section>
				<h2>7. Transfers outside the EU</h2>
				<p>
					Cloudflare may process data in the USA and other countries. It is certified under the
					EU-U.S. Data Privacy Framework, for which the European Commission has decided that
					protection is adequate (Art. 45 GDPR). Where that does not apply, its data processing
					terms include the EU standard contractual clauses (Art. 46(2)(c) GDPR). You can read them
					in
					<a href="https://www.cloudflare.com/cloudflare-customer-dpa/">
						Cloudflare's data processing addendum
					</a>.
				</p>
				<p>
					If you enter a Discord or webhook address, turn on browser notifications, or connect an
					app, your alert data goes where that service is, which can be outside the EU. We send it
					there because you asked us to (Art. 49(1)(b) GDPR).
				</p>
			</section>

			<section>
				<h2>8. How long we keep it</h2>
				<ul>
					<li><strong>Request logs:</strong> up to 7 days.</li>
					<li>
						<strong>Sign-in codes:</strong> valid for 15 minutes, and removed afterwards during later
						sign-ins.
					</li>
					<li>
						<strong>Sessions:</strong> valid for 30 days unless renewed. The record of an expired session
						can remain until you delete your account.
					</li>
					<li>
						<strong>Account, alerts, alert history and answers from alert emails:</strong> until you delete
						your account. You can delete a single alert at any time; its history stays until then.
					</li>
					<li>
						<strong>Browsers for notifications:</strong> until you remove the browser in the settings,
						sign out in it, its push service reports that it is gone, or you delete your account. The
						record of notifications sent stays until you delete your account.
					</li>
					<li>
						<strong>Messages to us:</strong> until your matter is settled, or longer where the law requires
						it.
					</li>
				</ul>
				<p>
					Deleting your account in the <a href="/settings">settings</a> removes it and everything attached
					to it from our database at once. Database backups expire within 30 days.
				</p>
			</section>

			<section>
				<h2>9. Your rights</h2>
				<p>You have the right to:</p>
				<ul>
					<li>access your data (Art. 15 GDPR),</li>
					<li>have it corrected (Art. 16 GDPR),</li>
					<li>have it erased (Art. 17 GDPR),</li>
					<li>have its processing restricted (Art. 18 GDPR), and</li>
					<li>receive it in a portable format (Art. 20 GDPR).</li>
				</ul>
				<p>
					You can export your data and delete your account yourself in the
					<a href="/settings">settings</a>. For anything else, write to
					<a href="mailto:{OPERATOR.email}">{OPERATOR.email}</a>.
				</p>

				<h3>Right to object (Art. 21 GDPR)</h3>
				<p>
					<strong>
						Where we process your data on the basis of legitimate interests (Art. 6(1)(f) GDPR), you
						can object at any time on grounds relating to your particular situation. We then stop,
						unless we have compelling legitimate grounds that override your interests, or need the
						data for legal claims.
					</strong>
				</p>

				<h3>Right to complain</h3>
				<p>
					You can complain to a data protection supervisory authority, in particular where you live
					or work, or where you think the infringement took place (Art. 77 GDPR).
				</p>
			</section>

			<section>
				<h2>10. No automated decisions</h2>
				<p>We make no automated decisions about you and do no profiling (Art. 22 GDPR).</p>
			</section>

			<section>
				<h2>11. Changes</h2>
				<p>
					We update this policy when what we do with data changes. The current version is always on
					this page, with its date.
				</p>
			</section>
		</div>
	</div>
</div>
