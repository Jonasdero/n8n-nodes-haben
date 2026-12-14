# n8n-nodes-haben

This is an n8n community node. It lets you use [Haben](https://haben.app/) in your n8n workflows.

Haben is self-hosted bookkeeping for freelancers and small companies in Germany: invoices with ZUGFeRD and XRechnung, receipts, bank reconciliation and VAT returns.

[n8n](https://n8n.io/) is a [fair-code licensed](https://docs.n8n.io/sustainable-use-license/) workflow automation platform.

[Installation](#installation) · [Operations](#operations) · [Credentials](#credentials) · [Limits](#limits) · [Compatibility](#compatibility) · [Usage](#usage) · [Development](#development) · [Resources](#resources) · [Version history](#version-history)

## Installation

Follow the [installation guide](https://docs.n8n.io/integrations/community-nodes/installation/) in the n8n community nodes documentation. The package name is `n8n-nodes-haben`.

## Operations

**Haben** (action node)

| Resource           | Operation                                                         | Right of the API token         |
| ------------------ | ----------------------------------------------------------------- | ------------------------------ |
| Article            | Get, Get Many (search by text, archived)                          | `artikel:lesen`                |
| Contact            | Create, Update                                                    | `kontakte:schreiben`           |
| Contact            | Get, Get Many (search by text, archived)                          | `kontakte:lesen`               |
| Delivery Note      | Get, Get Many (filter by status, order confirmation, external ID) | `lieferscheine:lesen`          |
| Invoice            | Create Draft                                                      | `rechnungen:entwuerfe`         |
| Invoice            | Get, Get Many (filter by status, contact, external source and ID) | `rechnungen:lesen`             |
| Order Confirmation | Get, Get Many (filter by external source and ID)                  | `auftragsbestaetigungen:lesen` |
| Quote              | Get, Get Many (filter by status, contact, number)                 | `angebote:lesen`               |
| Receipt            | Get, Get Many (filter by status, external source and ID)          | `belege:lesen`                 |
| Recurring Invoice  | Get, Get Many (filter by status, contact)                         | `rechnungen:lesen`             |
| Time Entry         | Get, Get Many (filter by status, contact, work day)               | `leistungen:lesen`             |

The node creates invoice drafts only. You check and finalize them in Haben. No operation books, cancels or sends data to the tax office.

For an endpoint of the [REST API](https://haben.app/api.html) without an operation here, use the **HTTP Request** node with the **Haben API** credential. Give the path with `/api/v1`, for example `POST https://haben.example.com/api/v1/lieferscheine` for a delivery note draft.

**Haben Trigger**

Starts the workflow when something happens in Haben. The trigger loads the list of events from your Haben instance, so events of a newer Haben show without a node update. The first Haben version with webhooks has these events:

| Event                                                     | Right of the API token |
| --------------------------------------------------------- | ---------------------- |
| Invoice Finalized, Sent by Email, Paid in Full, Cancelled | `rechnungen:lesen`     |
| Quote Finalized, Accepted, Declined                       | `angebote:lesen`       |
| Receipt Uploaded, Booked                                  | `belege:lesen`         |
| Contact Created, Updated                                  | `kontakte:lesen`       |

The trigger also needs `webhooks:verwalten`. When you publish the workflow, the trigger creates a webhook in Haben. When you unpublish it, the trigger deletes the webhook. In Haben, the webhook shows with the name of the token under **Einstellungen → KI-Assistenten und API → Webhooks**.

## Credentials

1. In Haben, open **Einstellungen → KI-Assistenten und API** and switch on the access.
2. Create an API token. Give it only the rights from the tables above that your workflow uses. Use one token for n8n, not one shared with other tools.
3. In n8n, create a **Haben API** credential:
   - **Haben URL**: the address of your Haben instance, for example `https://haben.example.com`. Without `/api/v1`.
   - **API Token**: the token from step 2.

The credential test reads one contact. A token without `kontakte:lesen` fails the test. It still works for the operations its rights allow.

If n8n and Haben run in the same Docker network, use the internal address, for example `http://haben-app:3000`. Haben accepts webhook addresses in a private network. Over the internet, use HTTPS.

## Limits

Haben accepts 120 requests per minute per token. The node sends one request per item. **Return All** sends one request per 500 entries, so 10,000 invoices cost 20 requests. For larger runs, use the **Loop Over Items** node with a **Wait** node. Contacts have no external reference: a run that fails midway and runs again can create a contact twice. Search for the contact first.

## Compatibility

Tested with n8n 2.50 and Haben with REST API version 1. The trigger needs a Haben version with webhooks. With an older version, publishing the workflow fails with a message that says so.

Within REST API version 1, Haben only adds events and fields. The node ignores fields it does not know.

## Usage

### Units

The node uses the units of the Haben API in both directions, the same as its API description and the HTTP Request node:

| Value               | Unit         | Example                  |
| ------------------- | ------------ | ------------------------ |
| Quantity            | thousandths  | `1500` for 1.5 hours     |
| Unit price, amounts | cents        | `12050` for 120.50 euros |
| Tax rate            | basis points | `1900` for 19 %          |

Unit prices are net. Values that you read from an invoice have the units of Create Draft. Create Draft sets description, quantity, unit, unit price, tax rate and detail of a line; for other line fields, such as `itemNumber` or `arbeitskosten`, use the HTTP Request node. To convert a value in an expression, use for example `{{ Math.round($json.price * 100) }}`.

### One draft per order

Set **External Source** (for example `shop`) and **External ID** (the order number) in the additional fields of Create Draft. A second call with the same pair returns the existing invoice unchanged and does not create a new one, also when the invoice is finalized. When you delete the draft in Haben, the pair is free again.

### Trigger data

Haben sends a small event: its `type`, the `id` of the object and its API address in `data.url`. With **Include Full Object** on, the trigger loads the object and adds it as `object`. If the object is deleted before the trigger loads it, `object` is `null`. If the token may not read it, `object` is `null` and `objectError` names the cause. Switch the option off when you only need the ID.

**Test** in the webhook list of Haben sends an event of type `webhook.test`. It starts the workflow like any other event. Filter on `type` if a test must not run your steps.

The trigger checks the signature of each event ([Standard Webhooks](https://www.standardwebhooks.com/)) and rejects events that are not from Haben, or older than five minutes, with `401`. An event can arrive twice. Each item has `eventId`, which is the same for every attempt of one event. Use it to detect duplicates.

### When events do not arrive

- In n8n 2, a failed activation shows only in the n8n log. The workflow still shows as published. A token without the right for an event causes this: Haben answers `403` and names the missing right.
- When you change the events or the address of n8n, publish the workflow again. The trigger then replaces the webhook in Haben. Events that Haben had not delivered yet to the old webhook are lost.
- A token expires after 30, 90 or 365 days, and the webhook belongs to the token that created it. Before the token expires, create a new token. Unpublish the workflow: the trigger deletes the webhook with the old token. Put the new token into the credential, then publish the workflow. If the old token has already expired, delete its webhook in Haben by hand.
- A webhook belongs to the address of Haben. When you restore a backup into a test instance under another address, its webhooks show as **Andere Adresse** and the test instance sends nothing. To use a webhook there, select **Fortsetzen** in Haben.
- Haben sends nothing while the webhook is paused, the API access is off, or the token is expired or revoked.
- After Haben moves to another address, change the Haben URL in the credential and publish the workflow again. The trigger then replaces the webhook, because Haben sends nothing to a webhook created under the old address.

### Example: Twenty CRM

[`examples/twenty-crm.json`](examples/twenty-crm.json) connects [Twenty](https://twenty.com/) and Haben. Import it in n8n with **Import from File**.

- A deal in Twenty moves to _Customer_: the workflow finds or creates the company as a contact in Haben and creates an invoice draft. External source `twenty` and the deal ID keep it to one draft per deal.
- Haben books the payment of such an invoice: the workflow adds a note to the deal in Twenty.

The note _About_ in the workflow lists the credentials, the scopes of the token and the webhook to add in Twenty. Twenty and Haben must reach n8n, and n8n must reach both.

## Development

Needs Node.js 24.

```sh
npm ci --ignore-scripts
npm run lint
npm run build && npm test
npm run dev   # starts n8n on http://localhost:5678 with this node
```

The tests run without n8n and without Haben. They compare the node with the API description of the oldest supported Haben version in `test/fixtures/openapi.json`.

[GitHub Actions](docs/github-actions.md) explains the checks of each pull request, how to release a version and how npm publishing is set up.

## Resources

- [n8n community nodes documentation](https://docs.n8n.io/integrations/#community-nodes)
- [Haben REST API](https://haben.app/api.html) and [webhooks](https://haben.app/webhooks.html)

## Version history

See [CHANGELOG.md](CHANGELOG.md).
