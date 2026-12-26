import type {
	IExecuteSingleFunctions,
	IHttpRequestOptions,
	IN8nHttpFullResponse,
	INodeExecutionData,
	INodeProperties,
	INodePropertyOptions,
	INodePropertyRouting,
	JsonObject,
} from 'n8n-workflow';
import { jsonParse, NodeApiError, NodeOperationError } from 'n8n-workflow';

/** Haben returns at most 500 entries per page */
const PAGE_SIZE = 500;

/** ID field for one object; the value is encoded, so it can never leave its path segment */
export function idField(resource: string, name: string, displayName: string): INodeProperties {
	return {
		displayName,
		name,
		type: 'string',
		required: true,
		default: '',
		description: `UUID of the ${displayName.replace(/ ID$/, '').toLowerCase()} in Haben`,
		displayOptions: { show: { resource: [resource], operation: ['get', 'update', 'downloadPdf'] } },
	};
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Stops before the request: an empty ID would read /path/, which is the list, not one object */
function checkId(idName: string) {
	return async function (
		this: IExecuteSingleFunctions,
		requestOptions: IHttpRequestOptions,
	): Promise<IHttpRequestOptions> {
		const id = this.getNodeParameter(idName);
		if (typeof id !== 'string' || !UUID.test(id)) {
			throw new NodeOperationError(this.getNode(), `The ID must be a UUID, got "${String(id)}"`);
		}
		return requestOptions;
	};
}

/** Request for one object by its ID: GET to read it, PATCH to change it */
export function idRouting(
	method: 'GET' | 'PATCH',
	path: string,
	idName: string,
): INodePropertyRouting {
	return {
		request: { method, url: `=/${path}/{{encodeURIComponent($parameter.${idName})}}` },
		send: { preSend: [checkId(idName)] },
	};
}

/** Puts the PDF into the output field; the rest of the input item stays, for example the address for an email */
async function pdfToBinary(
	this: IExecuteSingleFunctions,
	_items: INodeExecutionData[],
	response: IN8nHttpFullResponse,
): Promise<INodeExecutionData[]> {
	const body = response.body as Buffer;
	const isPdf = String(response.headers['content-type']).startsWith('application/pdf');
	if (response.statusCode !== 200 || !isPdf) {
		const answer = jsonParse<{ error?: { message?: string } }>(body.toString(), {
			fallbackValue: {},
		});
		throw new NodeApiError(this.getNode(), answer as JsonObject, {
			httpCode: String(response.statusCode),
			description:
				answer.error?.message ??
				'Haben did not return a PDF. Check the Haben URL in the credential.',
		});
	}
	const disposition = String(response.headers['content-disposition']);
	const name = /filename\*=UTF-8''([^;]+)/i.exec(disposition)?.[1];
	const input = this.getInputData() as INodeExecutionData;
	const pdf = await this.helpers.prepareBinaryData(
		body,
		name ? decodeURIComponent(name) : 'document.pdf',
		'application/pdf',
	);
	const field = this.getNodeParameter('binaryPropertyName') as string;
	return [{ json: input.json, binary: { ...input.binary, [field]: pdf } }];
}

/** Request for the PDF of one document */
function pdfRouting(path: string, idName: string): INodePropertyRouting {
	return {
		request: {
			method: 'GET',
			url: `=/${path}/{{encodeURIComponent($parameter.${idName})}}/pdf`,
			encoding: 'arraybuffer',
			// n8n cannot read the message of Haben out of a binary answer; pdfToBinary does
			ignoreHttpStatusErrors: true,
		},
		send: { preSend: [checkId(idName)] },
		output: { postReceive: [pdfToBinary] },
	};
}

/** Request for a list, page by page when Return All is on */
export function getManyRouting(path: string): INodePropertyRouting {
	return {
		request: { method: 'GET', url: `/${path}` },
		send: { paginate: '={{$parameter.returnAll}}' },
		operations: {
			pagination: {
				type: 'offset',
				properties: {
					limitParameter: 'limit',
					offsetParameter: 'offset',
					pageSize: PAGE_SIZE,
					// No rootProperty here: postReceive below already takes the list out of each page
					type: 'query',
				},
			},
		},
		output: { postReceive: [{ type: 'rootProperty', properties: { property: 'data' } }] },
	};
}

/** Return All and Limit for a list */
export function getManyFields(resource: string): INodeProperties[] {
	const show = { resource: [resource], operation: ['getAll'] };
	return [
		{
			displayName: 'Return All',
			name: 'returnAll',
			type: 'boolean',
			default: false,
			description: 'Whether to return all results or only up to a given limit',
			displayOptions: { show },
		},
		{
			displayName: 'Limit',
			name: 'limit',
			type: 'number',
			typeOptions: { minValue: 1, maxValue: PAGE_SIZE },
			default: 50,
			description: 'Max number of results to return',
			displayOptions: { show: { ...show, returnAll: [false] } },
			routing: { send: { type: 'query', property: 'limit' } },
		},
	];
}

/** Optional string field sent as query parameter or body property of the same name */
export function sent(
	displayName: string,
	name: string,
	type: 'query' | 'body',
	extra: Partial<INodeProperties> = {},
): INodeProperties {
	return {
		displayName,
		name,
		type: 'string',
		default: '',
		routing: { send: { type, property: name } },
		...extra,
	} as INodeProperties;
}

/** Optional choice sent as query parameter of the same name; the first option is the default */
export function choice(
	displayName: string,
	name: string,
	options: Array<[label: string, value: string]>,
): INodeProperties {
	const property: INodeProperties = {
		displayName,
		name,
		type: 'options',
		options: options.map(([label, value]) => ({ name: label, value })),
		default: '',
		routing: { send: { type: 'query', property: name } },
	};
	// The lint rule wants a default in the literal; the real one is the first option
	return { ...property, default: options[0][1] };
}

/** UUID filter sent as query parameter of the same name */
export const idFilter = (displayName: string, name: string, description?: string) =>
	sent(displayName, name, 'query', description ? { description } : {});

/** The pair External Source and External ID as list filter */
export const externalFilters = (): INodeProperties[] => [
	sent('External Source', 'externalSource', 'query'),
	sent('External ID', 'externalId', 'query', {
		description: 'Only together with External Source',
	}),
];

/**
 * One resource of the REST API: Get and Get Many on `/<path>` and `/<path>/{id}`, Download PDF on `/<path>/{id}/pdf`
 * with `pdf`, plus the operations a resource adds (for example Create). The ID parameter is `<value>Id`; Update uses it too.
 */
export function resource(spec: {
	value: string;
	label: string;
	path: string;
	pdf?: boolean;
	operations?: INodePropertyOptions[];
	filters?: INodeProperties[];
}): INodeProperties[] {
	const { value, label, path } = spec;
	const show = { resource: [value] };
	const idName = `${value}Id`;
	const article = /^[AEIOU]/.test(label) ? 'an' : 'a';
	const operations: INodePropertyOptions[] = [
		...(spec.operations ?? []),
		...(spec.pdf
			? [
					{
						name: 'Download PDF',
						value: 'downloadPdf',
						action: `Download the PDF of ${article} ${label.toLowerCase()}`,
						routing: pdfRouting(path, idName),
					},
				]
			: []),
		{
			name: 'Get',
			value: 'get',
			action: `Get ${article} ${label.toLowerCase()}`,
			routing: idRouting('GET', path, idName),
		},
		{
			name: 'Get Many',
			value: 'getAll',
			action: `Get many ${label.toLowerCase().replace(/y$/, 'ie')}s`,
			routing: getManyRouting(path),
		},
	];
	return [
		{
			displayName: 'Operation',
			name: 'operation',
			type: 'options',
			noDataExpression: true,
			displayOptions: { show },
			options: operations.sort((a, b) => a.name.localeCompare(b.name)),
			default: 'getAll',
		},
		idField(value, idName, `${label} ID`),
		...(spec.pdf
			? [
					{
						displayName: 'Put Output File in Field',
						name: 'binaryPropertyName',
						type: 'string',
						required: true,
						default: 'data',
						hint: 'The name of the output binary field to put the file in',
						displayOptions: { show: { ...show, operation: ['downloadPdf'] } },
					} as INodeProperties,
				]
			: []),
		...getManyFields(value),
		...(spec.filters?.length
			? [
					{
						displayName: 'Filters',
						name: 'filters',
						type: 'collection',
						placeholder: 'Add Filter',
						default: {},
						displayOptions: { show: { ...show, operation: ['getAll'] } },
						options: spec.filters,
					} as INodeProperties,
				]
			: []),
	];
}
