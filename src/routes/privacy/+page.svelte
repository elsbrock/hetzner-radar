<script lang="ts">
	import Seo from '#lib/components/shell/Seo.svelte';
	import PageHeader from '#lib/ui/PageHeader.svelte';
</script>

<Seo
	title="Privacy Policy"
	description="How Server Radar handles your data: local browser storage for filters and settings, optional accounts via magic link, and what alert emails contain."
	path="/privacy"
/>

<div class="mx-auto max-w-7xl px-4 pb-16 sm:px-6">
	<PageHeader title="Privacy Policy" />

	<div class="max-w-3xl pt-8">
		<div class="prose-ui">
			<section>
				<p>
					This Privacy Policy outlines how <strong>Server Radar</strong> collects, uses, and protects
					your data. By using Server Radar, you agree to the practices described in this policy.
				</p>
			</section>

			<section>
				<h2>1. Information We Collect</h2>

				<h3>1.1. Your Data on Your Device</h3>
				<p>
					When you use Server Radar, we store certain settings and preferences directly on your
					device using localStorage. This enhances your experience by remembering your preferences
					and settings.
				</p>
				<ul>
					<li>
						<strong>What We Store:</strong> Website settings, such as the theme and how prices are shown.
					</li>
					<li>
						<strong>Your Control:</strong> You can change these settings at any time, and delete them
						by clearing this site's data in your browser.
					</li>
				</ul>

				<h3>1.2. Account Information</h3>
				<p>
					To access certain features like alerting, users can create an account by signing in via a
					magic link sent to their email address.
				</p>
				<ul>
					<li>
						<strong>Sign-Up Process:</strong> Users can sign in using a magic link sent to their email.
						No password is required.
					</li>
					<li>
						<strong>Data Collected:</strong> Only the user's email address is collected for authentication
						purposes and to send alerting emails if opted in.
					</li>
					<li>
						<strong>Email Usage:</strong> Email addresses are used solely for authentication and sending
						alert notifications. We do not share or sell your email address to any third parties.
					</li>
					<li>
						<strong>Opt-In Emails:</strong> Receiving alerting emails is entirely optional. Users can
						choose to opt-in or opt-out at any time.
					</li>
					<li>
						<strong>Links in Alert Emails:</strong> An alert email has a link to keep its alerts watching
						or stop them without signing in. When you use it, we store what you chose, such as that you
						got a server, to learn whether alerts help. Whoever has the email can use its link for 30
						days.
					</li>
					<li>
						<strong>Account Deletion:</strong> Users have the ability to delete their account at any time
						via self-service. Deleting your account will also remove all associated data from our servers.
					</li>
				</ul>

				<h3>1.3. Information Automatically Collected</h3>

				<h4 class="mt-6 mb-2 font-semibold text-ink">Hosted on Cloudflare Pages</h4>
				<p>
					Server Radar is now hosted on <a href="https://www.cloudflare.com/" class="link">
						Cloudflare Pages
					</a>. Cloudflare may automatically collect certain information when you visit our site,
					including:
				</p>
				<ul>
					<li>
						<strong>IP Address:</strong> Helps us understand where our visitors are coming from.
					</li>
					<li>
						<strong>Browser Type & Operating System:</strong> Assists in optimizing the website's performance
						across different devices and browsers.
					</li>
				</ul>
				<p>
					For more details, please refer to
					<a href="https://www.cloudflare.com/privacypolicy" class="link">
						Cloudflare's Privacy Policy
					</a>.
				</p>

				<h4 class="mt-6 mb-2 font-semibold text-ink">Cloudflare Web Analytics</h4>
				<p>
					We utilize
					<a href="https://www.cloudflare.com/products/web-analytics/" class="link">
						Cloudflare Web Analytics
					</a>
					to gain further insights into how visitors interact with Server Radar.
				</p>
				<ul>
					<li>
						<strong>Data Collected:</strong> Usage statistics such as page views and user interactions
						without storing personal data.
					</li>
					<li>
						<strong>Privacy Commitment:</strong> Cloudflare Web Analytics is designed to respect user
						privacy by not collecting personally identifiable information.
					</li>
					<li>
						<strong>Data Storage:</strong> All analytics data is securely stored in accordance with Cloudflare's
						policies, which comply with GDPR regulations.
					</li>
				</ul>
				<p>
					Learn more about Cloudflare Web Analytics' privacy practices
					<a href="https://developers.cloudflare.com/web-analytics/privacy/" class="link">here</a>.
				</p>
			</section>

			<section>
				<h2>2. Cookies</h2>
				<p>
					We respect your privacy and do not set any cookies on your browser when you visit Server
					Radar. This means we do not track your browsing activities across other websites.
				</p>
			</section>

			<section>
				<h2>3. How We Use Your Information</h2>
				<p>The information we collect is used solely to enhance your experience on Server Radar:</p>
				<ul>
					<li>
						<strong>Performance Monitoring:</strong> Ensuring the website runs smoothly and efficiently.
					</li>
					<li>
						<strong>User Experience Improvement:</strong> Understanding how you interact with the site
						to make it more user-friendly.
					</li>
					<li>
						<strong>Alerting Services:</strong> Providing alert notifications based on your preferences
						if you opt-in.
					</li>
					<li>
						<strong>Analytics:</strong> Analyzing usage patterns to improve our services using Cloudflare
						Web Analytics.
					</li>
					<li>
						<strong>No Commercial Use:</strong> We do not use your data for advertising or share it with
						third parties.
					</li>
				</ul>
				<p>
					Additionally, the search filters you save locally help us provide a more tailored
					experience based on your preferences.
				</p>
			</section>

			<section>
				<h2>4. Data Retention and Deletion</h2>
				<p>
					We retain your personal data only for as long as necessary to provide you with our
					services or to comply with legal obligations:
				</p>
				<ul>
					<li>
						<strong>Account Data:</strong> Your email address and associated account information are retained
						until you choose to delete your account.
					</li>
					<li>
						<strong>Deletion:</strong> You can delete your account and all associated data at any time
						via our self-service interface.
					</li>
				</ul>
			</section>

			<section>
				<h2>5. Third-Party Services</h2>
				<p>
					Our website may contain links to third-party websites or services. Please note that this
					Privacy Policy does not cover the practices of these external sites. We encourage you to
					review the privacy policies of any third parties you interact with through Server Radar.
				</p>
			</section>

			<section>
				<h2>6. Your Privacy Rights</h2>
				<p>Under the GDPR, you have certain rights regarding your personal data:</p>
				<ul>
					<li>
						<strong>Right to Access:</strong> You can request access to the personal data we hold about
						you.
					</li>
					<li>
						<strong>Right to Rectification:</strong> You can request correction of any inaccurate personal
						data.
					</li>
					<li>
						<strong>Right to Erasure:</strong> You can request deletion of your personal data, which can
						be done through our account deletion feature.
					</li>
					<li>
						<strong>Right to Restrict Processing:</strong> You can request that we limit the processing
						of your personal data.
					</li>
					<li>
						<strong>Right to Data Portability:</strong> You can request a copy of your personal data in
						a structured, commonly used format.
					</li>
					<li>
						<strong>Right to Object:</strong> You can object to the processing of your personal data for
						certain purposes.
					</li>
				</ul>
				<p>
					To exercise any of these rights, please contact us using the information provided in the
					"Contact Us" section below.
				</p>
			</section>

			<section>
				<h2>7. Security of Your Data</h2>
				<p>
					We implement appropriate technical and organizational measures to protect your personal
					data against unauthorized access, loss, or destruction. However, no method of transmission
					over the internet or electronic storage is completely secure, and we cannot guarantee
					absolute security.
				</p>
			</section>

			<section>
				<h2>8. Open Source Commitment</h2>
				<p>
					Server Radar is an open-source project, and our source code is publicly available on
					<a href="https://github.com/elsbrock/hetzner-radar" class="link">GitHub</a>. We believe in
					transparency and invite you to review our code or contribute to its development.
				</p>
			</section>

			<section>
				<h2>9. Changes to This Privacy Policy</h2>
				<p>
					We may update this Privacy Policy periodically to reflect changes in our practices or for
					other operational, legal, or regulatory reasons. Any updates will be posted on this page
					with a revised "Last Updated" date.
				</p>
				<p>
					Your continued use of Server Radar after any changes indicates your acceptance of the
					updated policy.
				</p>
			</section>

			<section>
				<h2>10. Contact</h2>
				<p>
					For questions about this Privacy Policy or data practices, please use the
					<a href="/contact" class="link">Contact Page</a>.
				</p>
			</section>

			<p class="text-sm text-ink-3">Last Updated: November 4th, 2024</p>
		</div>
	</div>
</div>
