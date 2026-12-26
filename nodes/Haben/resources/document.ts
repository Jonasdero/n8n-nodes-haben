import type {
	IDataObject,
	IExecuteSingleFunctions,
	IHttpRequestOptions,
	INodeProperties,
} from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';
import { choice, externalFilters, resource, sent } from './shared';

const show = { resource: ['document'], operation: ['upload'] };

/** The file goes as multipart/form-data, together with the fields that n8n collected in the body */
async function fileToForm(
	this: IExecuteSingleFunctions,
	requestOptions: IHttpRequestOptions,
): Promise<IHttpRequestOptions> {
	const field = this.getNodeParameter('binaryPropertyName') as string;
	const { fileName, mimeType } = this.helpers.assertBinaryData(field);
	const file = await this.helpers.getBinaryDataBuffer(field);
	const form = new FormData();
	form.append('datei', new Blob([new Uint8Array(file)], { type: mimeType }), fileName || 'beleg');
	for (const [name, value] of Object.entries((requestOptions.body ?? {}) as IDataObject)) {
		if (value === undefined || value === null) continue;
		// As text, each object would be "[object Object]": two receipts with the same external ID
		if (typeof value !== 'string' && typeof value !== 'number') {
			throw new NodeOperationError(this.getNode(), `${name} must be text, got ${typeof value}`);
		}
		form.append(name, String(value));
	}
	// Without a content type, the HTTP client sets multipart/form-data with the boundary
	const headers = { ...requestOptions.headers };
	delete headers['Content-Type'];
	return { ...requestOptions, headers, body: form as unknown as IHttpRequestOptions['body'] };
}

/** Receipts (Belege): incoming invoices and other vouchers */
export const documentDescription: INodeProperties[] = [
	...resource({
		value: 'document',
		label: 'Receipt',
		path: 'belege',
		operations: [
			{
				name: 'Upload',
				value: 'upload',
				action: 'Upload a receipt',
				description: 'Upload a file as a receipt that you review and book in Haben',
				routing: {
					request: { method: 'POST', url: '/belege' },
					send: { preSend: [fileToForm] },
				},
			},
		],
		filters: [
			choice('Status', 'status', [
				['To Review', 'neu'],
				['Booked', 'gebucht'],
				['Waiting for Exchange Rate', 'wartend'],
			]),
			...externalFilters(),
		],
	}),
	{
		displayName: 'Input Binary Field',
		name: 'binaryPropertyName',
		type: 'string',
		required: true,
		default: 'data',
		hint: 'The name of the input binary field that holds the file, for example attachment_0 for the first attachment of an email',
		description: 'PDF, JPEG, PNG, WebP, HEIC or e-invoice XML, up to 20 MB',
		displayOptions: { show },
	},
	{
		displayName: 'Additional Fields',
		name: 'additionalFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		displayOptions: { show },
		options: [
			sent('File Name', 'dateiname', 'body', {
				description: 'Name of the receipt in Haben. Default: the name of the file.',
			}),
			sent('Note', 'note', 'body', { typeOptions: { rows: 3 } }),
			sent('External Source', 'externalSource', 'body', {
				description:
					'System the receipt comes from, for example mail, in lowercase. With External ID, a second call returns the existing receipt instead of a new one.',
			}),
			sent('External ID', 'externalId', 'body', {
				description: 'ID of the document in the external source',
			}),
		],
	},
];
