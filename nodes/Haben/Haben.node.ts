import { NodeConnectionTypes, type INodeType, type INodeTypeDescription } from 'n8n-workflow';
import { contactDescription } from './resources/contact';
import { documentDescription } from './resources/document';
import { invoiceDescription } from './resources/invoice';
import { otherResources } from './resources/other';
import { quoteDescription } from './resources/quote';

export class Haben implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Haben',
		name: 'haben',
		icon: { light: 'file:haben.svg', dark: 'file:haben.dark.svg' },
		group: ['transform'],
		version: 1,
		subtitle: '={{$parameter["operation"] + ": " + $parameter["resource"]}}',
		description:
			'Create and update contacts, create invoice drafts, upload receipts, download PDFs, and read the data of Haben',
		defaults: { name: 'Haben' },
		usableAsTool: true,
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		credentials: [{ name: 'habenApi', required: true }],
		requestDefaults: {
			baseURL:
				'={{$credentials.url.trim().replace(/\\/+$/, "").replace(/\\/api\\/v1$/, "")}}/api/v1',
			headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
		},
		properties: [
			{
				displayName: 'Resource',
				name: 'resource',
				type: 'options',
				noDataExpression: true,
				options: [
					{ name: 'Article', value: 'article' },
					{ name: 'Contact', value: 'contact' },
					{ name: 'Delivery Note', value: 'deliveryNote' },
					{ name: 'Invoice', value: 'invoice' },
					{ name: 'Order Confirmation', value: 'orderConfirmation' },
					{ name: 'Quote', value: 'quote' },
					{ name: 'Receipt', value: 'document' },
					{ name: 'Recurring Invoice', value: 'recurringInvoice' },
					{ name: 'Time Entry', value: 'timeEntry' },
				],
				default: 'contact',
			},
			...contactDescription,
			...invoiceDescription,
			...quoteDescription,
			...documentDescription,
			...otherResources,
		],
	};
}
