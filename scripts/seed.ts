import path from "path";
import { SwitchboardStore } from "../src/server/store";

export function seedDatabase(store: SwitchboardStore): void {
  if (store.listFlags().length > 0) {
    return;
  }

  const actor = "priya.nair@northstarcommerce.com";

  store.createFlag(
    {
      key: "edge-query-cache",
      name: "Edge Query Cache",
      description: "Serve cached catalog lookups from regional edge nodes.",
      valueType: "boolean",
      variants: [
        { key: "off", value: false, weightBps: 0 },
        { key: "on", value: true, weightBps: 10000 }
      ],
      defaultVariant: "on",
      offVariant: "off",
      rolloutBps: 10000
    },
    actor
  );

  store.createFlag(
    {
      key: "checkout-one-click",
      name: "One-Click Express Checkout",
      description: "Skip intermediate shipping review for returning verified buyers.",
      valueType: "boolean",
      variants: [
        { key: "off", value: false, weightBps: 0 },
        { key: "on", value: true, weightBps: 10000 }
      ],
      defaultVariant: "on",
      offVariant: "off",
      rolloutBps: 2500
    },
    actor
  );

  const checkoutFlag = store.getFlag("checkout-one-click")!;
  store.updateFlagEnvironment(
    "checkout-one-click",
    "production",
    {
      enabled: true,
      killSwitch: false,
      rolloutBps: 2500,
      defaultVariant: "on",
      offVariant: "off",
      prerequisites: [{ flagKey: "edge-query-cache", requiredVariant: "on" }],
      rules: [
        {
          id: "rule_staff_preview",
          priority: 1,
          attribute: "email",
          operator: "ends_with",
          value: "@northstarcommerce.com",
          serveVariant: "on"
        },
        {
          id: "rule_mobile_min_ver",
          priority: 2,
          attribute: "appVersion",
          operator: "semver_gte",
          value: "2.4.0",
          serveVariant: "on",
          rolloutBps: 5000
        }
      ],
      expectedVersion: checkoutFlag.environments.production.version
    },
    "marcus.chen@northstarcommerce.com"
  );

  store.createFlag(
    {
      key: "pricing-tier-layout",
      name: "Pricing Tier Comparison Grid",
      description: "Multivariate test comparing annual toggle vs. usage estimator card.",
      valueType: "string",
      variants: [
        { key: "control", value: "classic-columns", weightBps: 5000 },
        { key: "treatment_a", value: "annual-spotlight", weightBps: 2500 },
        { key: "treatment_b", value: "usage-calculator", weightBps: 2500 }
      ],
      defaultVariant: "control",
      offVariant: "control",
      rolloutBps: 10000
    },
    actor
  );

  store.createExperiment(
    {
      key: "exp-pricing-q4",
      name: "Q4 Pricing Grid Conversion Split",
      hypothesis: "Surfacing an interactive usage calculator increases annual plan upgrades by 6%.",
      flagKey: "pricing-tier-layout",
      environment: "production",
      status: "running",
      trafficBps: 10000,
      allocations: [
        { variantKey: "control", weightBps: 5000 },
        { variantKey: "treatment_a", weightBps: 2500 },
        { variantKey: "treatment_b", weightBps: 2500 }
      ]
    },
    "elena.kovacs@northstarcommerce.com"
  );

  store.createFlag(
    {
      key: "search-semantic-ranker",
      name: "Vector Semantic Search Ranker",
      description: "Blend dense vector similarity scores into catalog search results.",
      valueType: "string",
      variants: [
        { key: "lexical", value: "bm25-v1", weightBps: 0 },
        { key: "hybrid", value: "hybrid-v2", weightBps: 10000 }
      ],
      defaultVariant: "hybrid",
      offVariant: "lexical",
      rolloutBps: 4000
    },
    actor
  );

  store.createApiKey("Production Web Edge", "production", actor);
  store.createApiKey("Staging Integration Runner", "staging", actor);
}

async function runCli() {
  const dbPath =
    process.env.SWITCHBOARD_DB_PATH ||
    path.join(process.cwd(), "switchboard.sqlite");
  const store = await SwitchboardStore.create(dbPath);
  seedDatabase(store);
  const flags = store.listFlags();
  console.log(`Seeded ${flags.length} flags into ${dbPath}`);
  store.close();
}

if (require.main === module) {
  runCli().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
