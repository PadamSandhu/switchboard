# switchboard

![TypeScript](https://img.shields.io/badge/TypeScript-SDK_%2B_API-0969da?style=flat&logo=typescript&logoColor=white)
![MurmurHash3](https://img.shields.io/badge/MurmurHash3-0..9999_buckets-1f6feb?style=flat&labelColor=0d1117)
![SSE Last-Event-ID](https://img.shields.io/badge/SSE-Last--Event--ID-2da44e?style=flat&labelColor=0d1117)

Switchboard allows feature flags and percentage-based rollouts. Users are assigned a bucket between 0 and 9999, based on a MurmurHash3 of one or more properties of the user. So increasing the percentage for a feature, say from 10% to 25%, will include all users who had it enabled before, but require no state about individual users.

## Evaluating a flag from TypeScript

```ts
import { SwitchboardClient } from "./src/sdk/client";

const client = new SwitchboardClient({
  baseUrl: "http://127.0.0.1:4100",
  environment: "production",
  sdkKey: process.env.SWITCHBOARD_SDK_KEY
});

await client.sync();
const result = client.evaluate("checkout-one-click", {
  subjectKey: "usr_84920",
  attributes: { email: "alex.rivera@northstarcommerce.com", appVersion: "2.5.1" }
});
```

## SSE catch-up & endpoints

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./docs/architecture-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset="./docs/architecture-light.svg" />
  <img alt="switchboard flag evaluation and SSE streaming architecture" src="./docs/architecture-light.svg" />
</picture>

Clients can listen for changes to all rules via SSE, at `GET /api/v1/stream`. They can specify a `Last-Event-ID` on reconnection, and will receive any changes to flags or experiments since then, read out of the database. This avoids having to fetch the complete current set of rules via `GET /api/v1/ruleset`. Various other endpoints provide information about flags, environments, experiments, and so on: `/api/v1/flags`, `/api/v1/experiments`, `POST /api/v1/evaluate`, `GET /api/v1/audit`.

## Running Fastify & Next.js

![Feature flags dashboard](./docs/demo.gif)

After initializing the database with some default flags, you can run the Fastify backend (port 4100) and Next.js front end (port 3000):

```bash
npm install
npm run seed
npm run server
```

```bash
npm run dev
```

```bash
npm run typecheck && npm test
```
