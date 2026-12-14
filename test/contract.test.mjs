// Runs against the build: npm run build && npm test
// test/fixtures/openapi.json is /api/v1/openapi.json of the oldest Haben version the node supports.
// A request, query parameter or body field that is not in it fails here, not at the user.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { Haben } from '../dist/nodes/Haben/Haben.node.js';

const api = JSON.parse(readFileSync(new URL('./fixtures/openapi.json', import.meta.url), 'utf8'));

/** '=/kontakte/{{encodeURIComponent($parameter.contactId)}}' → '/kontakte/{id}' */
const apiPath = (url) => url.replace(/^=/, '').replace(/\{\{.*?\}\}/g, '{id}');

function operation(method, url) {
	const op = api.paths[apiPath(url)]?.[method.toLowerCase()];
	assert.ok(op, `${method} ${apiPath(url)} is missing in the API description`);
	return op;
}

function bodyFields(op) {
	let schema = op.requestBody?.content?.['application/json']?.schema ?? {};
	if (schema.$ref) schema = api.components.schemas[schema.$ref.split('/').pop()];
	return new Set(Object.keys(schema.properties ?? {}));
}

/** Requests of the action node with the query and body fields sent to each */
function requests() {
	const { properties } = new Haben().description;
	const found = [];
	for (const op of properties.filter((p) => p.name === 'operation')) {
		const resource = op.displayOptions.show.resource[0];
		for (const option of op.options) {
			const fields = [];
			const collect = (props, show) => {
				for (const p of props) {
					const s = p.displayOptions?.show ?? show;
					const applies =
						(!s?.resource || s.resource.includes(resource)) &&
						(!s?.operation || s.operation.includes(option.value));
					if (!applies) continue;
					if (p.routing?.send?.property) fields.push(p.routing.send);
					if (p.options)
						collect(
							p.options.flatMap((o) => o.values ?? [o]),
							s,
						);
				}
			};
			collect(properties, undefined);
			found.push({ resource, name: option.value, request: option.routing.request, fields });
		}
	}
	return found;
}

test('every operation of the action node exists in the API with its fields', () => {
	const all = requests();
	assert.ok(all.length >= 11, `found ${all.length} operations`);
	for (const { resource, name, request, fields } of all) {
		const op = operation(request.method, request.url);
		const query = new Set((op.parameters ?? []).filter((p) => p.in === 'query').map((p) => p.name));
		const body = bodyFields(op);
		for (const { type, property } of fields) {
			const known = type === 'query' ? query : body;
			assert.ok(
				known.has(property),
				`${resource}.${name}: ${type} field ${property} is not in the API`,
			);
		}
	}
});

test('the line fields of Create Draft exist in the API', () => {
	const line = api.components.schemas.InvoiceDraftCreate.properties.lines.items;
	const schema = line.$ref ? api.components.schemas[line.$ref.split('/').pop()] : line;
	for (const field of ['description', 'quantity', 'unit', 'unitPrice', 'taxRate', 'detail']) {
		assert.ok(field in schema.properties, `line field ${field} is not in the API`);
	}
});

test('the trigger finds its requests and the event list', () => {
	operation('GET', '/webhooks');
	operation('POST', '/webhooks');
	operation('GET', '/webhooks/{id}');
	operation('DELETE', '/webhooks/{id}');
	const events = api.components.schemas.WebhookCreate.properties.events.items.enum;
	assert.ok(events.includes('rechnung.bezahlt'));
	for (const path of ['rechnungen', 'angebote', 'belege', 'kontakte'])
		operation('GET', `/${path}/{id}`);
});

test('every resource the API can list and read has Get and Get Many', () => {
	// The trigger manages webhooks itself
	const skip = new Set(['/webhooks']);
	const readable = Object.keys(api.paths).filter(
		(path) => api.paths[path].get && api.paths[`${path}/{id}`]?.get && !skip.has(path),
	);
	const covered = new Set(
		requests()
			.filter(({ name }) => name === 'get' || name === 'getAll')
			.map(({ name, request }) => `${name} ${apiPath(request.url)}`),
	);
	for (const path of readable) {
		assert.ok(covered.has(`getAll ${path}`), `Get Many for ${path} is missing`);
		assert.ok(covered.has(`get ${path}/{id}`), `Get for ${path}/{id} is missing`);
	}
});
