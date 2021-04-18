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
  | "lt"
  | "semver_gte"
  | "semver_lt";

export const RULE_OPERATORS: RuleOperator[] = [
  "eq",
  "neq",
  "in",
  "not_in",
  "ends_with",
  "contains",
  "gt",
  "lt",
  "semver_gte",
  "semver_lt"
];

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

export interface FlagPrerequisite {
  flagKey: string;
  requiredVariant: string;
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
  prerequisites: FlagPrerequisite[];
  version: number;
  updatedAt: string;
}

export interface FeatureFlag {
  key: string;
  name: string;
  description: string;
  valueType: "boolean" | "string" | "number";
  variants: FlagVariant[];
  environments: Record<EnvironmentName, FlagEnvironmentConfig>;
  createdAt: string;
  updatedAt: string;
}

export interface ExperimentAllocation {
  variantKey: string;
  weightBps: number;
}

export interface Experiment {
  id: string;
  key: string;
  name: string;
  hypothesis: string;
  flagKey: string;
  environment: EnvironmentName;
  status: "draft" | "running" | "paused" | "completed";
  trafficBps: number;
  allocations: ExperimentAllocation[];
  createdAt: string;
  updatedAt: string;
}

export type ContextAttributeValue = string | number | boolean | null | undefined;

export interface EvaluationContext {
  subjectKey: string;
  attributes?: Record<string, ContextAttributeValue>;
}

export type EvaluationReason =
  | "FLAG_NOT_FOUND"
  | "KILL_SWITCH"
  | "FLAG_DISABLED"
  | "PREREQUISITE_FAILED"
  | "PREREQUISITE_CYCLE"
  | "RULE_MATCH"
  | "ROLLOUT_INCLUDED"
  | "ROLLOUT_EXCLUDED"
  | "EXPERIMENT_ALLOCATION"
  | "DEFAULT_FALLBACK";

export interface EvaluationResult {
  flagKey: string;
  value: FlagValue | null;
  variant: string;
  reason: EvaluationReason;
  ruleId: string | null;
  bucket: number;
}

export interface RulesetSnapshot {
  project: string;
  environment: EnvironmentName;
  revision: number;
  etag: string;
  generatedAt: string;
  flags: Record<string, {
    key: string;
    valueType: "boolean" | "string" | "number";
    variants: FlagVariant[];
    config: FlagEnvironmentConfig;
  }>;
}

export interface RulesetDeltaEvent {
  id: number;
  type: "flag.updated" | "flag.created" | "experiment.updated" | "ruleset.sync";
  environment: EnvironmentName;
  flagKey?: string;
  revision: number;
  timestamp: string;
  payload: unknown;
}

export interface DiffEntry {
  path: string;
  before: unknown;
  after: unknown;
}

export interface AuditEvent {
  id: string;
  actor: string;
  action: string;
  resourceType: "flag" | "flag_environment" | "experiment" | "api_key";
  resourceKey: string;
  environment: EnvironmentName | null;
  diffs: DiffEntry[];
  createdAt: string;
}

export interface ApiKeySummary {
  id: string;
  label: string;
  environment: EnvironmentName;
  prefix: string;
  createdAt: string;
}
