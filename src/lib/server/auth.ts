import { getRequestEvent } from '$app/server';
import { sendMail } from '$lib/mail';
import { betterAuth, type BetterAuthOptions } from 'better-auth';
import { emailOTP, mcp } from 'better-auth/plugins';
import { sveltekitCookies } from 'better-auth/svelte-kit';

/**
 * Better Auth instance, built per request.
 *
 * An instance holds promises it creates on first use (its context, Kysely's
 * driver init). Shared across an isolate's requests, a promise created by a
 * request that ended before it settled can never settle elsewhere: every later
 * session lookup in that isolate failed with "Failed to get session" until the
 * isolate was recycled. Building one takes about a millisecond.
 */

/** Matches the legacy `email_verification_code` flow: 6 digits, 15 minutes. */
const OTP_LENGTH = 6;
const OTP_EXPIRY_SECONDS = 15 * 60;

/** Matches the legacy session policy: 30 day expiry, renewed at 15 days. */
const SESSION_EXPIRY_SECONDS = 60 * 60 * 24 * 30;
const SESSION_REFRESH_SECONDS = 60 * 60 * 24 * 15;

const DEFAULT_BASE_URL = 'https://radar.iodev.org';

/**
 * Better Auth mounts its routes by matching the request against `baseURL`, and
 * `isAuthPath()` rejects anything whose **origin** differs. A hardcoded
 * production URL therefore 404s every /api/auth/* route on localhost and on
 * preview deployments — auth appears to vanish entirely off production.
 *
 * So: prefer an explicit BETTER_AUTH_URL, otherwise adopt the origin of the
 * request being served. A given deployment only ever serves one origin.
 */
function resolveBaseUrl(env: PlatformEnv): string {
	if (env.BETTER_AUTH_URL) return env.BETTER_AUTH_URL;

	try {
		return getRequestEvent().url.origin;
	} catch {
		// Outside a request context (build, tests) there is no origin to read.
		return DEFAULT_BASE_URL;
	}
}

/**
 * `app.d.ts` hand-rolls a minimal `DB` interface that omits `exec`, so it does
 * not structurally satisfy Better Auth's `D1Database` union member. The runtime
 * object *is* a real D1Database — Better Auth detects it via `batch`/`exec`/
 * `prepare` and selects its built-in D1 dialect. This cast is types-only.
 */
type BetterAuthDatabase = NonNullable<BetterAuthOptions['database']>;

export type Auth = ReturnType<typeof createAuth>;

/** Keyed on the request event, so the hook and later calls in one request share an instance. */
const instances = new WeakMap<object, Auth>();

function createAuth(env: PlatformEnv) {
	return betterAuth({
		database: env.DB as unknown as BetterAuthDatabase,
		baseURL: resolveBaseUrl(env),
		secret: env.BETTER_AUTH_SECRET,

		// Sign-in is email OTP only — there are no passwords in this app.
		emailAndPassword: { enabled: false },

		/**
		 * The email-otp plugin's routes that send mail. The app never calls them
		 * over HTTP: the login form sends codes through `auth.api` behind its own
		 * limits (src/routes/auth/login). Left open, they would mail a code to
		 * any address with no limit we control. Server-side calls are unaffected.
		 */
		disabledPaths: [
			'/email-otp/send-verification-otp',
			'/email-otp/request-password-reset',
			'/email-otp/request-email-change',
			'/forget-password/email-otp'
		],

		/**
		 * Column mapping. Better Auth defaults to camelCase columns; this schema is
		 * snake_case throughout. The `database.casing` option is declared in Better
		 * Auth's types but never read at runtime (verified in 1.6.25), so the
		 * mapping has to be explicit per model.
		 */
		user: {
			modelName: 'user',
			fields: {
				emailVerified: 'email_verified',
				createdAt: 'created_at',
				updatedAt: 'updated_at'
			}
		},
		session: {
			modelName: 'session',
			fields: {
				userId: 'user_id',
				expiresAt: 'expires_at',
				ipAddress: 'ip_address',
				userAgent: 'user_agent',
				createdAt: 'created_at',
				updatedAt: 'updated_at'
			},
			expiresIn: SESSION_EXPIRY_SECONDS,
			updateAge: SESSION_REFRESH_SECONDS
		},
		account: {
			modelName: 'account',
			fields: {
				userId: 'user_id',
				accountId: 'account_id',
				providerId: 'provider_id',
				accessToken: 'access_token',
				refreshToken: 'refresh_token',
				accessTokenExpiresAt: 'access_token_expires_at',
				refreshTokenExpiresAt: 'refresh_token_expires_at',
				idToken: 'id_token',
				createdAt: 'created_at',
				updatedAt: 'updated_at'
			}
		},
		verification: {
			modelName: 'verification',
			fields: {
				expiresAt: 'expires_at',
				createdAt: 'created_at',
				updatedAt: 'updated_at'
			}
		},

		plugins: [
			emailOTP({
				otpLength: OTP_LENGTH,
				expiresIn: OTP_EXPIRY_SECONDS,
				// Existing users signed up without a code-based account record; allow
				// sign-in to create the account row on first use.
				disableSignUp: false,
				async sendVerificationOTP({ email, otp }) {
					await sendMail(env, {
						from: {
							name: 'Server Radar',
							email: 'no-reply@radar.iodev.org'
						},
						to: email,
						subject: `${otp} is your Server Radar sign-in code`,
						text: `Your sign-in code for Server Radar:

  ${otp}

It expires in 15 minutes. If you didn't try to sign in, ignore this email: without the code, nothing happens.

--
Server Radar · https://radar.iodev.org/`
					});
				}
			}),
			/**
			 * Makes this app an OAuth provider for MCP clients: discovery metadata,
			 * dynamic client registration and PKCE. Only the alert tools require it —
			 * the read tools at /mcp stay reachable with no credentials at all.
			 *
			 * `resource` must identify the protected resource itself (RFC 9728), not
			 * the origin. Left unset it defaults to the bare origin, and clients that
			 * check the metadata against the endpoint they actually connected to
			 * (/mcp) see a mismatch.
			 */
			mcp({
				loginPage: '/auth/login',
				resource: `${resolveBaseUrl(env)}/mcp`,
				/**
				 * Without a consent page the plugin hands out an authorization code the
				 * moment a signed-in user hits /authorize. Since client registration is
				 * open, that would let anyone register a client and silently obtain a
				 * token for any signed-in visitor they can lure to a URL.
				 *
				 * The plugin only asks for consent when the request carries
				 * `prompt=consent`, which clients do not send; `forceConsentHandle` in
				 * hooks.server.ts adds it.
				 */
				// `loginPage` is required by OIDCOptions' type; the plugin overwrites
				// it with the value above regardless.
				oidcConfig: { loginPage: '/auth/login', consentPage: '/auth/consent' }
			}),
			// Must stay last so it can observe cookies set by other plugins.
			sveltekitCookies(getRequestEvent)
		]
	});
}

export function getAuth(env: PlatformEnv): Auth {
	let request: object;
	try {
		request = getRequestEvent();
	} catch {
		// Outside a request (tests, scripts) there is nothing to share it with.
		return createAuth(env);
	}
	const existing = instances.get(request);
	if (existing) return existing;

	const auth = createAuth(env);
	instances.set(request, auth);
	return auth;
}
