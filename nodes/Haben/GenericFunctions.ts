import { createHmac, timingSafeEqual } from 'node:crypto';
import type { IDataObject } from 'n8n-workflow';

/** Base URL of the REST API from the credential, with or without trailing slash or /api/v1 */
export function apiBaseUrl(url: unknown): string {
	return String(url ?? '')
		.trim()
		.replace(/\/+$/, '')
		.replace(/\/api\/v1$/, '')
		.concat('/api/v1');
}

/** Maximum age of a delivery; older ones are treated as replays */
const TOLERANCE_SECONDS = 300;

/**
 * Checks a delivery signed by Haben according to Standard Webhooks: HMAC-SHA256 over `id.timestamp.body` with the
 * base64-decoded part of the secret after `whsec_`. The header may carry several signatures separated by spaces.
 */
export function verifySignature(
	secret: string,
	headers: IDataObject,
	body: string,
	nowSeconds = Math.floor(Date.now() / 1000),
): boolean {
	const id = headers['webhook-id'];
	const timestamp = headers['webhook-timestamp'];
	const signatures = headers['webhook-signature'];
	if (typeof id !== 'string' || typeof timestamp !== 'string' || typeof signatures !== 'string')
		return false;
	const seconds = Number(timestamp);
	if (!Number.isInteger(seconds) || Math.abs(nowSeconds - seconds) > TOLERANCE_SECONDS)
		return false;
	const key = Buffer.from(secret.replace(/^whsec_/, ''), 'base64');
	const expected = Buffer.from(
		`v1,${createHmac('sha256', key).update(`${id}.${timestamp}.${body}`).digest('base64')}`,
	);
	return signatures
		.split(' ')
		.map((candidate) => Buffer.from(candidate))
		.some(
			(candidate) => candidate.length === expected.length && timingSafeEqual(candidate, expected),
		);
}
