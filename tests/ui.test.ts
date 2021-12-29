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

test("All four Next.js pages render complete HTML snapshots via SSR", async () => {
  const store = await SwitchboardStore.create();
  seedDatabase(store);
  const flags = store.listFlags();
  const experiments = store.listExperiments("production");
  const events = store.listAuditEvents({ limit: 10 });

  const indexHtml = ReactDOMServer.renderToString(
    React.createElement(FlagsIndexPage, {
      initialFlags: flags,
      initialEnvironment: "production"
    })
  );
  assert.ok(indexHtml.includes("checkout-one-click"));
  assert.ok(indexHtml.includes("pricing-tier-layout"));

  const detailHtml = ReactDOMServer.renderToString(
    React.createElement(FlagDetailPage, {
      initialFlagKey: "checkout-one-click",
      initialFlags: flags,
      initialEnvironment: "production"
    })
  );
  assert.ok(detailHtml.includes("Traffic Distribution (production)"));

  const experimentsHtml = ReactDOMServer.renderToString(
    React.createElement(ExperimentsPage, {
      initialExperiments: experiments,
      initialEnvironment: "production"
    })
  );
  assert.ok(experimentsHtml.includes("Q4 Pricing Grid Conversion Split"));

  const auditPageHtml = ReactDOMServer.renderToString(
    React.createElement(AuditPage, {
      initialEvents: events,
      initialEnvironment: "production"
    })
  );
  assert.ok(auditPageHtml.includes("Immutable Audit Trail"));
  store.close();
});


test("RolloutBar renders disabled environment indicator when disabled", () => {
  const disabledHtml = ReactDOMServer.renderToString(
    React.createElement(RolloutBar, {
      rolloutBps: 5000,
      variants: [],
      enabled: false
    })
  );
  assert.ok(disabledHtml.includes("Environment disabled"));
});

test.run();
