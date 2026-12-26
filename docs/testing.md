# Testing

This page tells which tests exist, what they prove, and how to run them.

## Test layers

| Layer    | Files                             | Needs                                    | Proves                                                                                                                                                  |
| -------- | --------------------------------- | ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Unit     | `test/generic-functions.test.mjs` | the build                                | the webhook signature with the test vector of [Standard Webhooks](https://www.standardwebhooks.com/), the API address, the invoice lines, the ID checks |
| Unit     | `test/trigger.test.mjs`           | the build                                | how the trigger creates, replaces and deletes its webhook in Haben, and what `webhook()` emits                                                          |
| Unit     | `test/files.test.mjs`             | the build                                | the file and the fields that Upload sends, and what Download PDF makes of an answer                                                                     |
| Contract | `test/contract.test.mjs`          | the build                                | each operation, field and trigger request exists in the API description of Haben                                                                        |
| Unit     | `test/api-coverage.test.mjs`      | the build                                | `pnpm run api:coverage` finds operations and events that the nodes do not use                                                                           |
| Manual   | none                              | n8n, a Haben test instance with webhooks | the editor shows and runs the nodes, and the webhook works end to end                                                                                   |

The tests import the nodes from `dist/`. Build first:

```sh
pnpm run build && pnpm test
```

What the tests do not prove:

- The contract test checks the nodes against `test/fixtures/openapi.json`, the API description of the oldest Haben version that the node supports. It does not prove that a newer Haben still behaves the same.
- The tests run without n8n and without Haben. They do not prove what the editor shows or that Haben delivers a webhook.

There is no integration test against a real Haben. The check in n8n below takes its place.

## When a change needs a test

- A new operation, field or request: the contract test must cover it. If the fixture does not have the endpoint, the node needs a newer Haben version. See [test/fixtures/README.md](../test/fixtures/README.md).
- A bug fix: add a test that fails without the fix.
- A parameter that changes its type: test the old and the new value shape ([.agents/versioning.md](../.agents/versioning.md#in-this-repository)).
- A change of the webhook methods or of `webhook()`: extend `test/trigger.test.mjs`.
- A change of the signature check: keep the test vector of Standard Webhooks in `test/generic-functions.test.mjs` passing.

## Keep up with Haben

Haben releases about once a week. Within REST API version 1 it only adds endpoints, fields and events, so a new Haben does not break the node. The node only misses the new functions.

1. Watch the releases of [Speicherstadt/haben](https://github.com/Speicherstadt/haben/releases) on GitHub (**Watch → Custom → Releases**). Lines that start with `REST-API` or name webhooks tell what is new.
2. Get `/api/v1/openapi.json` from a Haben test instance of the new version. It needs no token.
3. List what the nodes do not use yet:

   ```sh
   pnpm run build && pnpm run api:coverage -- <file or URL of /api/v1/openapi.json>
   ```

   The list shows each operation without a node operation and each event that the trigger offers without a name. Such an event works already; it shows its value instead of a name. The list does not show new fields of operations that the node uses already; the release notes of Haben name them.

4. Open an issue for each gap that users need. Build it in its own pull request. Change `test/fixtures/openapi.json` only when the node then needs a newer Haben ([test/fixtures/README.md](../test/fixtures/README.md)).

## Check in n8n

Check a change in a real n8n when it changes what the editor shows, how a user runs a node, or the webhook. Use a Haben test instance with invented data and a token for it only.

```sh
pnpm run dev
```

This starts n8n on `http://localhost:5678` with the nodes. It needs Docker or Podman. Haben must reach the webhook address of this n8n. Then:

1. Open a workflow that you saved before the change, if the change touches existing fields. Check that it still runs.
2. Action node: add the node, fill in the changed fields, run it, and check the output and the messages.
3. Trigger: activate a workflow with the trigger. Check in Haben that the webhook exists. Cause a test event in Haben and check that the workflow starts with the expected data. Deactivate the workflow and check in Haben that the webhook is gone.

In the pull request, say what you checked in n8n, with the n8n and Haben versions, or say that you did not check it.
