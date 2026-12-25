// Lists what a Haben API description has and the nodes do not use yet. Runs against the build:
// pnpm run build && pnpm run api:coverage -- <file, or https://<haben>/api/v1/openapi.json>
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { HabenTrigger } from '../dist/nodes/HabenTrigger/HabenTrigger.node.js';
import { apiPath, requests } from './node-requests.mjs';

const METHODS = new Set(['get', 'put', 'post', 'delete', 'patch']);
/** '/rechnungen/{id}/anhaenge/{anhangId}' → '/rechnungen/{id}/anhaenge/{id}' */
const samePath = (path) => path.replace(/\{[^}]+\}/g, '{id}');

/** Operations without a node operation, and events without a name in the trigger */
export async function coverage(api) {
	const used = new Set(
		requests().map(({ request }) => `${request.method.toUpperCase()} ${apiPath(request.url)}`),
	);
	const operations = [];
	for (const [path, item] of Object.entries(api.paths)) {
		// The trigger manages webhooks itself
		if (path === '/webhooks' || path.startsWith('/webhooks/')) continue;
		for (const method of Object.keys(item).filter((key) => METHODS.has(key))) {
			if (!used.has(`${method.toUpperCase()} ${samePath(path)}`))
				operations.push(`${method.toUpperCase()} ${path}`);
		}
	}
	// The trigger offers each event of the instance; one that it does not know has its value as name
	const context = {
		getNode: () => ({ name: 'Haben Trigger', type: 'habenTrigger' }),
		getCredentials: async () => ({ url: 'https://haben.example.com', token: 't' }),
		helpers: { httpRequestWithAuthentication: async () => ({ statusCode: 200, body: api }) },
	};
	const options = await new HabenTrigger().methods.loadOptions.getEvents.call(context);
	const events = options.filter((o) => o.name === o.value).map((o) => o.value);
	return { operations, events };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
	const source = process.argv[2];
	if (!source) {
		console.error('Usage: pnpm run api:coverage -- <file or URL of /api/v1/openapi.json>');
		process.exit(2);
	}
	let api;
	if (/^https?:\/\//.test(source)) {
		const response = await fetch(source, { signal: AbortSignal.timeout(30_000) });
		if (!response.ok) throw new Error(`${source} answered ${response.status}`);
		api = await response.json();
	} else api = JSON.parse(readFileSync(source, 'utf8'));
	const { operations, events } = await coverage(api);
	console.log(`Haben API ${api.info?.version ?? '?'}`);
	console.log(`Operations the action node does not use (${operations.length}):`);
	for (const operation of operations) console.log(`  ${operation}`);
	console.log(`Events the trigger has no name for (${events.length}):`);
	for (const event of events) console.log(`  ${event}`);
}
