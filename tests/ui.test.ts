import React from "react";
import ReactDOMServer from "react-dom/server";
import { test } from "uvu";
import * as assert from "uvu/assert";
import { seedDatabase } from "../scripts/seed";
import { AuditFeed } from "../src/components/AuditFeed";
import { EvaluationPlayground } from "../src/components/EvaluationPlayground";
import { Layout } from "../src/components/Layout";
import { RolloutBar } from "../src/components/RolloutBar";
import { RuleEditor } from "../src/components/RuleEditor";
import AuditPage from "../src/pages/audit";
import ExperimentsPage from "../src/pages/experiments";
import FlagDetailPage from "../src/pages/flags/[key]";
import FlagsIndexPage from "../src/pages/index";
import { SwitchboardStore } from "../src/server/store";

test("Layout and RolloutBar render environment controls and variant proportions", async () => {
  const store = await SwitchboardStore.create();
  seedDatabase(store);
  const flags = store.listFlags();

  const layoutHtml = ReactDOMServer.renderToString(
    React.createElement(
      Layout,
      {
        activeNav: "flags",
        environment: "production",
        onEnvironmentChange: () => {}
      },
      React.createElement("div", null, "Workspace Ready")
    )
  );
  assert.ok(layoutHtml.includes("Switchboard"));
  assert.ok(layoutHtml.includes("SSE Live"));
  assert.ok(layoutHtml.includes("Workspace Ready"));

  const barHtml = ReactDOMServer.renderToString(
    React.createElement(RolloutBar, {
      rolloutBps: 5000,
      variants: flags.find((f) => f.key === "pricing-tier-layout")!.variants
    })
  );
  assert.ok(barHtml.includes("50%"));
  assert.ok(barHtml.includes("treatment_a"));

  const killHtml = ReactDOMServer.renderToString(
    React.createElement(RolloutBar, {
      rolloutBps: 5000,
      variants: [],
      killSwitch: true
    })
  );
  assert.ok(killHtml.includes("Kill-switch active"));
  store.close();
});

test("RuleEditor, EvaluationPlayground, and AuditFeed render domain controls", async () => {
  const store = await SwitchboardStore.create();
  seedDatabase(store);
  const flags = store.listFlags();
  const events = store.listAuditEvents({ limit: 10 });
  const targetFlag = flags.find((f) => f.key === "checkout-one-click")!;

  const editorHtml = ReactDOMServer.renderToString(
    React.createElement(RuleEditor, {
      flagKey: targetFlag.key,
      config: targetFlag.environments.production,
      variants: targetFlag.variants,
      availableFlags: flags.map((f) => f.key),
      onSave: () => {}
    })
  );
  assert.ok(editorHtml.includes("@northstarcommerce.com"));
  assert.ok(editorHtml.includes("Save Configuration"));

  const playgroundHtml = ReactDOMServer.renderToString(
    React.createElement(EvaluationPlayground, {
      flagKey: targetFlag.key,
      environment: "production",
      flags
    })
  );
  assert.ok(playgroundHtml.includes("Dry-Run Evaluation Playground"));
  assert.ok(playgroundHtml.includes("murmur3 bucket"));

  const auditFeedHtml = ReactDOMServer.renderToString(
    React.createElement(AuditFeed, { events })
  );
  assert.ok(auditFeedHtml.includes("priya.nair@northstarcommerce.com"));
  store.close();
});


test.run();
