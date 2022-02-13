import {
  ContextAttributeValue,
  EvaluationContext,
  EvaluationResult,
  FlagEnvironmentConfig,
  FlagVariant,
  RulesetSnapshot,
  TargetingRule
} from "../shared/types";
import { computeBucket, selectWeightedVariant } from "./murmur3";
import { compareSemver } from "./semver";

export interface EvaluableFlag {
  key: string;
  variants: FlagVariant[];
  config: FlagEnvironmentConfig;
}

function resolveVariantValue(variants: FlagVariant[], variantKey: string): FlagVariant | null {
  for (const variant of variants) {
    if (variant.key === variantKey) {
      return variant;
    }
  }
  return variants.length > 0 ? variants[0] : null;
}

function coerceList(value: TargetingRule["value"]): string[] {
  if (Array.isArray(value)) {
    return value.map((item) => String(item));
  }
  if (typeof value === "string") {
    return value
      .split(",")
      .map((part) => part.trim())
      .filter((part) => part.length > 0);
  }
  return [String(value)];
}

export function matchRuleOperator(
  actual: ContextAttributeValue,
  operator: TargetingRule["operator"],
  expected: TargetingRule["value"]
): boolean {
  if (actual === null || actual === undefined) {
    return false;
  }

  switch (operator) {
    case "eq":
      return String(actual) === String(expected);
    case "neq":
      return String(actual) !== String(expected);
    case "in": {
      const list = coerceList(expected);
      return list.includes(String(actual));
    }
    case "not_in": {
      const list = coerceList(expected);
      return !list.includes(String(actual));
    }
    case "ends_with":
      return String(actual).endsWith(String(expected));
    case "contains":
      return String(actual).includes(String(expected));
    case "gt": {
      const left = Number(actual);
      const right = Number(expected);
      return Number.isFinite(left) && Number.isFinite(right) && left > right;
    }
    case "lt": {
      const left = Number(actual);
      const right = Number(expected);
      return Number.isFinite(left) && Number.isFinite(right) && left < right;
    }
    case "semver_gte": {
      const cmp = compareSemver(String(actual), String(expected));
      return cmp !== null && cmp >= 0;
    }
    case "semver_lt": {
      const cmp = compareSemver(String(actual), String(expected));
      return cmp !== null && cmp < 0;
    }
    default:
      return false;
  }
}

function getAttribute(context: EvaluationContext, attribute: string): ContextAttributeValue {
  if (attribute === "subjectKey") {
    return context.subjectKey;
  }
  return context.attributes ? context.attributes[attribute] : undefined;
}

function evaluateInternal(
  flagsByKey: Record<string, EvaluableFlag>,
  flagKey: string,
  context: EvaluationContext,
  visited: Set<string>
): EvaluationResult {
  if (visited.has(flagKey)) {
    return {
      flagKey,
      value: null,
      variant: "off",
      reason: "PREREQUISITE_CYCLE",
      ruleId: null,
      bucket: 0
    };
  }

  const flag = flagsByKey[flagKey];
  if (!flag) {
    return {
      flagKey,
      value: null,
      variant: "off",
      reason: "FLAG_NOT_FOUND",
      ruleId: null,
      bucket: 0
    };
  }

  const { config, variants } = flag;
  const bucket = computeBucket(flag.key, config.salt, context.subjectKey);
  const offResolved = resolveVariantValue(variants, config.offVariant);
  const offValue = offResolved ? offResolved.value : null;

  if (config.killSwitch) {
    return {
      flagKey,
      value: offValue,
      variant: offResolved ? offResolved.key : config.offVariant,
      reason: "KILL_SWITCH",
      ruleId: null,
      bucket
    };
  }

  if (!config.enabled) {
    return {
      flagKey,
      value: offValue,
      variant: offResolved ? offResolved.key : config.offVariant,
      reason: "FLAG_DISABLED",
      ruleId: null,
      bucket
    };
  }

  visited.add(flagKey);
  for (const prereq of config.prerequisites) {
    const depResult = evaluateInternal(flagsByKey, prereq.flagKey, context, new Set(visited));
    if (depResult.reason === "PREREQUISITE_CYCLE") {
      return {
        flagKey,
        value: offValue,
        variant: offResolved ? offResolved.key : config.offVariant,
        reason: "PREREQUISITE_CYCLE",
        ruleId: null,
        bucket
      };
    }
    if (depResult.variant !== prereq.requiredVariant) {
      return {
        flagKey,
        value: offValue,
        variant: offResolved ? offResolved.key : config.offVariant,
        reason: "PREREQUISITE_FAILED",
        ruleId: null,
        bucket
      };
    }
  }

  const orderedRules = [...config.rules].sort((a, b) => a.priority - b.priority);
  for (const rule of orderedRules) {
    const attrVal = getAttribute(context, rule.attribute);
    if (!matchRuleOperator(attrVal, rule.operator, rule.value)) {
      continue;
    }
    const ruleRollout = rule.rolloutBps === undefined ? 10000 : rule.rolloutBps;
    if (bucket < ruleRollout) {
      const target = resolveVariantValue(variants, rule.serveVariant);
      return {
        flagKey,
        value: target ? target.value : null,
        variant: target ? target.key : rule.serveVariant,
        reason: "RULE_MATCH",
        ruleId: rule.id,
        bucket
      };
    }
  }

  if (config.rolloutBps <= 0) {
    return {
      flagKey,
      value: offValue,
      variant: offResolved ? offResolved.key : config.offVariant,
      reason: "ROLLOUT_EXCLUDED",
      ruleId: null,
      bucket
    };
  }

  if (bucket >= config.rolloutBps) {
    return {
      flagKey,
      value: offValue,
      variant: offResolved ? offResolved.key : config.offVariant,
      reason: "ROLLOUT_EXCLUDED",
      ruleId: null,
      bucket
    };
  }

  const weighted = variants.filter((variant) => variant.weightBps > 0);
  if (weighted.length > 1) {
    // Separate arm salt keeps variant assignment invariant across rollout expansions
    const armBucket = computeBucket(flag.key, `${config.salt}:variant`, context.subjectKey);
    const chosenKey = selectWeightedVariant(armBucket, weighted) || config.defaultVariant;
    const chosen = resolveVariantValue(variants, chosenKey);
    return {
      flagKey,
      value: chosen ? chosen.value : null,
      variant: chosen ? chosen.key : chosenKey,
      reason: "EXPERIMENT_ALLOCATION",
      ruleId: null,
      bucket
    };
  }

  const fallback = resolveVariantValue(variants, config.defaultVariant);
  return {
    flagKey,
    value: fallback ? fallback.value : null,
    variant: fallback ? fallback.key : config.defaultVariant,
    reason: config.rolloutBps < 10000 ? "ROLLOUT_INCLUDED" : "DEFAULT_FALLBACK",
    ruleId: null,
    bucket
  };
}

export function evaluateFlag(
  flagsByKey: Record<string, EvaluableFlag>,
  flagKey: string,
  context: EvaluationContext
): EvaluationResult {
  return evaluateInternal(flagsByKey, flagKey, context, new Set<string>());
}

export function evaluateSnapshot(
  snapshot: RulesetSnapshot,
  flagKey: string,
  context: EvaluationContext
): EvaluationResult {
  return evaluateFlag(snapshot.flags, flagKey, context);
}
