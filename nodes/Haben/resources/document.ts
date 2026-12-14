import type { INodeProperties } from 'n8n-workflow';
import { choice, externalFilters, resource } from './shared';

/** Receipts (Belege): incoming invoices and other vouchers */
export const documentDescription: INodeProperties[] = resource({
	value: 'document',
	label: 'Receipt',
	path: 'belege',
	filters: [
		choice('Status', 'status', [
			['To Review', 'neu'],
			['Booked', 'gebucht'],
			['Waiting for Exchange Rate', 'wartend'],
		]),
		...externalFilters(),
	],
});
