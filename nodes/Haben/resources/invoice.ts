import type {
	IDataObject,
	IExecuteSingleFunctions,
	IHttpRequestOptions,
	INodeProperties,
} from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';
import { choice, externalFilters, idFilter, resource, sent } from './shared';

const show = { resource: ['invoice'] };

/** Line items go as the array the API expects; Haben checks the values and names a wrong one */
export async function linesToBody(
	this: IExecuteSingleFunctions,
	requestOptions: IHttpRequestOptions,
): Promise<IHttpRequestOptions> {
	const lines = this.getNodeParameter('lines.line', []) as IDataObject[];
	if (lines.length === 0) {
		throw new NodeOperationError(this.getNode(), 'Add at least one line item');
	}
	// An empty expression would become 0 with Number(): a free line instead of an error
	const whole = (line: IDataObject, field: string, index: number): number => {
		const value = line[field];
		const number =
			typeof value === 'number'
				? value
				: typeof value === 'string' && /^\s*[+-]?\d+\s*$/.test(value)
					? Number(value)
					: NaN;
		if (!Number.isSafeInteger(number)) {
			throw new NodeOperationError(
				this.getNode(),
				`Line ${index + 1}: ${field} must be a whole number, got "${String(value)}"`,
			);
		}
		return number;
	};
	const body = (requestOptions.body ?? {}) as IDataObject;
	body.lines = lines.map((line, index) => ({
		description: line.description,
		quantity: whole(line, 'quantity', index),
		unit: line.unit,
		unitPrice: whole(line, 'unitPrice', index),
		taxRate: whole(line, 'taxRate', index),
		...(line.detail ? { detail: line.detail } : {}),
	}));
	return { ...requestOptions, body };
}

export const invoiceDescription: INodeProperties[] = [
	...resource({
		value: 'invoice',
		label: 'Invoice',
		path: 'rechnungen',
		pdf: true,
		operations: [
			{
				name: 'Create Draft',
				value: 'create',
				action: 'Create a draft invoice',
				description: 'Create a draft that you check and finalize in Haben',
				routing: {
					request: { method: 'POST', url: '/rechnungen' },
					send: { preSend: [linesToBody] },
				},
			},
		],
		filters: [
			choice('Status', 'status', [
				['Final', 'final'],
				['Draft', 'draft'],
			]),
			idFilter('Contact ID', 'contactId'),
			...externalFilters(),
		],
	}),
	{
		displayName: 'Contact ID',
		name: 'contactId',
		type: 'string',
		required: true,
		default: '',
		description:
			'UUID of the customer in Haben, for example from the Create or Get Many operation of Contact',
		displayOptions: { show: { ...show, operation: ['create'] } },
		routing: { send: { type: 'body', property: 'contactId' } },
	},
	{
		displayName: 'Line Items',
		name: 'lines',
		type: 'fixedCollection',
		typeOptions: { multipleValues: true },
		placeholder: 'Add Line Item',
		default: {},
		required: true,
		displayOptions: { show: { ...show, operation: ['create'] } },
		options: [
			{
				displayName: 'Line Item',
				name: 'line',
				values: [
					{
						displayName: 'Description',
						name: 'description',
						type: 'string',
						default: '',
						required: true,
					},
					{
						displayName: 'Detail',
						name: 'detail',
						type: 'string',
						default: '',
						description: 'Second line below the description',
					},
					{
						displayName: 'Quantity',
						name: 'quantity',
						type: 'number',
						typeOptions: { numberPrecision: 0 },
						default: 1000,
						required: true,
						description: 'In thousandths, as in the API: 1000 for 1 piece, 1500 for 1.5 hours',
					},
					{
						displayName: 'Tax Rate',
						name: 'taxRate',
						type: 'options',
						options: [
							{
								name: '19 %',
								value: 1900,
							},
							{
								name: '7 %',
								value: 700,
							},
							{
								name: '0 %',
								value: 0,
							},
						],
						default: 1900,
					},
					{
						displayName: 'Unit',
						name: 'unit',
						type: 'string',
						default: 'Stk.',
						required: true,
						description: 'For example Std., Tag, Monat, Stk., Psch. or km.',
					},
					{
						displayName: 'Unit Price',
						name: 'unitPrice',
						type: 'number',
						typeOptions: { numberPrecision: 0 },
						default: 0,
						required: true,
						description: 'Net price per unit in cents, as in the API: 12050 for 120.50 euros',
					},
				],
			},
		],
	},
	{
		displayName: 'Additional Fields',
		name: 'additionalFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		displayOptions: { show: { ...show, operation: ['create'] } },
		options: [
			sent('Invoice Date', 'issueDate', 'body', {
				placeholder: 'YYYY-MM-DD',
				description: 'Default: today',
			}),
			{
				displayName: 'Payment Term (Days)',
				name: 'paymentTermDays',
				type: 'number',
				typeOptions: { minValue: 0, maxValue: 120 },
				default: 14,
				description: 'Default: the term from the company settings',
				routing: { send: { type: 'body', property: 'paymentTermDays' } },
			},
			sent('Intro Text', 'intro', 'body', { typeOptions: { rows: 3 } }),
			sent('Closing Text', 'note', 'body', { typeOptions: { rows: 3 } }),
			sent('Buyer Order Reference', 'buyerOrderReference', 'body'),
			sent('External Source', 'externalSource', 'body', {
				description:
					'System the invoice comes from, for example twenty. With External ID, a second call returns the existing draft instead of a new one.',
			}),
			sent('External ID', 'externalId', 'body', {
				description: 'ID of the order or deal in the external source',
			}),
		],
	},
];
