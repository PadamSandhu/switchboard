import { test } from "uvu";
import * as assert from "uvu/assert";
import { EvaluableFlag, evaluateFlag, matchRuleOperator } from "../src/sdk/evaluator";
import { compareSemver, parseSemver } from "../src/sdk/semver";

function makeFlag(overrides?: Partial<EvaluableFlag["config"]>): Record<string, EvaluableFlag> {
  return {
    "feature-alpha": {
      key: "feature-alpha",
      variants: [
        { key: "off", value: false, weightBps: 0 },
        { key: "on", value: true, weightBps: 10000 }
      ],
      config: {
        environment: "production",
        enabled: true,
        killSwitch: false,
        salt: "alpha-salt",
        rolloutBps: 10000,
        defaultVariant: "on",
        offVariant: "off",
        rules: [],
        prerequisites: [],
        version: 1,
        updatedAt: "2021-10-01T00:00:00.000Z",
        ...overrides
      }
    }
  };
}

test("unknown flag returns FLAG_NOT_FOUND", () => {
  const res = evaluateFlag({}, "missing-flag", { subjectKey: "usr_1" });
  assert.is(res.reason, "FLAG_NOT_FOUND");
  assert.is(res.value, null);
});

test("killSwitch and disabled flags short-circuit evaluation", () => {
  const killed = evaluateFlag(makeFlag({ killSwitch: true }), "feature-alpha", {
    subjectKey: "usr_1"
  });
  assert.is(killed.reason, "KILL_SWITCH");
  assert.is(killed.variant, "off");
  assert.is(killed.value, false);

  const disabled = evaluateFlag(makeFlag({ enabled: false }), "feature-alpha", {
    subjectKey: "usr_1"
  });
  assert.is(disabled.reason, "FLAG_DISABLED");
  assert.is(disabled.value, false);
});

test("prerequisite checks fail cleanly and guard against cycles", () => {
  const flags: Record<string, EvaluableFlag> = {
    ...makeFlag({
      prerequisites: [{ flagKey: "base-gate", requiredVariant: "on" }]
    }),
    "base-gate": {
      key: "base-gate",
      variants: [
        { key: "off", value: false, weightBps: 0 },
        { key: "on", value: true, weightBps: 10000 }
      ],
      config: {
        environment: "production",
        enabled: true,
        killSwitch: true,
        salt: "base-salt",
        rolloutBps: 10000,
        defaultVariant: "on",
        offVariant: "off",
        rules: [],
        prerequisites: [],
        version: 1,
        updatedAt: "2021-10-01T00:00:00.000Z"
      }
    }
  };

  const blocked = evaluateFlag(flags, "feature-alpha", { subjectKey: "usr_2" });
  assert.is(blocked.reason, "PREREQUISITE_FAILED");
  assert.is(blocked.value, false);

  flags["base-gate"].config.killSwitch = false;
  flags["base-gate"].config.prerequisites = [{ flagKey: "feature-alpha", requiredVariant: "on" }];
  const cyclic = evaluateFlag(flags, "feature-alpha", { subjectKey: "usr_2" });
  assert.is(cyclic.reason, "PREREQUISITE_CYCLE");
});

test("all 10 rule operators evaluate accurately", () => {
  assert.is(matchRuleOperator("US", "eq", "US"), true);
  assert.is(matchRuleOperator("CA", "neq", "US"), true);
  assert.is(matchRuleOperator("DE", "in", ["DE", "FR", "NL"]), true);
  assert.is(matchRuleOperator("BR", "not_in", "DE, FR"), true);
  assert.is(matchRuleOperator("ana@northstarcommerce.com", "ends_with", "@northstarcommerce.com"), true);
  assert.is(matchRuleOperator("enterprise-annual", "contains", "annual"), true);
  assert.is(matchRuleOperator(42, "gt", 10), true);
  assert.is(matchRuleOperator(5, "lt", 10), true);
  assert.is(matchRuleOperator("2.5.0", "semver_gte", "2.4.9"), true);
  assert.is(matchRuleOperator("2.4.0-rc.1", "semver_lt", "2.4.0"), true);
  assert.is(matchRuleOperator(undefined, "eq", "US"), false);
});


test.run();
