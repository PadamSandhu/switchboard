# Switchboard

Self-hosted feature flag, percentage rollout, and A/B/n experiment evaluation platform built with TypeScript, Fastify, SQLite (`sql.js`), Server-Sent Events, and Next.js.

## Architecture

- **Deterministic Evaluation SDK (`src/sdk/`)**: Pure 32-bit `murmurhash3_x86_32` hashing `(flagKey:salt:subjectKey)` into `0..9999` basis points, SemVer comparator, prerequisite cycle guard, ordered attribute rules, monotonic rollout gating, and weighted multivariate experiment splits.
- **SQLite Persistence & Audit Log (`src/server/`)**: `sql.js`-backed store with optimistic concurrency (`expectedVersion` -> HTTP `409`), SHA-256 hashed SDK API keys, ETag-cached ruleset snapshots, and structured before/after JSON field diffs in `audit_events`.
- **Fastify API & SSE Stream (`src/server/app.ts`, `src/server/sse.ts`)**: REST endpoints under `/api/v1/*` and a real-time Server-Sent Events stream (`/api/v1/stream`) with ring-buffer replay on `Last-Event-ID`.
- **Admin Dashboard (`src/pages/`, `src/components/`)**: Next.js console for environment switching, flag rollouts, rule editing, dry-run evaluation inspection, experiment traffic splits, and audit diff filtering.

## Quick Start

```bash
npm install --no-package-lock
npm run seed
npm run server
```

In a second terminal, start the Next.js admin UI:

```bash
npm run dev
```

## API Overview

- `GET /api/health`
- `GET /api/v1/flags` / `POST /api/v1/flags`
- `GET /api/v1/flags/:key`
- `PUT /api/v1/flags/:key/environments/:env`
- `GET /api/v1/experiments` / `POST /api/v1/experiments`
- `POST /api/v1/evaluate`
- `GET /api/v1/ruleset` (supports `If-None-Match` ETag & `x-sdk-key`)
- `GET /api/v1/stream` (SSE with `Last-Event-ID` replay)
- `GET /api/v1/audit`

## Testing

```bash
npm run typecheck
npm test
```
