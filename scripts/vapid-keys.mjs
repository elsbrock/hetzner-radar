#!/usr/bin/env node
/**
 * Makes the key pair for browser notifications (Web Push, VAPID) and prints it:
 * `node scripts/vapid-keys.mjs`. The public key goes into worker/wrangler.jsonc
 * as VAPID_PUBLIC_KEY, the private one becomes the engine's secret
 * VAPID_PRIVATE_KEY. Changing them ends every browser's subscription.
 */
import { generateKeyPairSync } from 'node:crypto';
import { fileURLToPath } from 'node:url';

export function newVapidKeys() {
	const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
	const { x, y, d } = privateKey.export({ format: 'jwk' });
	const point = Buffer.concat([
		Buffer.of(4),
		Buffer.from(x, 'base64url'),
		Buffer.from(y, 'base64url')
	]);
	return { publicKey: point.toString('base64url'), privateKey: d };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
	const { publicKey, privateKey } = newVapidKeys();
	console.log(`VAPID_PUBLIC_KEY   ${publicKey}\nVAPID_PRIVATE_KEY  ${privateKey}`);
}
