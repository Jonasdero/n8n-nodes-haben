// Runs against the build: pnpm run build && pnpm test
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { test } from 'node:test';
import { HabenTrigger } from '../dist/nodes/HabenTrigger/HabenTrigger.node.js';

const URL_N8N = 'https://n8n.example.com/webhook/abc/webhook';
const SECRET = 'whsec_' + Buffer.from('a test key of 24 bytes!!').toString('base64');
const OBJECT_ID = '0b9c2f1e-7a51-4c1b-9a3e-2f6d8c4b5a10';

/** Minimal context of n8n; answers maps "METHOD path" to { statusCode, body } */
function context({ staticData = {}, answers = {}, params = {}, request } = {}) {
	const calls = [];
	return {
		calls,
		staticData,
		getNode: () => ({ name: 'Haben Trigger', type: 'habenTrigger' }),
		logger: { warn: () => undefined },
		getCredentials: async () => ({ url: 'https://haben.example.com', token: 't' }),
		getWorkflowStaticData: () => staticData,
		getNodeParameter: (name, fallback) =>
			({ events: ['kontakt.angelegt'], ...params })[name] ?? fallback,
		getNodeWebhookUrl: () => URL_N8N,
		getWorkflow: () => ({ name: 'Test' }),
		getRequestObject: () => request,
		getHeaderData: () => request?.headers ?? {},
		getResponseObject: () => ({ status: () => ({ json: () => undefined }) }),
		helpers: {
			httpRequestWithAuthentication: async (_cred, options) => {
				const path = options.url.replace('https://haben.example.com/api/v1', '');
				calls.push(`${options.method} ${path}`);
				return answers[`${options.method} ${path}`] ?? { statusCode: 404, body: {} };
			},
			returnJsonArray: (data) => [{ json: data }],
		},
	};
}

function signed(body, id = 'msg_1') {
	const timestamp = String(Math.floor(Date.now() / 1000));
	const key = Buffer.from(SECRET.slice('whsec_'.length), 'base64');
	const signature = createHmac('sha256', key).update(`${id}.${timestamp}.${body}`).digest('base64');
	return {
		rawBody: Buffer.from(body),
		headers: {
			'webhook-id': id,
			'webhook-timestamp': timestamp,
			'webhook-signature': `v1,${signature}`,
		},
	};
}

const hooks = new HabenTrigger().webhookMethods.default;

test('checkExists: a stored webhook without its secret is created anew', async () => {
	const ctx = context({
		staticData: { webhookId: 'w1' },
		answers: {
			'GET /webhooks/w1': { statusCode: 200, body: { url: URL_N8N, events: ['kontakt.angelegt'] } },
		},
	});
	assert.equal(await hooks.checkExists.call(ctx), false);
	assert.ok(ctx.calls.includes('DELETE /webhooks/w1'));
});

test('create: an answer without id or secret is an error, not a silent success', async () => {
	const ctx = context({ answers: { 'POST /webhooks': { statusCode: 201, body: { id: 'w1' } } } });
	await assert.rejects(hooks.create.call(ctx), /secret/);
	assert.equal(ctx.staticData.webhookId, undefined);
});

test('webhook: the output carries the delivery ID for duplicates', async () => {
	const body = JSON.stringify({
		type: 'kontakt.angelegt',
		data: { id: OBJECT_ID, url: `https://haben.example.com/api/v1/kontakte/${OBJECT_ID}` },
	});
	const ctx = context({
		staticData: { webhookId: 'w1', secret: SECRET },
		request: signed(body, 'msg_42'),
		answers: {
			[`GET /kontakte/${OBJECT_ID}`]: { statusCode: 200, body: { id: OBJECT_ID, name: 'A' } },
		},
	});
	const { workflowData } = await new HabenTrigger().webhook.call(ctx);
	assert.equal(workflowData[0][0].json.eventId, 'msg_42');
	assert.deepEqual(workflowData[0][0].json.object, { id: OBJECT_ID, name: 'A' });
});

test('webhook: with Include Full Object off, the trigger reads nothing from Haben', async () => {
	const body = JSON.stringify({
		type: 'kontakt.angelegt',
		data: { id: OBJECT_ID, url: `https://haben.example.com/api/v1/kontakte/${OBJECT_ID}` },
	});
	const ctx = context({
		staticData: { webhookId: 'w1', secret: SECRET },
		params: { options: { includeObject: false } },
		request: signed(body),
	});
	const { workflowData } = await new HabenTrigger().webhook.call(ctx);
	assert.deepEqual(ctx.calls, []);
	assert.equal('object' in workflowData[0][0].json, false);
});

test('webhook: an object deleted before the fetch still starts the workflow', async () => {
	const body = JSON.stringify({
		type: 'kontakt.angelegt',
		data: { id: OBJECT_ID, url: `https://haben.example.com/api/v1/kontakte/${OBJECT_ID}` },
	});
	const ctx = context({ staticData: { webhookId: 'w1', secret: SECRET }, request: signed(body) });
	const { workflowData } = await new HabenTrigger().webhook.call(ctx);
	assert.equal(workflowData[0][0].json.object, null);
});

test('changed events: the old webhook stays until the new one exists', async () => {
	const answers = {
		'GET /webhooks/w1': { statusCode: 200, body: { url: URL_N8N, events: ['kontakt.angelegt'] } },
		'POST /webhooks': {
			statusCode: 403,
			body: { error: { message: 'Recht rechnungen:lesen fehlt' } },
		},
	};
	const ctx = context({
		staticData: { webhookId: 'w1', secret: SECRET },
		answers,
		params: { events: ['kontakt.angelegt', 'rechnung.bezahlt'] },
	});
	assert.equal(await hooks.checkExists.call(ctx), false);
	await assert.rejects(hooks.create.call(ctx), /rechnungen:lesen/);
	// Creating failed: the working webhook and its secret are untouched
	assert.ok(!ctx.calls.includes('DELETE /webhooks/w1'));
	assert.deepEqual([ctx.staticData.webhookId, ctx.staticData.secret], ['w1', SECRET]);

	answers['POST /webhooks'] = { statusCode: 201, body: { id: 'w2', secret: 'whsec_bmV1' } };
	answers['DELETE /webhooks/w1'] = { statusCode: 204, body: {} };
	answers['GET /webhooks'] = {
		statusCode: 200,
		body: {
			data: [
				{ id: 'w1', url: URL_N8N },
				{ id: 'w2', url: URL_N8N },
			],
		},
	};
	assert.equal(await hooks.create.call(ctx), true);
	assert.ok(ctx.calls.includes('DELETE /webhooks/w1'));
	assert.deepEqual([ctx.staticData.webhookId, ctx.staticData.secret], ['w2', 'whsec_bmV1']);
});

test('create: a Haben without webhooks gets a clear message', async () => {
	const ctx = context({ answers: { 'POST /webhooks': { statusCode: 404, body: {} } } });
	await assert.rejects(hooks.create.call(ctx), /version without webhooks/);
});

test('create: a webhook address that Haben rejects names the address, the reason and N8N_WEBHOOK_URL', async () => {
	const reason = 'Die Adresse ist gesperrt: Sie zeigt auf eine Link-Local-Adresse.';
	const ctx = context({
		answers: { 'POST /webhooks': { statusCode: 422, body: { error: { message: reason } } } },
	});
	await assert.rejects(hooks.create.call(ctx), (error) => {
		assert.equal(error.name, 'NodeOperationError');
		for (const part of [URL_N8N, reason, 'N8N_WEBHOOK_URL'])
			assert.ok(error.message.includes(part));
		return true;
	});
	assert.equal(ctx.staticData.webhookId, undefined);
});

test('create: an error outside the API, such as a missing credential, keeps its message', async () => {
	const ctx = context();
	const original = new Error('Credentials could not be resolved');
	ctx.getCredentials = async () => {
		throw original;
	};
	await assert.rejects(hooks.create.call(ctx), (error) => {
		assert.equal(error.message, original.message);
		assert.equal(error.cause, original);
		return true;
	});
});

test('events come from the API description, also those the node does not know yet', async () => {
	const ctx = context({
		answers: {
			'GET /openapi.json': {
				statusCode: 200,
				body: {
					components: {
						schemas: {
							WebhookCreate: {
								properties: {
									events: { items: { enum: ['rechnung.bezahlt', 'lieferschein.versendet'] } },
								},
							},
						},
					},
				},
			},
		},
	});
	const options = await new HabenTrigger().methods.loadOptions.getEvents.call(ctx);
	assert.deepEqual(
		options.map((o) => [o.name, o.value]),
		[
			['Invoice Paid in Full', 'rechnung.bezahlt'],
			['lieferschein.versendet', 'lieferschein.versendet'],
		],
	);
});

test('events: a Haben without webhooks gets a clear message', async () => {
	const ctx = context({
		answers: { 'GET /openapi.json': { statusCode: 200, body: { paths: {} } } },
	});
	await assert.rejects(
		new HabenTrigger().methods.loadOptions.getEvents.call(ctx),
		/version without webhooks/,
	);
});

test('create: removes older webhooks of this trigger, also one whose answer got lost', async () => {
	const ctx = context({
		staticData: { webhookId: 'old', secret: SECRET },
		answers: {
			'POST /webhooks': { statusCode: 201, body: { id: 'new', secret: SECRET } },
			'GET /webhooks': {
				statusCode: 200,
				body: {
					data: [
						{ id: 'old', url: 'https://n8n.example.com/webhook/before/webhook' },
						{ id: 'lost', url: URL_N8N },
						{ id: 'new', url: URL_N8N },
						{ id: 'other', url: 'https://zapier.example.com/hook' },
					],
				},
			},
		},
	});
	assert.equal(await hooks.create.call(ctx), true);
	assert.deepEqual(ctx.calls.filter((c) => c.startsWith('DELETE')).sort(), [
		'DELETE /webhooks/lost',
		'DELETE /webhooks/old',
	]);
	assert.equal(ctx.staticData.webhookId, 'new');
});

test('webhook: an object the token may not read still starts the workflow, with the reason', async () => {
	const body = JSON.stringify({
		type: 'rechnung.bezahlt',
		data: {
			id: OBJECT_ID,
			url: `https://haben.example.com/api/v1/rechnungen/wiederkehrend/${OBJECT_ID}`,
		},
	});
	const ctx = context({
		staticData: { webhookId: 'w1', secret: SECRET },
		request: signed(body),
		answers: {
			[`GET /rechnungen/wiederkehrend/${OBJECT_ID}`]: {
				statusCode: 403,
				body: { error: { message: 'Dem Token fehlt das Recht rechnungen:lesen' } },
			},
		},
	});
	const { workflowData } = await new HabenTrigger().webhook.call(ctx);
	assert.equal(workflowData[0][0].json.object, null);
	assert.match(workflowData[0][0].json.objectError, /rechnungen:lesen/);
});

test('checkExists: a webhook Haben no longer sends to, for example after a move, is replaced', async () => {
	const body = { url: URL_N8N, events: ['kontakt.angelegt'], deliverable: false };
	const ctx = context({
		staticData: { webhookId: 'w1', secret: SECRET },
		answers: { 'GET /webhooks/w1': { statusCode: 200, body } },
	});
	assert.equal(await hooks.checkExists.call(ctx), false);
	body.deliverable = true;
	assert.equal(await hooks.checkExists.call(ctx), true);
	// A Haben without the field sends as before
	delete body.deliverable;
	assert.equal(await hooks.checkExists.call(ctx), true);
});

test('create: a failed cleanup keeps the new webhook working', async () => {
	const ctx = context({
		answers: {
			'POST /webhooks': { statusCode: 201, body: { id: 'new', secret: SECRET } },
			'GET /webhooks': { statusCode: 503, body: {} },
		},
	});
	assert.equal(await hooks.create.call(ctx), true);
	assert.deepEqual([ctx.staticData.webhookId, ctx.staticData.secret], ['new', SECRET]);
});

test('create: one failed cleanup does not stop the cleanup of the other old webhooks', async () => {
	const ctx = context({
		answers: {
			'POST /webhooks': { statusCode: 201, body: { id: 'new', secret: SECRET } },
			'GET /webhooks': {
				statusCode: 200,
				body: {
					data: [
						{ id: 'a', url: URL_N8N },
						{ id: 'b', url: URL_N8N },
					],
				},
			},
			'DELETE /webhooks/a': { statusCode: 503, body: {} },
		},
	});
	assert.equal(await hooks.create.call(ctx), true);
	assert.ok(ctx.calls.includes('DELETE /webhooks/b'));
});

test('checkExists: a selection with a duplicate event is not the same as the webhook events', async () => {
	const ctx = context({
		staticData: { webhookId: 'w1', secret: SECRET },
		params: { events: ['kontakt.angelegt', 'kontakt.angelegt'] },
		answers: {
			'GET /webhooks/w1': {
				statusCode: 200,
				body: { url: URL_N8N, events: ['kontakt.angelegt', 'rechnung.bezahlt'] },
			},
		},
	});
	assert.equal(await hooks.checkExists.call(ctx), false);
});

test('webhook: an object address that is not one of the API still starts the workflow, with the reason', async () => {
	for (const url of ['kontakte', 'https://haben.example.com/foo']) {
		const body = JSON.stringify({ type: 'kontakt.angelegt', data: { id: OBJECT_ID, url } });
		const ctx = context({ staticData: { webhookId: 'w1', secret: SECRET }, request: signed(body) });
		const { workflowData } = await new HabenTrigger().webhook.call(ctx);
		assert.deepEqual(ctx.calls, []);
		assert.equal(workflowData[0][0].json.object, null);
		assert.equal(typeof workflowData[0][0].json.objectError, 'string');
	}
});

test('webhook: the object fetch gives up before Haben sends the event again, and the workflow still starts', async () => {
	const body = JSON.stringify({
		type: 'kontakt.angelegt',
		data: { id: OBJECT_ID, url: `https://haben.example.com/api/v1/kontakte/${OBJECT_ID}` },
	});
	const ctx = context({ staticData: { webhookId: 'w1', secret: SECRET }, request: signed(body) });
	let timeout;
	ctx.helpers.httpRequestWithAuthentication = async (_cred, options) => {
		timeout = options.timeout;
		throw new Error('timeout of 10000ms exceeded');
	};
	const { workflowData } = await new HabenTrigger().webhook.call(ctx);
	// Haben waits 15 seconds for the answer to a delivery
	assert.ok(timeout > 0 && timeout < 15_000);
	assert.equal(workflowData[0][0].json.object, null);
	assert.match(workflowData[0][0].json.objectError, /timeout/);
});
