import {
  ContextAttributeValue,
  EvaluationContext,
  EvaluationResult,
  FlagEnvironmentConfig,
  FlagVariant,
  RulesetSnapshot,
  TargetingRule
} from "../shared/types";
import { computeBucket } from "./murmur3";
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
    case "ends_with":
      return String(actual).endsWith(String(expected));
    case "contains":
      return String(actual).includes(String(expected));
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

export function evaluateFlag(
  flagsByKey: Record<string, EvaluableFlag>,
  flagKey: string,
  context: EvaluationContext
): EvaluationResult {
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
  const bucket = computeBucket(flag.key, flag.config.salt, context.subjectKey);
  const offResolved = resolveVariantValue(flag.variants, flag.config.offVariant);
  if (flag.config.killSwitch) {
    return {
      flagKey,
      value: offResolved ? offResolved.value : null,
      variant: flag.config.offVariant,
      reason: "KILL_SWITCH",
      ruleId: null,
      bucket
    };
  }
  const fallback = resolveVariantValue(flag.variants, flag.config.defaultVariant);
  return {
    flagKey,
    value: fallback ? fallback.value : null,
    variant: flag.config.defaultVariant,
    reason: "DEFAULT_FALLBACK",
    ruleId: null,
    bucket
  };
}

export function evaluateSnapshot(
  snapshot: RulesetSnapshot,
  flagKey: string,
  context: EvaluationContext
): EvaluationResult {
  return evaluateFlag(snapshot.flags, flagKey, context);
}
