# Haben node reference

This page lists every resource, operation, field and trigger event of the n8n Haben nodes (`n8n-nodes-haben`). It follows the node source, so each field name here is the name that you see in the editor and use in expressions or as an AI tool. For install and setup, read the [README](../README.md).

- [How the nodes work](#how-the-nodes-work)
- [Contact](#contact)
- [Invoice](#invoice)
- [Quote](#quote)
- [Receipt](#receipt)
- [Article, Delivery Note, Order Confirmation, Recurring Invoice, Time Entry](#read-only-resources)
- [Haben Trigger](#haben-trigger)
- [Errors](#errors)

## How the nodes work

The **Haben** node has two selectors: **Resource** and **Operation**. It sends one request to the [Haben REST API](https://haben.app/api.html) for each input item and returns the answer as one output item. **Get Many** returns one item for each entry.

The node can run as a tool of the n8n AI Agent node.

### Rights of the API token

Each operation needs one right on the API token of the credential. A token without the right gets a `403` from Haben that names the right.

| Right                          | Operations                                                                         |
| ------------------------------ | ---------------------------------------------------------------------------------- |
| `kontakte:lesen`               | Contact Get, Get Many; credential test                                             |
| `kontakte:schreiben`           | Contact Create, Update                                                             |
| `rechnungen:entwuerfe`         | Invoice Create Draft                                                               |
| `rechnungen:lesen`             | Invoice Get, Get Many; Recurring Invoice Get, Get Many                             |
| `angebote:lesen`               | Quote Get, Get Many                                                                |
| `belege:lesen`                 | Receipt Get, Get Many                                                              |
| `artikel:lesen`                | Article Get, Get Many                                                              |
| `lieferscheine:lesen`          | Delivery Note Get, Get Many                                                        |
| `auftragsbestaetigungen:lesen` | Order Confirmation Get, Get Many                                                   |
| `leistungen:lesen`             | Time Entry Get, Get Many                                                           |
| `webhooks:verwalten`           | Haben Trigger (creates and deletes its webhook), plus the read right of each event |

### Get and Get Many

Every resource has both operations.

| Field           | Used by     | Type             | Description                                                                                                |
| --------------- | ----------- | ---------------- | ---------------------------------------------------------------------------------------------------------- |
| `<Resource> ID` | Get, Update | string, required | UUID of the object in Haben. The node stops before the request when the value is not a UUID.               |
| Return All      | Get Many    | boolean          | Off by default. On: the node reads page by page, 500 entries per request.                                  |
| Limit           | Get Many    | number           | 1 to 500, default 50. Shown when Return All is off.                                                        |
| Filters         | Get Many    | collection       | Optional filters. Each resource has its own, listed below. Without a filter, the node returns all entries. |

The ID field of each resource is named after the resource: `contactId`, `invoiceId`, `quoteId`, `articleId`, `deliveryNoteId`, `orderConfirmationId`, `recurringInvoiceId` and `timeEntryId`. The ID field of **Receipt** is `documentId`.

### Units

The node sends and returns the units of the Haben API.

| Value               | Unit         | Example                  |
| ------------------- | ------------ | ------------------------ |
| Quantity            | thousandths  | `1500` for 1.5 hours     |
| Unit price, amounts | cents        | `12050` for 120.50 euros |
| Tax rate            | basis points | `1900` for 19 %          |

## Contact

| Operation | Right                | Fields                                       |
| --------- | -------------------- | -------------------------------------------- |
| Create    | `kontakte:schreiben` | **Name** (required), **Additional Fields**   |
| Update    | `kontakte:schreiben` | **Contact ID** (required), **Update Fields** |
| Get       | `kontakte:lesen`     | **Contact ID** (required)                    |
| Get Many  | `kontakte:lesen`     | **Return All**, **Limit**, **Filters**       |

**Additional Fields** (Create) and **Update Fields** (Update, which also has **Name**) hold these fields. Update changes only the fields that you add.

| Field           | API name       | Type    | Description                                      |
| --------------- | -------------- | ------- | ------------------------------------------------ |
| Customer Number | `kundennummer` | string  | Empty: Haben assigns the next number.            |
| Email           | `email`        | string  |                                                  |
| Phone           | `telefon`      | string  |                                                  |
| Street          | `strasse`      | string  |                                                  |
| Address Line 2  | `adresszusatz` | string  |                                                  |
| Postal Code     | `plz`          | string  |                                                  |
| City            | `ort`          | string  |                                                  |
| Country         | `land`         | string  | ISO 3166 code, for example `DE`.                 |
| VAT ID          | `ustId`        | string  | For example `DE123456789`.                       |
| IBAN            | `iban`         | string  |                                                  |
| Leitweg-ID      | `leitwegId`    | string  | Routing ID for e-invoices to public authorities. |
| Is Customer     | `isCustomer`   | boolean | Default on.                                      |
| Is Supplier     | `isSupplier`   | boolean | Default off.                                     |

**Filters** of Get Many:

| Filter   | Type    | Description                                                       |
| -------- | ------- | ----------------------------------------------------------------- |
| Search   | string  | Name, email or customer number contains this text, ignoring case. |
| Archived | boolean | Include archived contacts.                                        |

Haben has no external reference for contacts. A run that fails and then runs again can create the same contact twice. Search for the contact before you create it.

## Invoice

| Operation    | Right                  | Fields                                                                |
| ------------ | ---------------------- | --------------------------------------------------------------------- |
| Create Draft | `rechnungen:entwuerfe` | **Contact ID**, **Line Items** (both required), **Additional Fields** |
| Get          | `rechnungen:lesen`     | **Invoice ID** (required)                                             |
| Get Many     | `rechnungen:lesen`     | **Return All**, **Limit**, **Filters**                                |

Create Draft makes a draft that you check and finalize in Haben. No operation of the node finalizes, books, cancels or sends an invoice.

**Create Draft fields**

| Field      | API name    | Type   | Description                                                             |
| ---------- | ----------- | ------ | ----------------------------------------------------------------------- |
| Contact ID | `contactId` | string | UUID of the customer. Take it from Contact Create or Get Many.          |
| Line Items | `lines`     | list   | At least one line. The node stops with an error when the list is empty. |

Each **Line Item** has these fields:

| Field       | API name      | Type    | Required | Description                                                                          |
| ----------- | ------------- | ------- | -------- | ------------------------------------------------------------------------------------ |
| Description | `description` | string  | yes      | Text of the line.                                                                    |
| Detail      | `detail`      | string  | no       | Second line below the description.                                                   |
| Quantity    | `quantity`    | number  | yes      | Whole number in thousandths. `1000` is one piece, `1500` is 1.5 hours. Default 1000. |
| Unit        | `unit`        | string  | yes      | For example `Std.`, `Tag`, `Monat`, `Stk.`, `Psch.` or `km`. Default `Stk.`.         |
| Unit Price  | `unitPrice`   | number  | yes      | Net price per unit in cents. `12050` is 120.50 euros. Default 0.                     |
| Tax Rate    | `taxRate`     | options | yes      | `1900` (19 %, default), `700` (7 %) or `0` (0 %).                                    |

An empty or non-integer quantity, unit price or tax rate stops the item with the message `Line <n>: <field> must be a whole number`. For other line fields, such as `itemNumber`, use the HTTP Request node.

**Additional Fields**

| Field                 | API name              | Type   | Description                                                                                                               |
| --------------------- | --------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------- |
| Invoice Date          | `issueDate`           | string | `YYYY-MM-DD`. Default: today.                                                                                             |
| Payment Term (Days)   | `paymentTermDays`     | number | 0 to 120. Default: the term of the company settings in Haben.                                                             |
| Intro Text            | `intro`               | string | Text above the lines.                                                                                                     |
| Closing Text          | `note`                | string | Text below the lines.                                                                                                     |
| Buyer Order Reference | `buyerOrderReference` | string | The order number of the customer.                                                                                         |
| External Source       | `externalSource`      | string | The system that the invoice comes from, for example `shop`. With External ID, a second call returns the existing invoice. |
| External ID           | `externalId`          | string | The order or deal ID in the external source.                                                                              |

With **External Source** and **External ID**, a second call with the same pair returns the existing invoice unchanged and creates no new one. This also holds when the invoice is finalized. When you delete the draft in Haben, the pair is free again.

**Filters** of Get Many:

| Filter          | Type    | Description                              |
| --------------- | ------- | ---------------------------------------- |
| Status          | options | `Final` or `Draft`.                      |
| Contact ID      | string  | UUID of the customer.                    |
| External Source | string  | Only invoices from this external source. |
| External ID     | string  | Only together with External Source.      |

## Quote

| Operation | Right            | Fields                                 |
| --------- | ---------------- | -------------------------------------- |
| Get       | `angebote:lesen` | **Quote ID** (required)                |
| Get Many  | `angebote:lesen` | **Return All**, **Limit**, **Filters** |

| Filter     | Type    | Description                      |
| ---------- | ------- | -------------------------------- |
| Status     | options | `Final` or `Draft`.              |
| Contact ID | string  | UUID of the customer.            |
| Number     | string  | Only the quote with this number. |

## Receipt

Receipts are incoming invoices and other vouchers. The resource value is `document`, so the ID field is named `documentId`.

| Operation | Right          | Fields                                 |
| --------- | -------------- | -------------------------------------- |
| Get       | `belege:lesen` | **Receipt ID** (required)              |
| Get Many  | `belege:lesen` | **Return All**, **Limit**, **Filters** |

| Filter          | Type    | Description                                           |
| --------------- | ------- | ----------------------------------------------------- |
| Status          | options | `To Review`, `Booked` or `Waiting for Exchange Rate`. |
| External Source | string  | Only receipts from this external source.              |
| External ID     | string  | Only together with External Source.                   |

## Read-only resources

These resources have Get and Get Many only. To write them, use the HTTP Request node with the **Haben API** credential.

| Resource           | Right                          | Filters of Get Many                                                                                                           |
| ------------------ | ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------- |
| Article            | `artikel:lesen`                | **Search** (article number or name contains the text), **Archived**                                                           |
| Delivery Note      | `lieferscheine:lesen`          | **Status** (`Final`, `Draft`), **Order Confirmation ID**, **External Source**, **External ID**                                |
| Order Confirmation | `auftragsbestaetigungen:lesen` | **External Source**, **External ID**                                                                                          |
| Recurring Invoice  | `rechnungen:lesen`             | **Status** (`Active`, `Paused`, `Ended`), **Contact ID**                                                                      |
| Time Entry         | `leistungen:lesen`             | **Status** (`Open`, `Invoiced`, `Not Billable`), **Contact ID**, **From** and **To** (work day, `YYYY-MM-DD`, both inclusive) |

## Haben Trigger

The trigger starts a workflow when Haben sends a webhook event. When you publish the workflow, the trigger creates a webhook in Haben. When you unpublish the workflow, the trigger deletes it.

The API token needs `webhooks:verwalten` and the read right of each selected event.

### Parameters

| Field              | Type         | Description                                                                                                                        |
| ------------------ | ------------ | ---------------------------------------------------------------------------------------------------------------------------------- |
| Event Names or IDs | multi-select | Required. The list comes from the API description of your Haben instance, so events of a newer Haben show without a node update.   |
| Options            | collection   | **Include Full Object** (default on): load the invoice, quote, receipt or contact from the API and add it to the item as `object`. |

### Events

The first Haben version with webhooks offers these 11 events.

| Event                 | Value                      | Right of the token |
| --------------------- | -------------------------- | ------------------ |
| Invoice Finalized     | `rechnung.festgeschrieben` | `rechnungen:lesen` |
| Invoice Sent by Email | `rechnung.versendet`       | `rechnungen:lesen` |
| Invoice Paid in Full  | `rechnung.bezahlt`         | `rechnungen:lesen` |
| Invoice Cancelled     | `rechnung.storniert`       | `rechnungen:lesen` |
| Quote Finalized       | `angebot.festgeschrieben`  | `angebote:lesen`   |
| Quote Accepted        | `angebot.angenommen`       | `angebote:lesen`   |
| Quote Declined        | `angebot.abgelehnt`        | `angebote:lesen`   |
| Receipt Uploaded      | `beleg.hochgeladen`        | `belege:lesen`     |
| Receipt Booked        | `beleg.gebucht`            | `belege:lesen`     |
| Contact Created       | `kontakt.angelegt`         | `kontakte:lesen`   |
| Contact Updated       | `kontakt.geaendert`        | `kontakte:lesen`   |

### Output

| Field         | Description                                                                                                                                                    |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `type`        | The event value from the table, for example `rechnung.bezahlt`. The test event of Haben has the type `webhook.test`.                                           |
| `data.id`     | ID of the object.                                                                                                                                              |
| `data.url`    | API address of the object.                                                                                                                                     |
| `eventId`     | The same value for every delivery attempt of one event. Use it to detect duplicates.                                                                           |
| `object`      | The full object, when **Include Full Object** is on. `null` when the object is deleted, the token may not read it, or Haben does not answer within 10 seconds. |
| `objectError` | The reason, when `object` is `null` because of a failed read.                                                                                                  |

The trigger checks the signature of each event ([Standard Webhooks](https://www.standardwebhooks.com/)). It answers `401` to an event that is not from Haben or older than five minutes.

## Errors

| Message or status                          | Cause and fix                                                                                                                             |
| ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `The ID must be a UUID, got "..."`         | The ID field is empty or has another form. Use the `id` that Haben returned.                                                              |
| `Add at least one line item`               | Invoice Create Draft needs a line.                                                                                                        |
| `Line <n>: <field> must be a whole number` | Quantity, unit price or tax rate is empty, has decimals, or is not a number. Convert to thousandths, cents or basis points.               |
| `401`                                      | The token is wrong, expired or revoked. Create a new token and put it into the credential.                                                |
| `403`                                      | The token lacks a right. Haben names it. Add it to the token.                                                                             |
| `422` when you publish the trigger         | Haben rejects the webhook address, or the token has 50 webhooks. See [When events do not arrive](../README.md#when-events-do-not-arrive). |
| `429`                                      | More than 120 requests per minute for one token. Use **Loop Over Items** with a **Wait** node.                                            |
