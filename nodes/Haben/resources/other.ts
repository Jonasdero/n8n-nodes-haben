import type { INodeProperties } from 'n8n-workflow';
import { choice, externalFilters, idFilter, resource, sent } from './shared';

/** Resources the node reads only; write them with the HTTP Request node and the Haben API credential */
export const otherResources: INodeProperties[] = [
	...resource({
		value: 'article',
		label: 'Article',
		path: 'artikel',
		filters: [
			sent('Search', 'q', 'query', {
				description: 'Article number or name contains this text, ignoring case',
			}),
			{
				displayName: 'Archived',
				name: 'archived',
				type: 'boolean',
				default: false,
				description: 'Whether to include archived articles',
				routing: { send: { type: 'query', property: 'archived' } },
			},
		],
	}),
	...resource({
		value: 'deliveryNote',
		label: 'Delivery Note',
		path: 'lieferscheine',
		pdf: true,
		filters: [
			choice('Status', 'status', [
				['Final', 'final'],
				['Draft', 'draft'],
			]),
			idFilter('Order Confirmation ID', 'orderConfirmationId'),
			...externalFilters(),
		],
	}),
	...resource({
		value: 'orderConfirmation',
		label: 'Order Confirmation',
		path: 'auftragsbestaetigungen',
		pdf: true,
		filters: externalFilters(),
	}),
	...resource({
		value: 'recurringInvoice',
		label: 'Recurring Invoice',
		path: 'rechnungen/wiederkehrend',
		filters: [
			choice('Status', 'status', [
				['Active', 'aktiv'],
				['Paused', 'pausiert'],
				['Ended', 'beendet'],
			]),
			idFilter('Contact ID', 'contactId'),
		],
	}),
	...resource({
		value: 'timeEntry',
		label: 'Time Entry',
		path: 'leistungen',
		filters: [
			choice('Status', 'status', [
				['Open', 'offen'],
				['Invoiced', 'abgerechnet'],
				['Not Billable', 'nicht-abrechenbar'],
			]),
			idFilter('Contact ID', 'contactId'),
			sent('From', 'from', 'query', {
				placeholder: 'YYYY-MM-DD',
				description: 'Work day from, inclusive',
			}),
			sent('To', 'to', 'query', {
				placeholder: 'YYYY-MM-DD',
				description: 'Work day to, inclusive',
			}),
		],
	}),
];
