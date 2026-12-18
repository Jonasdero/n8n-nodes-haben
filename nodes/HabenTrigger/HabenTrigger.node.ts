import {
	NodeApiError,
	NodeConnectionTypes,
	NodeOperationError,
	type IDataObject,
	type IHookFunctions,
	type IHttpRequestMethods,
	type ILoadOptionsFunctions,
	type INodePropertyOptions,
	type INodeType,
	type INodeTypeDescription,
	type IWebhookFunctions,
	type IWebhookResponseData,
	type JsonObject,
} from 'n8n-workflow';
import { apiBaseUrl, verifySignature } from '../Haben/GenericFunctions';

/**
 * Names and read rights of the events this version knows. The list to choose from comes from the API description of the
 * Haben instance, so an event added in a later Haben version shows up without a new node version.
 */
const EVENTS = [
	{ name: 'Invoice Finalized', value: 'rechnung.festgeschrieben', scope: 'rechnungen:lesen' },
	{ name: 'Invoice Sent by Email', value: 'rechnung.versendet', scope: 'rechnungen:lesen' },
	{ name: 'Invoice Paid in Full', value: 'rechnung.bezahlt', scope: 'rechnungen:lesen' },
	{ name: 'Invoice Cancelled', value: 'rechnung.storniert', scope: 'rechnungen:lesen' },
	{ name: 'Quote Finalized', value: 'angebot.festgeschrieben', scope: 'angebote:lesen' },
	{ name: 'Quote Accepted', value: 'angebot.angenommen', scope: 'angebote:lesen' },
	{ name: 'Quote Declined', value: 'angebot.abgelehnt', scope: 'angebote:lesen' },
	{ name: 'Receipt Uploaded', value: 'beleg.hochgeladen', scope: 'belege:lesen' },
	{ name: 'Receipt Booked', value: 'beleg.gebucht', scope: 'belege:lesen' },
	{ name: 'Contact Created', value: 'kontakt.angelegt', scope: 'kontakte:lesen' },
	{ name: 'Contact Updated', value: 'kontakt.geaendert', scope: 'kontakte:lesen' },
];

const NO_WEBHOOKS =
	'This is a Haben version without webhooks. Update Haben to a version with webhooks to use the trigger.';

/** Path of an object in the REST API, as Haben puts it into data.url; the signature proves it comes from Haben */
const OBJECT_PATH = /^\/api\/v1\/[a-z]+(?:\/[a-z]+)*\/[0-9a-f-]{36}$/;

/** Haben waits 15 seconds for the answer to a delivery, then sends it again */
const OBJECT_TIMEOUT_MS = 10_000;

/** Request to the REST API; with missingOk a 404 returns undefined instead of an error */
async function habenRequest(
	this: IHookFunctions | IWebhookFunctions | ILoadOptionsFunctions,
	method: IHttpRequestMethods,
	path: string,
	options: { body?: IDataObject; missingOk?: boolean; timeout?: number } = {},
): Promise<IDataObject | undefined> {
	const credentials = await this.getCredentials('habenApi');
	let response: { statusCode: number; body: IDataObject };
	try {
		response = (await this.helpers.httpRequestWithAuthentication.call(this, 'habenApi', {
			method,
			url: `${apiBaseUrl(credentials.url)}${path}`,
			body: options.body,
			json: true,
			ignoreHttpStatusErrors: true,
			returnFullResponse: true,
			...(options.timeout ? { timeout: options.timeout } : {}),
		})) as { statusCode: number; body: IDataObject };
	} catch (error) {
		throw new NodeApiError(this.getNode(), error as JsonObject);
	}
	if (response.statusCode === 404 && options.missingOk) return undefined;
	if (response.statusCode >= 400) {
		// Haben names the cause, for example the missing right of the token; show that instead of a generic text
		const message = (response.body?.error as IDataObject | undefined)?.message;
		throw new NodeApiError(this.getNode(), (response.body ?? {}) as JsonObject, {
			httpCode: String(response.statusCode),
			...(typeof message === 'string' ? { message } : {}),
		});
	}
	return response.body;
}

function sameEvents(a: unknown, b: string[]): boolean {
	if (!Array.isArray(a)) return false;
	const existing = new Set(a);
	const wanted = new Set(b);
	return existing.size === wanted.size && [...wanted].every((event) => existing.has(event));
}

export class HabenTrigger implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Haben Trigger',
		name: 'habenTrigger',
		icon: { light: 'file:haben.svg', dark: 'file:haben.dark.svg' },
		group: ['trigger'],
		version: 1,
		subtitle: '={{$parameter["events"].join(", ")}}',
		description:
			'Starts the workflow when something happens in Haben, for example when an invoice is paid',
		defaults: { name: 'Haben Trigger' },
		inputs: [],
		outputs: [NodeConnectionTypes.Main],
		credentials: [{ name: 'habenApi', required: true }],
		webhooks: [
			{ name: 'default', httpMethod: 'POST', responseMode: 'onReceived', path: 'webhook' },
		],
		properties: [
			{
				displayName:
					'The API token needs the right webhooks:verwalten and the read right of each event, for example rechnungen:lesen for invoice events',
				name: 'notice',
				type: 'notice',
				default: '',
			},
			{
				displayName: 'Event Names or IDs',
				name: 'events',
				type: 'multiOptions',
				required: true,
				default: [],
				typeOptions: { loadOptionsMethod: 'getEvents' },
				description:
					'Choose from the list, or specify IDs using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
			},
			{
				displayName: 'Options',
				name: 'options',
				type: 'collection',
				placeholder: 'Add Option',
				default: {},
				options: [
					{
						displayName: 'Include Full Object',
						name: 'includeObject',
						type: 'boolean',
						default: true,
						description:
							'Whether to load the invoice, quote, receipt or contact from the API. Haben sends only its ID and address.',
					},
				],
			},
		],
	};

	methods = {
		loadOptions: {
			async getEvents(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
				const description = await habenRequest.call(this, 'GET', '/openapi.json');
				const schemas = (description?.components as IDataObject | undefined)?.schemas as
					IDataObject | undefined;
				const events = (
					schemas?.WebhookCreate as { properties?: { events?: { items?: { enum?: unknown } } } }
				)?.properties?.events?.items?.enum;
				if (!Array.isArray(events)) throw new NodeOperationError(this.getNode(), NO_WEBHOOKS);
				return events.map((value) => {
					const known = EVENTS.find((event) => event.value === value);
					return known
						? { name: known.name, value, description: `Needs ${known.scope}` }
						: { name: String(value), value, description: 'Needs the read right of its area' };
				});
			},
		},
	};

	webhookMethods = {
		default: {
			async checkExists(this: IHookFunctions): Promise<boolean> {
				const staticData = this.getWorkflowStaticData('node');
				if (typeof staticData.webhookId !== 'string') return false;
				const path = `/webhooks/${encodeURIComponent(staticData.webhookId)}`;
				const webhook = await habenRequest.call(this, 'GET', path, { missingOk: true });
				const events = this.getNodeParameter('events') as string[];
				if (
					typeof staticData.secret === 'string' &&
					webhook?.url === this.getNodeWebhookUrl('default') &&
					sameEvents(webhook?.events, events) &&
					// false: Haben runs under another address than when the webhook was created and sends nothing to it
					webhook?.deliverable !== false
				) {
					return true;
				}
				// Address, events or Haben address changed: create() replaces it and deletes it only then, so a failed change keeps it working
				if (webhook && typeof staticData.secret === 'string') return false;
				// The secret is lost or the webhook was deleted in Haben: create it anew
				if (webhook) await habenRequest.call(this, 'DELETE', path, { missingOk: true });
				delete staticData.webhookId;
				delete staticData.secret;
				return false;
			},

			async create(this: IHookFunctions): Promise<boolean> {
				const url = this.getNodeWebhookUrl('default');
				let webhook: IDataObject | undefined;
				try {
					webhook = await habenRequest.call(this, 'POST', '/webhooks', {
						body: {
							url,
							events: this.getNodeParameter('events') as string[],
							description: `n8n: ${this.getWorkflow().name ?? 'workflow'}`.slice(0, 200),
						},
						missingOk: true,
					});
				} catch (error) {
					// 422: Haben does not send to this address (link-local or unspecified) or the token has 50 webhooks
					// The lint rule require-node-api-error forbids `throw error`; both constructors hand back an error of their own class
					if (!(error instanceof NodeApiError))
						throw new NodeOperationError(this.getNode(), error as Error);
					if (error.httpCode !== '422')
						throw new NodeApiError(this.getNode(), error as unknown as JsonObject);
					throw new NodeOperationError(
						this.getNode(),
						`Haben rejected the webhook for ${url}: ${error.message} If the address is the problem, set N8N_WEBHOOK_URL of n8n (WEBHOOK_URL in older versions) to an address that Haben can reach. If the token has 50 webhooks, delete one that is not used in Haben.`,
					);
				}
				if (!webhook) throw new NodeOperationError(this.getNode(), NO_WEBHOOKS);
				if (typeof webhook.id !== 'string' || typeof webhook.secret !== 'string') {
					throw new NodeOperationError(
						this.getNode(),
						'Haben created the webhook but answered without its id or secret',
					);
				}
				const staticData = this.getWorkflowStaticData('node');
				const replaced = staticData.webhookId;
				staticData.webhookId = webhook.id;
				staticData.secret = webhook.secret;
				// Older webhooks of this trigger: the one this replaces (checkExists kept it until now) and one whose
				// answer got lost on an earlier try; both would send every event a second time. A failed cleanup does not
				// fail the activation: the new webhook works, and events of an old one fail the signature check
				let older: string[];
				try {
					const list = await habenRequest.call(this, 'GET', '/webhooks');
					older = ((list?.data ?? []) as IDataObject[])
						.filter((w) => w.id !== webhook.id && (w.url === url || w.id === replaced))
						.map((w) => String(w.id));
				} catch (error) {
					this.logger.warn(
						`Haben Trigger: older webhooks stay in Haben: ${(error as Error).message}`,
					);
					return true;
				}
				// Each one on its own: one failed delete does not keep the others
				for (const id of older) {
					try {
						await habenRequest.call(this, 'DELETE', `/webhooks/${encodeURIComponent(id)}`, {
							missingOk: true,
						});
					} catch (error) {
						this.logger.warn(
							`Haben Trigger: older webhook ${id} stays in Haben: ${(error as Error).message}`,
						);
					}
				}
				return true;
			},

			async delete(this: IHookFunctions): Promise<boolean> {
				const staticData = this.getWorkflowStaticData('node');
				if (typeof staticData.webhookId === 'string') {
					const path = `/webhooks/${encodeURIComponent(staticData.webhookId)}`;
					await habenRequest.call(this, 'DELETE', path, { missingOk: true });
				}
				delete staticData.webhookId;
				delete staticData.secret;
				return true;
			},
		},
	};

	async webhook(this: IWebhookFunctions): Promise<IWebhookResponseData> {
		const secret = this.getWorkflowStaticData('node').secret;
		const request = this.getRequestObject();
		const rawBody = request.rawBody?.toString('utf8') ?? '';
		if (
			typeof secret !== 'string' ||
			!verifySignature(secret, this.getHeaderData() as IDataObject, rawBody)
		) {
			this.getResponseObject().status(401).json({ error: 'invalid signature' });
			return { noWebhookResponse: true };
		}

		const event = JSON.parse(rawBody) as IDataObject & { data?: IDataObject };
		// Same for every attempt of one delivery: downstream nodes detect duplicates with it
		event.eventId = (this.getHeaderData() as IDataObject)['webhook-id'];
		// Without the option set, the trigger loads the object, as the default of the option says
		const { includeObject = true } = this.getNodeParameter('options', {}) as {
			includeObject?: boolean;
		};
		if (includeObject && typeof event.data?.url === 'string') {
			// Deleted, not readable for the token, no answer in time or no valid address: start the workflow without
			// the object; an error would only make Haben retry for 31 hours and start nothing
			try {
				const path = new URL(event.data.url).pathname;
				if (!OBJECT_PATH.test(path))
					throw new NodeOperationError(this.getNode(), `No object address of the API: ${path}`);
				event.object =
					(await habenRequest.call(this, 'GET', path.slice('/api/v1'.length), {
						missingOk: true,
						timeout: OBJECT_TIMEOUT_MS,
					})) ?? null;
			} catch (error) {
				event.object = null;
				event.objectError = (error as Error).message;
			}
		}
		return { workflowData: [this.helpers.returnJsonArray(event)] };
	}
}
