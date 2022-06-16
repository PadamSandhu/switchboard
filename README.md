# switchboard

A simple feature-flagging system, written using Fastify and Next.js. Users are assigned a value between 0 and 9999, based on a MurmurHash3 of various inputs. Increasing the percentage of users to be enabled will therefore include all currently enabled users. Changes to rules are pushed out to all listening clients, with the ability to re-send any missed updates using Last-Event-ID. All changes are recorded, showing old and new values, in a SQLite table.

## Quick Start

```bash
npm install --no-package-lock
npm run seed
npm run server
```

Start the Next.js dashboard in a second terminal:

```bash
npm run dev
```

## SDK Example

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

## API Routes

- `GET /api/health`
- `GET /api/v1/flags` / `POST /api/v1/flags`
- `GET /api/v1/flags/:key`
- `PUT /api/v1/flags/:key/environments/:env`
- `GET /api/v1/experiments` / `POST /api/v1/experiments`
- `POST /api/v1/evaluate`
- `GET /api/v1/ruleset`
- `GET /api/v1/stream`
- `GET /api/v1/audit`

## Tests

```bash
npm run typecheck
npm test
```

## License

MIT
