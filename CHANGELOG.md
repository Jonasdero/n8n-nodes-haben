# Changelog

## 0.1.3

- Package: the author email is an address that receives mail, so that n8n can verify the author of the community node.

## 0.1.2

- Haben Trigger: when Haben rejects the webhook address of n8n with `422`, for example a link-local or unspecified address, the activation of the trigger fails with a message that names the address, the reason of Haben, `N8N_WEBHOOK_URL` of n8n and what to do at the limit of 50 webhooks.
- README: the trigger needs the first Haben release with webhooks; the `422` cases; how n8n 2.50 shows a failed activation; Haben deletes the webhooks of a deleted token.

## 0.1.1

- Create Draft stops with an error when a quantity, price or tax rate of a line is empty or not a whole number. Before, an empty expression became 0, for example a line with the price 0.
- Haben Trigger: when it replaces a webhook, a failed delete of one older webhook no longer keeps the other older webhooks in Haben.
- Haben Trigger: when the selection has one event twice, the trigger no longer misses that another event of the webhook in Haben is not selected any more. The order of the events does not matter.
- Haben Trigger: when the object address of an event is not one of the API, or Haben does not answer within 10 seconds, the workflow starts with `object: null` and `objectError`. Before, an address that was not valid made the delivery fail, and a slow answer made Haben send the event again.
- Publish: the workflow logs in to npm only with trusted publishing and runs the n8n scan again before it publishes.

## 0.1.0

- Haben node: create, update, get and search contacts; create invoice drafts, also one per external order; get and list invoices, quotes, receipts, recurring invoices, order confirmations, delivery notes, articles and time entries. All amounts and quantities use the units of the API (cents, thousandths, basis points).
- Haben Trigger: starts a workflow on the events your Haben instance offers (11 in the first version with webhooks), checks the signature of each event, adds its `eventId` for duplicates and can load the full object.
