import type {
	IAuthenticateGeneric,
	Icon,
	ICredentialTestRequest,
	ICredentialType,
	INodeProperties,
} from 'n8n-workflow';

export class HabenApi implements ICredentialType {
	name = 'habenApi';

	displayName = 'Haben API';

	icon: Icon = {
		light: 'file:../nodes/Haben/haben.svg',
		dark: 'file:../nodes/Haben/haben.dark.svg',
	};

	documentationUrl = 'https://github.com/Jonasdero/n8n-nodes-haben#credentials';

	properties: INodeProperties[] = [
		{
			displayName: 'Haben URL',
			name: 'url',
			type: 'string',
			required: true,
			default: '',
			placeholder: 'https://haben.example.com',
			description:
				'Address of your Haben instance, without /api/v1. Inside the same Docker network this can be http://haben-app:3000.',
		},
		{
			displayName: 'API Token',
			name: 'token',
			type: 'string',
			typeOptions: { password: true },
			required: true,
			default: '',
			description:
				'Token from Haben → Einstellungen → KI-Assistenten und API. Give it only the rights the workflow needs.',
		},
	];

	authenticate: IAuthenticateGeneric = {
		type: 'generic',
		properties: {
			headers: {
				Authorization: '=Bearer {{$credentials.token}}',
			},
		},
	};

	// Reads one contact: a token without kontakte:lesen fails this test but still works for the rights it has
	test: ICredentialTestRequest = {
		request: {
			baseURL:
				'={{$credentials.url.trim().replace(/\\/+$/, "").replace(/\\/api\\/v1$/, "")}}/api/v1',
			url: '/kontakte',
			qs: { limit: 1 },
		},
	};
}
