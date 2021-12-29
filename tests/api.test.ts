import http from "http";
import { test } from "uvu";
import * as assert from "uvu/assert";
import { seedDatabase } from "../scripts/seed";
import { SwitchboardClient } from "../src/sdk/client";
import { buildApp } from "../src/server/app";
import { SwitchboardStore } from "../src/server/store";
import { FeatureFlag, RulesetDeltaEvent } from "../src/shared/types";

test("health and flag CRUD endpoints return expected status codes", async () => {
  const store = await SwitchboardStore.create();
  seedDatabase(store);
  const { app } = buildApp({ store });

  const health = await app.inject({ method: "GET", url: "/api/health" });
  assert.is(health.statusCode, 200);
  assert.is(health.json().status, "ok");

  const created = await app.inject({
    method: "POST",
    url: "/api/v1/flags",
    headers: { "x-actor": "elena.kovacs@northstarcommerce.com" },
    payload: {
      key: "billing-tax-preview",
      name: "Billing Tax Preview",
      description: "Display regional tax estimate in cart.",
      valueType: "boolean",
      variants: [
        { key: "off", value: false, weightBps: 0 },
        { key: "on", value: true, weightBps: 10000 }
      ],
      defaultVariant: "on",
      offVariant: "off",
      rolloutBps: 1500
    }
  });
  assert.is(created.statusCode, 201);

  const duplicate = await app.inject({
    method: "POST",
    url: "/api/v1/flags",
    payload: {
      key: "billing-tax-preview",
      name: "Duplicate",
      valueType: "boolean",
      variants: [{ key: "on", value: true, weightBps: 10000 }],
      defaultVariant: "on",
      offVariant: "on"
    }
  });
  assert.is(duplicate.statusCode, 409);

  await app.close();
  store.close();
});

test("PUT flag environment enforces optimistic lock 409 and records audit diff", async () => {
  const store = await SwitchboardStore.create();
  seedDatabase(store);
  const { app } = buildApp({ store });

  const flagRes = await app.inject({ method: "GET", url: "/api/v1/flags/checkout-one-click" });
  const { flag } = flagRes.json() as { flag: FeatureFlag };
  const prod = flag.environments.production;

  const conflict = await app.inject({
    method: "PUT",
    url: "/api/v1/flags/checkout-one-click/environments/production",
    payload: {
      enabled: prod.enabled,
      killSwitch: true,
      rolloutBps: prod.rolloutBps,
      defaultVariant: prod.defaultVariant,
      offVariant: prod.offVariant,
      rules: prod.rules,
      prerequisites: prod.prerequisites,
      expectedVersion: prod.version + 99
    }
  });
  assert.is(conflict.statusCode, 409);

  const ok = await app.inject({
    method: "PUT",
    url: "/api/v1/flags/checkout-one-click/environments/production",
    headers: { "x-actor": "marcus.chen@northstarcommerce.com" },
    payload: {
      enabled: prod.enabled,
      killSwitch: false,
      rolloutBps: 5000,
      defaultVariant: prod.defaultVariant,
      offVariant: prod.offVariant,
      rules: prod.rules,
      prerequisites: prod.prerequisites,
      expectedVersion: prod.version
    }
  });
  assert.is(ok.statusCode, 200);
  assert.is(ok.json().flag.environments.production.version, prod.version + 1);

  const auditRes = await app.inject({
    method: "GET",
    url: "/api/v1/audit?resourceKey=checkout-one-click"
  });
  assert.is(auditRes.statusCode, 200);
  assert.ok(auditRes.json().events.length >= 2);

  await app.close();
  store.close();
});

test("evaluate and ruleset endpoints support batch evaluation, ETag 304, and SDK key scoping", async () => {
  const store = await SwitchboardStore.create();
  seedDatabase(store);
  const { plaintextKey } = store.createApiKey("Prod Edge", "production", "ops");
  const { app } = buildApp({ store });

  const evalSingle = await app.inject({
    method: "POST",
    url: "/api/v1/evaluate",
    payload: {
      environment: "production",
      flagKey: "checkout-one-click",
      context: {
        subjectKey: "usr_4410",
        attributes: { email: "dana@northstarcommerce.com" }
      }
    }
  });
  assert.is(evalSingle.statusCode, 200);
  assert.is(evalSingle.json().result.reason, "RULE_MATCH");
  assert.is(evalSingle.json().result.value, true);

  const evalBatch = await app.inject({
    method: "POST",
    url: "/api/v1/evaluate",
    payload: {
      environment: "production",
      flagKeys: ["edge-query-cache", "pricing-tier-layout"],
      context: { subjectKey: "usr_4410" }
    }
  });
  assert.is(evalBatch.statusCode, 200);
  assert.ok(evalBatch.json().results["edge-query-cache"]);
  assert.ok(evalBatch.json().results["pricing-tier-layout"]);

  const ruleset1 = await app.inject({
    method: "GET",
    url: "/api/v1/ruleset?environment=production",
    headers: { "x-sdk-key": plaintextKey }
  });
  assert.is(ruleset1.statusCode, 200);
  const etag = ruleset1.headers.etag as string;
  assert.ok(etag.length > 4);

  const ruleset304 = await app.inject({
    method: "GET",
    url: "/api/v1/ruleset?environment=production",
    headers: { "x-sdk-key": plaintextKey, "if-none-match": etag }
  });
  assert.is(ruleset304.statusCode, 304);

  const wrongEnv = await app.inject({
    method: "GET",
    url: "/api/v1/ruleset?environment=staging",
    headers: { "x-sdk-key": plaintextKey }
  });
  assert.is(wrongEnv.statusCode, 401);

  const unauthorized = await app.inject({
    method: "GET",
    url: "/api/v1/ruleset?environment=production",
    headers: { "x-sdk-key": "sb_live_wrong_key" }
  });
  assert.is(unauthorized.statusCode, 401);

  await app.close();
  store.close();
});

test("SSE delta stream delivers live updates and replays missed events via Last-Event-ID", async () => {
  const store = await SwitchboardStore.create();
  seedDatabase(store);
  const { app } = buildApp({ store });

  const address = await app.listen(0, "127.0.0.1");
  const client = new SwitchboardClient({ baseUrl: address, environment: "production" });
  const initialSync = await client.sync();
  assert.is(initialSync.updated, true);
  const cachedSync = await client.sync();
  assert.is(cachedSync.updated, false);

  const receivedChunks: string[] = [];
  const sseReq = http.get(`${address}/api/v1/stream?environment=production`, {
    agent: false
  });
  await new Promise<void>((resolve) => {
    sseReq.on("response", (res) => {
      res.on("data", (chunk: Buffer) => {
        receivedChunks.push(chunk.toString("utf8"));
        if (receivedChunks.join("").includes("flag.updated")) {
          resolve();
        }
      });

      const current = store.getFlag("search-semantic-ranker")!.environments.production;
      void app.inject({
        method: "PUT",
        url: "/api/v1/flags/search-semantic-ranker/environments/production",
        payload: {
          enabled: current.enabled,
          killSwitch: current.killSwitch,
          rolloutBps: 7500,
          defaultVariant: current.defaultVariant,
          offVariant: current.offVariant,
          rules: current.rules,
          prerequisites: current.prerequisites,
          expectedVersion: current.version
        }
      });
    });
  });

  const combined = receivedChunks.join("");
  const dataLine = combined.split("\n").find((line) => line.startsWith("data: "));
  assert.ok(dataLine);
  const event = JSON.parse(dataLine!.slice(6)) as RulesetDeltaEvent;
  assert.is(event.flagKey, "search-semantic-ranker");
  client.applyDelta(event);
  assert.is(client.getSnapshot()!.flags["search-semantic-ranker"].config.rolloutBps, 7500);
  sseReq.destroy();

  const replayChunks: string[] = [];
  const replayReq = http.get(`${address}/api/v1/stream?environment=production`, {
    agent: false,
    headers: { "Last-Event-ID": "0" }
  });
  await new Promise<void>((resolve) => {
    replayReq.on("response", (res) => {
      res.on("data", (chunk: Buffer) => {
        replayChunks.push(chunk.toString("utf8"));
        if (replayChunks.join("").includes("search-semantic-ranker")) {
          resolve();
        }
      });
    });
  });
  assert.ok(replayChunks.join("").includes("search-semantic-ranker"));
  replayReq.destroy();

  const afterMutationSync = await client.sync();
  assert.is(afterMutationSync.updated, true);
  const postSyncCached = await client.sync();
  assert.is(postSyncCached.updated, false);

  await app.close();
  store.close();
});


test("missing flag lookup and out-of-range rolloutBps return 404 and 400", async () => {
  const store = await SwitchboardStore.create();
  seedDatabase(store);
  const { app } = buildApp({ store });

  const missing = await app.inject({ method: "GET", url: "/api/v1/flags/nonexistent-flag" });
  assert.is(missing.statusCode, 404);

  const flagRes = await app.inject({ method: "GET", url: "/api/v1/flags/checkout-one-click" });
  const { flag } = flagRes.json() as { flag: FeatureFlag };
  const prod = flag.environments.production;

  const badRange = await app.inject({
    method: "PUT",
    url: "/api/v1/flags/checkout-one-click/environments/production",
    payload: {
      enabled: prod.enabled,
      killSwitch: false,
      rolloutBps: 15000,
      defaultVariant: prod.defaultVariant,
      offVariant: prod.offVariant,
      rules: prod.rules,
      prerequisites: prod.prerequisites,
      expectedVersion: prod.version
    }
  });
  assert.is(badRange.statusCode, 400);

  await app.close();
  store.close();
});


test("experiments and api key endpoints create and list records", async () => {
  const store = await SwitchboardStore.create();
  seedDatabase(store);
  const { app } = buildApp({ store });

  const expList = await app.inject({
    method: "GET",
    url: "/api/v1/experiments?environment=production"
  });
  assert.is(expList.statusCode, 200);
  assert.ok(expList.json().experiments.length >= 1);

  const keyCreated = await app.inject({
    method: "POST",
    url: "/api/v1/keys",
    payload: { label: "CI Evaluation Runner", environment: "staging" }
  });
  assert.is(keyCreated.statusCode, 201);
  assert.ok(keyCreated.json().plaintextKey.startsWith("sb_stg_"));

  const keyList = await app.inject({ method: "GET", url: "/api/v1/keys" });
  assert.is(keyList.statusCode, 200);
  assert.ok(keyList.json().keys.length >= 3);

  await app.close();
  store.close();
});

test.run();
