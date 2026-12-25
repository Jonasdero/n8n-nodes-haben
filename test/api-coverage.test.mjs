// Runs against the build: pnpm run build && pnpm test
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { coverage } from './api-coverage.mjs';

const fixture = () =>
	JSON.parse(readFileSync(new URL('./fixtures/openapi.json', import.meta.url), 'utf8'));

test('the trigger knows each event of the oldest supported Haben', async () => {
	assert.deepEqual((await coverage(fixture())).events, []);
});

test('a new operation and a new event of Haben show as not covered', async () => {
	const api = fixture();
	api.paths['/neu/{neuId}'] = { get: {}, parameters: [] };
	api.components.schemas.WebhookCreate.properties.events.items.enum.push('neu.passiert');
	const { operations, events } = await coverage(api);
	assert.ok(operations.includes('GET /neu/{neuId}'), operations.join(', '));
	assert.ok(!operations.includes('GET /kontakte/{id}'), 'GET /kontakte/{id} is used by the node');
	assert.ok(!operations.some((o) => o.includes('/webhooks')), 'the trigger manages webhooks');
	assert.deepEqual(events, ['neu.passiert']);
});
