# Contributing

This library has zero runtime dependencies — please keep it that way.

## Running locally

```sh
npm ci
npm run typecheck
npm run build
npm test
```

## Pull requests

Mock all HTTP calls with a stub `fetch` in tests. Never commit real bot tokens or chat IDs.
