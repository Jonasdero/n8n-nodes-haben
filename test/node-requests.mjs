// Requests that the action node sends, read from its description in the build
import { Haben } from '../dist/nodes/Haben/Haben.node.js';

/** '=/kontakte/{{encodeURIComponent($parameter.contactId)}}' → '/kontakte/{id}' */
export const apiPath = (url) => url.replace(/^=/, '').replace(/\{\{.*?\}\}/g, '{id}');

/** Requests of the action node with the query and body fields sent to each */
export function requests() {
	const { properties } = new Haben().description;
	const found = [];
	for (const op of properties.filter((p) => p.name === 'operation')) {
		const resource = op.displayOptions.show.resource[0];
		for (const option of op.options) {
			const fields = [];
			const collect = (props, show) => {
				for (const p of props) {
					const s = p.displayOptions?.show ?? show;
					const applies =
						(!s?.resource || s.resource.includes(resource)) &&
						(!s?.operation || s.operation.includes(option.value));
					if (!applies) continue;
					if (p.routing?.send?.property) fields.push(p.routing.send);
					if (p.options)
						collect(
							p.options.flatMap((o) => o.values ?? [o]),
							s,
						);
				}
			};
			collect(properties, undefined);
			found.push({ resource, name: option.value, request: option.routing.request, fields });
		}
	}
	return found;
}
