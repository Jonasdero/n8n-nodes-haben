// Runs against the build: pnpm run build && pnpm test
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Haben } from '../dist/nodes/Haben/Haben.node.js';

const id = '0b9c2f1e-7a51-4c1b-9a3e-2f6d8c4b5a10';
const node = { name: 'Haben', type: 'haben', typeVersion: 1, parameters: {} };
const routing = (resource, operation) =>
	new Haben().description.properties
		.find((p) => p.name === 'operation' && p.displayOptions.show.resource.includes(resource))
		.options.find((o) => o.value === operation).routing;

const file = Buffer.from('%PDF-1.7 receipt');
/** What n8n gives a preSend function, with one file in the field attachment_0 */
const uploadContext = (
	binary = { fileName: 'Rechnung März.pdf', mimeType: 'application/pdf' },
) => ({
	getNode: () => node,
	getNodeParameter: () => 'attachment_0',
	helpers: {
		assertBinaryData: (field) => {
			assert.equal(field, 'attachment_0');
			return binary;
		},
		getBinaryDataBuffer: async () => file,
	},
});
const upload = (body, context = uploadContext()) => {
	const [fileToForm] = routing('document', 'upload').send.preSend;
	const headers = { Accept: 'application/json', 'Content-Type': 'application/json' };
	return fileToForm.call(context, { url: '/belege', headers, body });
};

test('uploads the file of the input field with its name, type and the optional fields', async () => {
	const request = await upload({ note: 'per Mail', externalSource: 'mail', externalId: 4711 });
	const sent = request.body.get('datei');
	assert.equal(sent.name, 'Rechnung März.pdf');
	assert.equal(sent.type, 'application/pdf');
	assert.deepEqual(Buffer.from(await sent.arrayBuffer()), file);
	assert.equal(request.body.get('note'), 'per Mail');
	assert.equal(request.body.get('externalSource'), 'mail');
	assert.equal(request.body.get('externalId'), '4711');
	// The HTTP client sets multipart/form-data with the boundary only when no type is set
	assert.deepEqual(request.headers, { Accept: 'application/json' });
});

test('uploads a file without a name', async () => {
	const request = await upload({}, uploadContext({ mimeType: 'image/png' }));
	assert.equal(request.body.get('datei').name, 'beleg');
});

test('never sends an unset value or an object as text, because an external ID must be unique', async () => {
	const request = await upload({ note: null, externalId: undefined });
	assert.deepEqual([...request.body.keys()], ['datei']);
	await assert.rejects(upload({ externalId: { a: 1 } }), /externalId must be text/);
});

const PDF_RESOURCES = {
	invoice: 'rechnungen',
	quote: 'angebote',
	orderConfirmation: 'auftragsbestaetigungen',
	deliveryNote: 'lieferscheine',
};
const download = (response) => {
	const [pdfToBinary] = routing('invoice', 'downloadPdf').output.postReceive;
	const context = {
		getNode: () => node,
		getNodeParameter: () => 'pdf',
		getInputData: () => ({ json: { id, to: 'a' }, binary: { terms: { fileName: 'agb.pdf' } } }),
		helpers: {
			prepareBinaryData: async (data, fileName, mimeType) => ({ data, fileName, mimeType }),
		},
	};
	return pdfToBinary.call(context, [], response);
};
const errorResponse = (statusCode, message) => ({
	statusCode,
	headers: { 'content-type': 'application/json; charset=utf-8' },
	body: Buffer.from(JSON.stringify({ error: { code: 'x', message } })),
});

test('downloads the PDF of each document and stops on an ID that is not a UUID', async () => {
	for (const [resource, path] of Object.entries(PDF_RESOURCES)) {
		const { request, send } = routing(resource, 'downloadPdf');
		assert.equal(request.url, `=/${path}/{{encodeURIComponent($parameter.${resource}Id)}}/pdf`);
		assert.equal(request.encoding, 'arraybuffer');
		const context = { getNode: () => node, getNodeParameter: () => '' };
		await assert.rejects(send.preSend[0].call(context, {}), /UUID/);
	}
});

test('puts the PDF under the name from Haben into the output field and keeps the input', async () => {
	const [item] = await download({
		statusCode: 200,
		headers: {
			'content-type': 'application/pdf',
			'content-disposition': "attachment; filename*=UTF-8''Rechnung-2026%2D1%20%C3%84.pdf",
		},
		body: file,
	});
	assert.deepEqual(item.json, { id, to: 'a' });
	assert.deepEqual(item.binary, {
		terms: { fileName: 'agb.pdf' },
		pdf: { data: file, fileName: 'Rechnung-2026-1 Ä.pdf', mimeType: 'application/pdf' },
	});
});

test('shows the message of Haben when there is no PDF', async () => {
	await assert.rejects(download(errorResponse(409, 'Die Rechnung ist ein Entwurf')), (error) => {
		assert.equal(error.constructor.name, 'NodeApiError');
		assert.equal(error.httpCode, '409');
		assert.equal(error.description, 'Die Rechnung ist ein Entwurf');
		return true;
	});
});

test('refuses a web page instead of a PDF, for example the login page of a proxy', async () => {
	const page = { statusCode: 200, headers: { 'content-type': 'text/html' } };
	await assert.rejects(
		download({ ...page, body: Buffer.from('<html>Login</html>') }),
		/did not return a PDF/,
	);
});
