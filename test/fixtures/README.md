# Test fixtures

`openapi.json` is the API description that a Haben instance serves at `/api/v1/openapi.json`, from the oldest Haben version that the node supports. `test/contract.test.mjs` checks the nodes against it.

## Source and licence

Its field `info.license` names `AGPL-3.0-only`. This repository is under the MIT licence. The owner of Haben permits this file in this repository as test data. The file is not part of the npm package, which contains only `dist/`.

`.prettierignore` excludes the file, so that it stays as Haben serves it.

## Update `openapi.json`

Change the file only when the oldest supported Haben version changes.

1. Get `/api/v1/openapi.json` from a Haben test instance of that version. Take only this file from the instance. Nothing else from an instance goes into the repository.
2. Replace `openapi.json` with it.
3. Change the supported Haben version in the README, section "Compatibility".
4. Run `pnpm run build && pnpm test`.

Do not add data from real bookkeeping to a fixture.
