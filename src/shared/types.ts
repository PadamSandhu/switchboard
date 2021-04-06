export type EnvironmentName = "development" | "staging" | "production";

export const ENVIRONMENTS: EnvironmentName[] = [
  "development",
  "staging",
  "production"
];

export type RuleOperator =
  | "eq"
  | "neq"
  | "in"
  | "not_in"
  | "ends_with"
  | "contains"
  | "gt"
  | "lt";

export type FlagValue = string | number | boolean;

export interface FlagVariant {
  key: string;
  value: FlagValue;
  weightBps: number;
}

export interface TargetingRule {
  id: string;
  priority: number;
  attribute: string;
  operator: RuleOperator;
  value: string | number | boolean | string[];
  serveVariant: string;
  rolloutBps?: number;
}

export interface FlagEnvironmentConfig {
  environment: EnvironmentName;
  enabled: boolean;
  killSwitch: boolean;
  salt: string;
  rolloutBps: number;
  defaultVariant: string;
  offVariant: string;
  rules: TargetingRule[];
  version: number;
  updatedAt: string;
}

export interface EvaluationContext {
  subjectKey: string;
  attributes?: Record<string, string | number | boolean | null | undefined>;
}

export interface EvaluationResult {
  flagKey: string;
  value: FlagValue | null;
  variant: string;
  reason: string;
  ruleId: string | null;
  bucket: number;
}
