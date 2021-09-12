import {
  AuditEvent,
  EnvironmentName,
  EvaluationContext,
  EvaluationResult,
  Experiment,
  FeatureFlag,
  FlagEnvironmentConfig
} from "../shared/types";

export function formatBps(bps: number): string {
  return `${(bps / 100).toFixed(bps % 100 === 0 ? 0 : 2)}%`;
}

export async function fetchFlags(): Promise<FeatureFlag[]> {
  const res = await fetch("/api/v1/flags");
  if (!res.ok) {
    throw new Error(`Failed to fetch flags: ${res.status}`);
  }
  const data = (await res.json()) as { flags: FeatureFlag[] };
  return data.flags;
}

export async function fetchFlag(key: string): Promise<FeatureFlag> {
  const res = await fetch(`/api/v1/flags/${encodeURIComponent(key)}`);
  if (!res.ok) {
    throw new Error(`Failed to fetch flag '${key}': ${res.status}`);
  }
  const data = (await res.json()) as { flag: FeatureFlag };
  return data.flag;
}

export async function createFlag(payload: {
  key: string;
  name: string;
  description: string;
  valueType: "boolean" | "string" | "number";
  variants: { key: string; value: string | number | boolean; weightBps: number }[];
  defaultVariant: string;
  offVariant: string;
  rolloutBps: number;
}): Promise<{ flag: FeatureFlag; revision: number }> {
  const res = await fetch("/api/v1/flags", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || `Failed to create flag: ${res.status}`);
  }
  return data as { flag: FeatureFlag; revision: number };
}

export async function updateFlagEnvironment(
  key: string,
  environment: EnvironmentName,
  config: FlagEnvironmentConfig
): Promise<{ flag: FeatureFlag; revision: number }> {
  const res = await fetch(
    `/api/v1/flags/${encodeURIComponent(key)}/environments/${environment}`,
    {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        enabled: config.enabled,
        killSwitch: config.killSwitch,
        salt: config.salt,
        rolloutBps: config.rolloutBps,
        defaultVariant: config.defaultVariant,
        offVariant: config.offVariant,
        rules: config.rules,
        prerequisites: config.prerequisites,
        expectedVersion: config.version
      })
    }
  );
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || `Update failed: ${res.status}`);
  }
  return data as { flag: FeatureFlag; revision: number };
}

export async function evaluateFlagRemote(
  environment: EnvironmentName,
  flagKey: string,
  context: EvaluationContext
): Promise<EvaluationResult> {
  const res = await fetch("/api/v1/evaluate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ environment, flagKey, context })
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || `Evaluate failed: ${res.status}`);
  }
  return data.result as EvaluationResult;
}

export async function fetchExperiments(
  environment?: EnvironmentName
): Promise<Experiment[]> {
  const qs = environment ? `?environment=${environment}` : "";
  const res = await fetch(`/api/v1/experiments${qs}`);
  if (!res.ok) {
    throw new Error(`Failed to fetch experiments: ${res.status}`);
  }
  const data = (await res.json()) as { experiments: Experiment[] };
  return data.experiments;
}

export async function createExperiment(payload: {
  key: string;
  name: string;
  hypothesis: string;
  flagKey: string;
  environment: EnvironmentName;
  status: "draft" | "running" | "paused" | "completed";
  trafficBps: number;
  allocations: { variantKey: string; weightBps: number }[];
}): Promise<{ experiment: Experiment; revision: number }> {
  const res = await fetch("/api/v1/experiments", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || `Failed to create experiment: ${res.status}`);
  }
  return data as { experiment: Experiment; revision: number };
}

export async function fetchAuditEvents(resourceKey?: string): Promise<AuditEvent[]> {
  const qs = resourceKey ? `?resourceKey=${encodeURIComponent(resourceKey)}` : "";
  const res = await fetch(`/api/v1/audit${qs}`);
  if (!res.ok) {
    throw new Error(`Failed to fetch audit log: ${res.status}`);
  }
  const data = (await res.json()) as { events: AuditEvent[] };
  return data.events;
}
