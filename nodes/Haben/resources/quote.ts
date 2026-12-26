import type { INodeProperties } from 'n8n-workflow';
import { choice, idFilter, resource, sent } from './shared';

export const quoteDescription: INodeProperties[] = resource({
	value: 'quote',
	label: 'Quote',
	path: 'angebote',
	pdf: true,
	filters: [
		choice('Status', 'status', [
			['Final', 'final'],
			['Draft', 'draft'],
		]),
		idFilter('Contact ID', 'contactId'),
		sent('Number', 'number', 'query', { description: 'Only the quote with this number' }),
	],
});
