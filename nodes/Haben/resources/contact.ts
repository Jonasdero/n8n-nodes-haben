import type { INodeProperties } from 'n8n-workflow';
import { idRouting, resource, sent } from './shared';

const show = { resource: ['contact'] };

/** Fields of a contact that create and update share */
const contactFields: INodeProperties[] = [
	sent('Customer Number', 'kundennummer', 'body', {
		description: 'Empty: Haben assigns the next number',
	}),
	sent('Email', 'email', 'body', { placeholder: 'name@email.com' }),
	sent('Phone', 'telefon', 'body'),
	sent('Street', 'strasse', 'body'),
	sent('Address Line 2', 'adresszusatz', 'body'),
	sent('Postal Code', 'plz', 'body'),
	sent('City', 'ort', 'body'),
	sent('Country', 'land', 'body', { description: 'ISO 3166 code, for example DE' }),
	sent('VAT ID', 'ustId', 'body', { placeholder: 'DE123456789' }),
	sent('IBAN', 'iban', 'body'),
	sent('Leitweg-ID', 'leitwegId', 'body', {
		description: 'Routing ID for e-invoices to public authorities',
	}),
	{
		displayName: 'Is Customer',
		name: 'isCustomer',
		type: 'boolean',
		default: true,
		routing: { send: { type: 'body', property: 'isCustomer' } },
	},
	{
		displayName: 'Is Supplier',
		name: 'isSupplier',
		type: 'boolean',
		default: false,
		routing: { send: { type: 'body', property: 'isSupplier' } },
	},
];

export const contactDescription: INodeProperties[] = [
	...resource({
		value: 'contact',
		label: 'Contact',
		path: 'kontakte',
		operations: [
			{
				name: 'Create',
				value: 'create',
				action: 'Create a contact',
				routing: { request: { method: 'POST', url: '/kontakte' } },
			},
			{
				name: 'Update',
				value: 'update',
				action: 'Update a contact',
				routing: idRouting('PATCH', 'kontakte', 'contactId'),
			},
		],
		filters: [
			sent('Search', 'q', 'query', {
				description: 'Name, email or customer number contains this text, ignoring case',
			}),
			{
				displayName: 'Archived',
				name: 'archived',
				type: 'boolean',
				default: false,
				description: 'Whether to include archived contacts',
				routing: { send: { type: 'query', property: 'archived' } },
			},
		],
	}),
	{
		displayName: 'Name',
		name: 'name',
		type: 'string',
		required: true,
		default: '',
		description: 'Company or person',
		displayOptions: { show: { ...show, operation: ['create'] } },
		routing: { send: { type: 'body', property: 'name' } },
	},
	{
		displayName: 'Additional Fields',
		name: 'additionalFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		displayOptions: { show: { ...show, operation: ['create'] } },
		options: contactFields,
	},
	{
		displayName: 'Update Fields',
		name: 'updateFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		displayOptions: { show: { ...show, operation: ['update'] } },
		options: [sent('Name', 'name', 'body'), ...contactFields],
	},
];
