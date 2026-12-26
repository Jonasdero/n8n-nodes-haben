# n8n-nodes-haben

This is the n8n community node for [Haben](https://haben.app/). It adds two nodes to [n8n](https://n8n.io/): the **Haben** node reads and writes Haben data in a workflow, and the **Haben Trigger** node starts a workflow when something happens in Haben, for example when an invoice is paid. You can create and update contacts, create invoice drafts, upload receipts, download documents as PDF, and read invoices, quotes, receipts, articles, time entries and other documents.

Haben is self-hosted bookkeeping for freelancers and small companies in Germany: invoices with ZUGFeRD and XRechnung, receipts, bank reconciliation and VAT returns. n8n is a [fair-code licensed](https://docs.n8n.io/sustainable-use-license/) workflow automation platform.

[Installation](#installation) · [Credentials](#credentials) · [Operations](#operations) · [Examples](#examples) · [Limits](#limits) · [Troubleshooting](#troubleshooting) · [Compatibility](#compatibility) · [Usage](#usage) · [Development](#development) · [Resources](#resources) · [Version history](#version-history)

## Installation

The npm package is `n8n-nodes-haben`.

In a self-hosted n8n, install it in the editor:

1. Open **Settings → Community Nodes**.
2. Select **Install**.
3. Enter `n8n-nodes-haben`.
4. Select the checkbox that accepts the risk of community nodes, then select **Install**.

The **Haben** and **Haben Trigger** nodes then show in the nodes panel. To install from a shell instead, run `npm install n8n-nodes-haben` in the `~/.n8n/nodes` folder of your n8n and restart n8n. The [installation guide](https://docs.n8n.io/integrations/community-nodes/installation/) of n8n has the details, also for n8n Cloud, which installs only verified community nodes.

n8n must reach your Haben instance over the network. The trigger also needs Haben to reach n8n.

## Credentials

1. In Haben, open **Einstellungen → KI-Assistenten und API** and switch on the access.
2. Create an API token. Give it only the rights from the [tables below](#operations) that your workflow uses. Use one token for n8n, not one shared with other tools.
3. In n8n, open **Credentials → Create credential**, search for **Haben API** and fill in:
   - **Haben URL**: the address of your Haben instance, for example `https://haben.example.com`. Without `/api/v1`.
   - **API Token**: the token from step 2.
4. Save. n8n runs the credential test. In the **Haben** or **Haben Trigger** node, select this credential.

The credential test reads one contact. A token without `kontakte:lesen` fails the test. It still works for the operations its rights allow.

If n8n and Haben run in the same Docker network, use the internal address, for example `http://haben-app:3000`. Haben accepts webhook addresses in a private network. Over the internet, use HTTPS.

## Operations

**Haben** (action node)

| Resource           | Operation                                                                       | Right of the API token         |
| ------------------ | ------------------------------------------------------------------------------- | ------------------------------ |
| Article            | Get, Get Many (search by text, archived)                                        | `artikel:lesen`                |
| Contact            | Create, Update                                                                  | `kontakte:schreiben`           |
| Contact            | Get, Get Many (search by text, archived)                                        | `kontakte:lesen`               |
| Delivery Note      | Get, Get Many (filter by status, order confirmation, external ID), Download PDF | `lieferscheine:lesen`          |
| Invoice            | Create Draft                                                                    | `rechnungen:entwuerfe`         |
| Invoice            | Get, Get Many (filter by status, contact, external source and ID), Download PDF | `rechnungen:lesen`             |
| Order Confirmation | Get, Get Many (filter by external source and ID), Download PDF                  | `auftragsbestaetigungen:lesen` |
| Quote              | Get, Get Many (filter by status, contact, number), Download PDF                 | `angebote:lesen`               |
| Receipt            | Upload                                                                          | `belege:anlegen`               |
| Receipt            | Get, Get Many (filter by status, external source and ID)                        | `belege:lesen`                 |
| Recurring Invoice  | Get, Get Many (filter by status, contact)                                       | `rechnungen:lesen`             |
| Time Entry         | Get, Get Many (filter by status, contact, work day)                             | `leistungen:lesen`             |

The node creates invoice drafts only. You check and finalize them in Haben. An uploaded receipt waits in Haben until you review and book it. No operation books, cancels or sends data to the tax office. The node can also run as a tool of the n8n AI Agent node.

For an endpoint of the [REST API](https://haben.app/api.html) without an operation here, use the **HTTP Request** node with the **Haben API** credential. Give the path with `/api/v1`, for example `POST https://haben.example.com/api/v1/lieferscheine` for a delivery note draft.

[docs/usage.md](docs/usage.md) lists every field of each operation with its name, type and default.

**Haben Trigger**

Starts the workflow when something happens in Haben. The trigger loads the list of events from your Haben instance, so events of a newer Haben show without a node update. The first Haben version with webhooks has these events:

| Event                                                     | Right of the API token |
| --------------------------------------------------------- | ---------------------- |
| Invoice Finalized, Sent by Email, Paid in Full, Cancelled | `rechnungen:lesen`     |
| Quote Finalized, Accepted, Declined                       | `angebote:lesen`       |
| Receipt Uploaded, Booked                                  | `belege:lesen`         |
| Contact Created, Updated                                  | `kontakte:lesen`       |

The trigger also needs `webhooks:verwalten`. When you publish the workflow, the trigger creates a webhook in Haben. When you unpublish it, the trigger deletes the webhook. In Haben, the webhook shows with the name of the token under **Einstellungen → KI-Assistenten und API → Webhooks**.

## Examples

**Create an invoice draft for each shop order.** A **Webhook** node receives the order. **Haben → Contact → Get Many** with the filter **Search** set to the customer's email finds the contact. An **If** node checks whether the search found one. If not, **Contact → Create** adds the contact. **Invoice → Create Draft** then takes the `id` of the contact as **Contact ID**, adds one line item for each order line, and sets **External Source** to `shop` and **External ID** to the order number. When the shop sends the order twice, Haben returns the first draft and creates no second one. You check and finalize the draft in Haben.

**Tell the team when an invoice is paid.** **Haben Trigger** with the event **Invoice Paid in Full** starts the workflow. A **Slack** or **Send Email** node reads `{{ $json.object.number }}` for the invoice number and `{{ $json.object.customer }}` for the customer. Add a filter on `{{ $json.eventId }}` with **Remove Duplicates**, because Haben can deliver an event twice.

**Send receipts from a mailbox to Haben.** An **Email Trigger (IMAP)** node with **Download Attachments** on starts the workflow for each email. **Haben → Receipt → Upload** with **Input Binary Field** set to `attachment_0` uploads the first attachment. In Haben, the receipt shows as **Zu prüfen**. The first attachment can also be an image from the email signature. To upload each attachment and leave out such images, see [Upload](docs/usage.md#upload).

**Email an invoice from your own address.** **Haben Trigger** with the event **Invoice Finalized** starts the workflow. **Haben → Invoice → Download PDF** with `{{ $json.data.id }}` as **Invoice ID** loads the PDF into the field `data`. A **Send Email** node attaches the field `data`.

**List open time entries every Monday.** **Schedule Trigger** runs weekly. **Haben → Time Entry → Get Many** with **Return All** on and the filter **Status** set to **Open** returns the entries that are not invoiced. Each entry has `contactId`, `workedOn`, `minutes` and `description`. A **Summarize** node adds up `minutes` for each `contactId`, and a **Code** node turns the total into thousandths of an hour for the quantity of an **Invoice → Create Draft** line (90 minutes are `1500`).

## Limits

Haben accepts 120 requests per minute per token. The node sends one request per item. **Return All** sends one request per 500 entries, so 10,000 invoices cost 21 requests (the last page is empty). The trigger sends one request per event when it loads the object. These requests count against the same limit. For larger runs, use the **Loop Over Items** node with a **Wait** node. Contacts have no external reference: a run that fails midway and runs again can create a contact twice. Search for the contact first.

## Troubleshooting

| Symptom                                   | Cause and fix                                                                                                                       |
| ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| The credential test fails with `401`      | The token is wrong, expired or revoked. Create a new token in Haben and put it into the credential.                                 |
| An operation fails with `403`             | The token lacks a right. The message names it. Add it to the token in Haben.                                                        |
| `The ID must be a UUID`                   | The ID field is empty or holds a value that is not a Haben ID. Use the `id` from the output of a Create or Get Many operation.      |
| `Line 1: quantity must be a whole number` | Create Draft takes quantities in thousandths, prices in cents and tax rates in basis points, as whole numbers. See [Units](#units). |
| `429`                                     | The token sent more than 120 requests per minute. Use **Loop Over Items** with a **Wait** node.                                     |
| The trigger does not start the workflow   | See [When events do not arrive](#when-events-do-not-arrive).                                                                        |

[docs/usage.md](docs/usage.md#errors) has the same list with more messages.

## Compatibility

Tested with n8n 2.50 and 3.7 and with Haben 0.19.1. The **Haben** node needs Haben 0.18.0 or later: older versions have no delivery notes, order confirmations or PDF download in the REST API and answer with `404`. The package is built against `n8n-workflow` 2.50.14 and uses n8n nodes API version 1. The trigger needs [webhooks](https://haben.app/webhooks.html), so Haben 0.19.0 or later. With an older version, publishing the workflow fails with a message that says so.

Within REST API version 1, Haben only adds events and fields. New fields show in the output without a node update.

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

Haben sends a small event: its `type`, the `id` of the object and its API address in `data.url`. With **Options → Include Full Object** on (the default), the trigger loads the object and adds it as `object`. If the object is deleted before the trigger loads it, `object` is `null`. If the token may not read it, or Haben does not answer within 10 seconds, `object` is `null` and `objectError` names the cause. The workflow starts in each case. When a step needs the object, switch the option off and read the object with the Haben node, which can retry. Switch the option off when you only need the ID.

**Test** in the webhook list of Haben sends an event of type `webhook.test`. It starts the workflow like any other event. Filter on `type` if a test must not run your steps.

The trigger checks the signature of each event ([Standard Webhooks](https://www.standardwebhooks.com/)) and rejects events that are not from Haben, or older than five minutes, with `401`. An event can arrive twice. Each item has `eventId`, which is the same for every attempt of one event. Use it to detect duplicates.

### When events do not arrive

- When the activation fails, n8n 3.7 shows a message with the reason and a mark on **Publish**. n8n 2.50 shows only the mark. Hover over it: n8n names the trigger that failed, but not the reason. Check the causes below.
- A token without the right for an event: Haben answers `403` and names the missing right.
- Haben rejects a webhook address with `422` when it points to a link-local or unspecified address, such as `169.254.169.254` or `0.0.0.0`, also behind a host name. Addresses in a private network and on the same computer are allowed. Set `N8N_WEBHOOK_URL` of n8n (`WEBHOOK_URL` in older versions) to an address that Haben can reach, then publish the workflow again. Haben also answers `422` when the token already has 50 webhooks: delete a webhook that is not used in Haben.
- When you change the events or the address of n8n, publish the workflow again. The trigger then replaces the webhook in Haben. Events that Haben had not delivered yet to the old webhook are lost.
- A token expires after 30, 90 or 365 days, and the webhook belongs to the token that created it. Before the token expires, create a new token. Unpublish the workflow: the trigger deletes the webhook with the old token. Put the new token into the credential, then publish the workflow. If the old token has already expired, delete its webhook in Haben by hand. When you delete a token in Haben, Haben deletes its webhooks too.
- A webhook belongs to the address of Haben. When you restore a backup into a test instance under another address, its webhooks show as **Andere Adresse** and the test instance sends nothing. To use a webhook there, select **Fortsetzen** in Haben.
- Haben sends nothing while the webhook is paused, the API access is off, or the token is expired or revoked.
- After Haben moves to another address, change the Haben URL in the credential and publish the workflow again. The trigger then replaces the webhook, because Haben sends nothing to a webhook created under the old address.

## Development

[AGENTS.md](AGENTS.md#way-of-working) has the setup and the checks before each pull request. They apply to people and to AI coding agents. [Testing](docs/testing.md) explains the tests and the check in n8n. [GitHub Actions](docs/github-actions.md) explains the checks of each pull request, how to release a version and how npm publishing is set up.

## Resources

- [Full documentation](https://roser-systeme.de/docs/n8n-nodes-haben)
- [Operation and field reference](docs/usage.md)
- [n8n community nodes documentation](https://docs.n8n.io/integrations/#community-nodes)
- [Haben REST API](https://haben.app/api.html) and [webhooks](https://haben.app/webhooks.html)
- [Report an issue](https://github.com/Jonasdero/n8n-nodes-haben/issues)

## Author and license

Written by Jonas Roser, [roser-systeme.de](https://roser-systeme.de). Released under the [MIT license](LICENSE).

## Version history

See [CHANGELOG.md](CHANGELOG.md).
