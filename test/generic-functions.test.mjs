// Runs against the build: pnpm run build && pnpm test
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { apiBaseUrl, verifySignature } from '../dist/nodes/Haben/GenericFunctions.js';
import { linesToBody } from '../dist/nodes/Haben/resources/invoice.js';

// Test vector of the Standard Webhooks specification
const secret = 'whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw';
const body = '{"test": 2432232314}';
const headers = {
	'webhook-id': 'msg_p5jXN8AQM9LWM0D4loKWxJek',
	'webhook-timestamp': '1614265330',
	'webhook-signature': 'v1,g0hM9SsE+OTPJTGt/tmIKtSyZlE3uFJELVlNIOLJ1OE=',
};
const now = 1614265330;

test('accepts the signature of the specification', () => {
	assert.equal(verifySignature(secret, headers, body, now), true);
});

test('accepts one valid signature among several', () => {
	const several = { ...headers, 'webhook-signature': `v1,AAAA ${headers['webhook-signature']}` };
	assert.equal(verifySignature(secret, several, body, now), true);
});

test('rejects a changed body, another secret, a missing header and an old timestamp', () => {
	assert.equal(verifySignature(secret, headers, body.replace('2', '3'), now), false);
	assert.equal(
		verifySignature('whsec_' + Buffer.from('other').toString('base64'), headers, body, now),
		false,
	);
	assert.equal(verifySignature(secret, { ...headers, 'webhook-id': undefined }, body, now), false);
	assert.equal(verifySignature(secret, headers, body, now + 301), false);
	assert.equal(verifySignature(secret, headers, body, now - 301), false);
});

test('builds the API address from what people type', () => {
	for (const url of [
		'https://haben.example.com',
		'https://haben.example.com/',
		' https://haben.example.com/api/v1/ ',
	]) {
		assert.equal(apiBaseUrl(url), 'https://haben.example.com/api/v1');
	}
});

test('sends quantities and prices in the units of the API, unchanged', async () => {
	const lines = [
		{
			description: 'Beratung',
			quantity: 1500,
			unit: 'Std.',
			unitPrice: 12050,
			taxRate: 1900,
			detail: '',
		},
		{
			// An expression can give text
			description: 'Fahrt',
			quantity: '300',
			unit: 'km',
			unitPrice: '30',
			taxRate: '0',
			detail: 'Hin und zurück',
		},
	];
	const context = { getNodeParameter: () => lines, getNode: () => ({ name: 'Haben' }) };
	const request = await linesToBody.call(context, { url: '/rechnungen', body: { contactId: 'c' } });
	assert.deepEqual(request.body, {
		contactId: 'c',
		lines: [
			{ description: 'Beratung', quantity: 1500, unit: 'Std.', unitPrice: 12050, taxRate: 1900 },
			{
				description: 'Fahrt',
				quantity: 300,
				unit: 'km',
				unitPrice: 30,
				taxRate: 0,
				detail: 'Hin und zurück',
			},
		],
	});
});

test('refuses a quantity, price or tax rate that is empty or not whole, instead of sending 0', async () => {
	const line = {
		description: 'Beratung',
		quantity: 1000,
		unit: 'Std.',
		unitPrice: 12050,
		taxRate: 1900,
	};
	for (const [field, value] of [
		['unitPrice', ''],
		['unitPrice', null],
		['quantity', '1,5'],
		['quantity', 1.5],
		['unitPrice', '1e-324'],
		['unitPrice', '1.0000000000000001'],
		['taxRate', true],
	]) {
		const context = {
			getNodeParameter: () => [{ ...line, [field]: value }],
			getNode: () => ({ name: 'Haben' }),
		};
		await assert.rejects(linesToBody.call(context, { url: '/rechnungen' }), new RegExp(field));
	}
});

test('refuses an invoice without lines', async () => {
	const context = { getNodeParameter: () => [], getNode: () => ({ name: 'Haben' }) };
	await assert.rejects(linesToBody.call(context, { url: '/rechnungen' }), /at least one line/);
});

test('get and update stop on an ID that is not a UUID instead of reading the list', async () => {
	const { contactDescription } = await import('../dist/nodes/Haben/resources/contact.js');
	const operations = contactDescription.find((p) => p.name === 'operation').options;
	for (const value of ['get', 'update']) {
		const [checkId] = operations.find((o) => o.value === value).routing.send.preSend;
		for (const id of ['', '.', ' ', '../belege']) {
			const ctx = { getNode: () => ({ name: 'Haben' }), getNodeParameter: () => id };
			await assert.rejects(checkId.call(ctx, {}), /UUID/, `${value} with "${id}"`);
		}
		const ctx = {
			getNode: () => ({}),
			getNodeParameter: () => '0b9c2f1e-7a51-4c1b-9a3e-2f6d8c4b5a10',
		};
		assert.deepEqual(await checkId.call(ctx, { url: 'x' }), { url: 'x' });
	}
});
