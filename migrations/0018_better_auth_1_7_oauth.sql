-- OAuth provider tables for Better Auth 1.7's MCP plugin (@better-auth/mcp).
--
-- 1.7 moved MCP auth out of better-auth core onto @better-auth/oauth-provider:
-- clients become oauth_client, refresh tokens get their own table, access
-- tokens are JWTs signed with a key from jwks, and the /mcp resource is a row
-- in oauth_resource. Existing 1.6 grants are not migrated: users approve their
-- MCP clients once more (docs/specs/v2-architecture.md).
--
-- Generated with better-auth 1.7.30's getMigrations() against the post-0017
-- schema, using the options in src/lib/server/auth.ts. No existing table gains
-- a column.
--
-- NOTE ON NAMING: the tables are snake_case (mapped through the plugin's
-- `schema` option) so they cannot collide with 1.6's camelCase
-- oauthAccessToken and oauthConsent, which the running 1.6 code still uses
-- until this release is deployed. That keeps this migration additive: it can
-- be applied ahead of the deploy, and a rollback finds the old grants intact.
-- A later migration drops oauthApplication, oauthAccessToken and
-- oauthConsent. Columns keep the library's camelCase names, as in 0017.

create table "jwks" ("id" text not null primary key, "publicKey" text not null, "privateKey" text not null, "createdAt" date not null, "expiresAt" date, "alg" text, "crv" text);

create table "oauth_client" ("id" text not null primary key, "clientId" text not null unique, "clientSecret" text, "clientDiscoveryId" text, "disabled" integer, "skipConsent" integer, "enableEndSession" integer, "subjectType" text, "scopes" text, "clientCredentialsScopes" text, "userId" text references "user" ("id") on delete cascade, "createdAt" date, "updatedAt" date, "name" text, "uri" text, "icon" text, "contacts" text, "tos" text, "policy" text, "softwareId" text, "softwareVersion" text, "softwareStatement" text, "redirectUris" text not null, "postLogoutRedirectUris" text, "backchannelLogoutUri" text, "backchannelLogoutSessionRequired" integer, "tokenEndpointAuthMethod" text, "applicationType" text, "jwks" text, "jwksUri" text, "grantTypes" text, "responseTypes" text, "requirePKCE" integer, "dpopBoundAccessTokens" integer, "referenceId" text, "metadata" text);

create table "oauth_resource" ("id" text not null primary key, "identifier" text not null unique, "name" text not null, "accessTokenTtl" integer, "refreshTokenTtl" integer, "signingAlgorithm" text, "signingKeyId" text, "allowedScopes" text, "customClaims" text, "dpopBoundAccessTokensRequired" integer, "disabled" integer, "createdAt" date, "updatedAt" date, "policyVersion" integer, "metadata" text);

create table "oauth_client_resource" ("id" text not null primary key, "clientId" text not null references "oauth_client" ("clientId") on delete cascade, "resourceId" text not null references "oauth_resource" ("identifier") on delete cascade, "metadata" text, "createdAt" date);

create table "oauth_refresh_token" ("id" text not null primary key, "token" text not null unique, "clientId" text not null references "oauth_client" ("clientId") on delete cascade, "sessionId" text references "session" ("id") on delete set null, "userId" text not null references "user" ("id") on delete cascade, "referenceId" text, "authorizationCodeId" text, "resources" text, "requestedUserInfoClaims" text, "expiresAt" date not null, "createdAt" date not null, "revoked" date, "rotatedAt" date, "rotationReplayResponse" text, "rotationReplayExpiresAt" date, "authTime" date, "confirmation" text, "scopes" text not null);

create table "oauth_access_token" ("id" text not null primary key, "token" text not null unique, "clientId" text not null references "oauth_client" ("clientId") on delete cascade, "sessionId" text references "session" ("id") on delete set null, "userId" text references "user" ("id") on delete cascade, "referenceId" text, "authorizationCodeId" text, "resources" text, "requestedUserInfoClaims" text, "refreshId" text references "oauth_refresh_token" ("id") on delete cascade, "expiresAt" date not null, "createdAt" date not null, "revoked" date, "confirmation" text, "scopes" text not null);

create table "oauth_consent" ("id" text not null primary key, "clientId" text not null references "oauth_client" ("clientId") on delete cascade, "userId" text references "user" ("id") on delete cascade, "referenceId" text, "resources" text, "requestedUserInfoClaims" text, "scopes" text not null, "createdAt" date not null, "updatedAt" date not null);

create table "oauth_client_assertion" ("id" text not null primary key, "expiresAt" date not null);

create index "oauth_client_userId_idx" on "oauth_client" ("userId");

create index "oauth_client_resource_clientId_idx" on "oauth_client_resource" ("clientId");

create index "oauth_client_resource_resourceId_idx" on "oauth_client_resource" ("resourceId");

create index "oauth_refresh_token_clientId_idx" on "oauth_refresh_token" ("clientId");

create index "oauth_refresh_token_sessionId_idx" on "oauth_refresh_token" ("sessionId");

create index "oauth_refresh_token_userId_idx" on "oauth_refresh_token" ("userId");

create index "oauth_refresh_token_authorizationCodeId_idx" on "oauth_refresh_token" ("authorizationCodeId");

create index "oauth_access_token_clientId_idx" on "oauth_access_token" ("clientId");

create index "oauth_access_token_sessionId_idx" on "oauth_access_token" ("sessionId");

create index "oauth_access_token_userId_idx" on "oauth_access_token" ("userId");

create index "oauth_access_token_authorizationCodeId_idx" on "oauth_access_token" ("authorizationCodeId");

create index "oauth_access_token_refreshId_idx" on "oauth_access_token" ("refreshId");

create index "oauth_consent_clientId_idx" on "oauth_consent" ("clientId");

create index "oauth_consent_userId_idx" on "oauth_consent" ("userId");

create unique index "oauth_client_resource_clientId_resourceId_uidx" on "oauth_client_resource" ("clientId", "resourceId");
