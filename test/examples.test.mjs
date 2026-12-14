// Runs against the build: npm run build && npm test
// The example workflows in examples/ are imported by people: each Haben node in them must match the node
// of this version, and no file may carry credential IDs or addresses of a real installation.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { Haben } from '../dist/nodes/Haben/Haben.node.js';
import { HabenTrigger } from '../dist/nodes/HabenTrigger/HabenTrigger.node.js';

const dir = new URL('../examples/', import.meta.url);
const examples = readdirSync(dir)
	.filter((f) => f.endsWith('.json'))
	.map((file) => ({ file, raw: readFileSync(new URL(file, dir), 'utf8') }));

const nodeTypes = {
	'n8n-nodes-haben.haben': new Haben().description,
	'n8n-nodes-haben.habenTrigger': new HabenTrigger().description,
};

/** Properties of the node shown for the given parameters (displayOptions.show only) */
function shownProperties(description, parameters) {
	// n8n leaves a parameter with its default value out of the workflow file
	const value = (key) =>
		parameters[key] ?? description.properties.find((p) => p.name === key)?.default;
	return description.properties.filter((p) =>
		Object.entries(p.displayOptions?.show ?? {}).every(([key, values]) =>
			values.includes(value(key)),
		),
	);
}

test('there is at least one example', () => {
	assert.ok(examples.length > 0);
});

for (const { file, raw } of examples) {
	const workflow = JSON.parse(raw);

	test(`${file}: no credential IDs`, () => {
		for (const node of workflow.nodes) {
			for (const [type, credential] of Object.entries(node.credentials ?? {})) {
				assert.equal(credential.id, '', `${node.name}: ${type} has an ID`);
			}
		}
	});

	test(`${file}: addresses only under example.com`, () => {
		for (const [url] of raw.matchAll(/https?:\/\/[^\s"'`/{}]+/g)) {
			assert.match(url, /^https:\/\/([a-z0-9-]+\.)*example\.com$/, `${file} has ${url}`);
		}
	});

	test(`${file}: each Haben node uses parameters this version has`, () => {
		const nodes = workflow.nodes.filter((n) => n.type.startsWith('n8n-nodes-haben.'));
		assert.ok(nodes.length > 0, 'no Haben node');
		for (const node of nodes) {
			const description = nodeTypes[node.type];
			assert.ok(description, `${node.name}: unknown type ${node.type}`);
			assert.ok(
				[description.version].flat().includes(node.typeVersion),
				`${node.name}: version ${node.typeVersion}`,
			);
			const shown = shownProperties(description, node.parameters);
			for (const [key, value] of Object.entries(node.parameters)) {
				const property = shown.find((p) => p.name === key);
				assert.ok(property, `${node.name}: parameter ${key} does not exist here`);
				if (property.type === 'options') {
					assert.ok(
						property.options.some((o) => o.value === value),
						`${node.name}: ${key} has no option ${value}`,
					);
				}
				if (property.type === 'collection') {
					for (const field of Object.keys(value)) {
						assert.ok(
							property.options.some((o) => o.name === field),
							`${node.name}: ${key}.${field} does not exist`,
						);
					}
				}
			}
		}
	});
}
