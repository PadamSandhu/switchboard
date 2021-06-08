import fs from "fs";
import os from "os";
import path from "path";
import { test } from "uvu";
import * as assert from "uvu/assert";
import { computeJsonDiff } from "../src/server/diff";
import { ConflictError, SwitchboardStore, VersionConflictError } from "../src/server/store";

test("computeJsonDiff produces structured field paths", () => {
  const diffs = computeJsonDiff(
    { rolloutBps: 2000, rules: [{ id: "r1" }], nested: { enabled: true } },
    { rolloutBps: 4000, rules: [{ id: "r1" }], nested: { enabled: false } }
  );
  assert.is(diffs.length, 2);
  assert.equal(diffs[0], { path: "nested.enabled", before: true, after: false });
  assert.equal(diffs[1], { path: "rolloutBps", before: 2000, after: 4000 });
});

test("store persists flags to SQLite and reloads cleanly from disk", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "switchboard-store-"));
  const dbPath = path.join(tmpDir, "test.sqlite");

  const store = await SwitchboardStore.create(dbPath);
  store.createFlag(
    {
      key: "instant-refunds",
      name: "Instant Refunds",
      description: "Enable automated store-credit refund path.",
      valueType: "boolean",
      variants: [
        { key: "off", value: false, weightBps: 0 },
        { key: "on", value: true, weightBps: 10000 }
      ],
      defaultVariant: "on",
      offVariant: "off",
      rolloutBps: 2000
    },
    "nina.patel@northstarcommerce.com"
  );
  store.close();

  const reloaded = await SwitchboardStore.create(dbPath);
  const reloadedFlag = reloaded.getFlag("instant-refunds");
  assert.ok(reloadedFlag !== null);
  assert.is(reloadedFlag!.environments.production.rolloutBps, 2000);
  reloaded.close();

  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test("store enforces optimistic concurrency and rejects duplicate keys", async () => {
  const store = await SwitchboardStore.create();
  store.createFlag(
    {
      key: "instant-refunds",
      name: "Instant Refunds",
      description: "Enable automated store-credit refund path.",
      valueType: "boolean",
      variants: [
        { key: "off", value: false, weightBps: 0 },
        { key: "on", value: true, weightBps: 10000 }
      ],
      defaultVariant: "on",
      offVariant: "off",
      rolloutBps: 2000
    },
    "nina.patel@northstarcommerce.com"
  );

  assert.throws(
    () =>
      store.createFlag({
        key: "instant-refunds",
        name: "Duplicate",
        description: "",
        valueType: "boolean",
        variants: [{ key: "on", value: true, weightBps: 10000 }],
        defaultVariant: "on",
        offVariant: "on"
      }),
    (err: unknown) => err instanceof ConflictError
  );

  const updated = store.updateFlagEnvironment(
    "instant-refunds",
    "production",
    {
      enabled: true,
      killSwitch: false,
      rolloutBps: 4000,
      defaultVariant: "on",
      offVariant: "off",
      rules: [],
      prerequisites: [],
      expectedVersion: 1
    },
    "nina.patel@northstarcommerce.com"
  );
  assert.is(updated.flag.environments.production.version, 2);

  assert.throws(
    () =>
      store.updateFlagEnvironment(
        "instant-refunds",
        "production",
        {
          enabled: true,
          killSwitch: true,
          rolloutBps: 0,
          defaultVariant: "on",
          offVariant: "off",
          rules: [],
          prerequisites: [],
          expectedVersion: 1
        },
        "stale-operator"
      ),
    (err: unknown) => err instanceof VersionConflictError
  );

  const audit = store.listAuditEvents({ resourceKey: "instant-refunds" });
  assert.is(audit.length, 2);
  assert.ok(audit[0].diffs.some((d) => d.path === "rolloutBps" && d.after === 4000));
  store.close();
});


test.run();
