import * as z from "zod";
import { EnvironmentName } from "../shared/types";

export const environmentSchema = z.enum(["development", "staging", "production"]);

export const operatorSchema = z.enum([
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
]);

const flagValueSchema = z.union([z.string(), z.number(), z.boolean()]);

export const createFlagSchema = z.object({
  key: z.string(),
  name: z.string(),
  description: z.string().optional(),
  valueType: z.enum(["boolean", "string", "number"]),
  variants: z.array(
    z.object({
      key: z.string(),
      value: flagValueSchema,
      weightBps: z.number()
    })
  ),
  defaultVariant: z.string(),
  offVariant: z.string(),
  rolloutBps: z.number().optional()
});

export const updateFlagEnvironmentSchema = z.object({
  enabled: z.boolean(),
  killSwitch: z.boolean(),
  salt: z.string().optional(),
  rolloutBps: z.number(),
  defaultVariant: z.string(),
  offVariant: z.string(),
  rules: z.array(
    z.object({
      id: z.string(),
      priority: z.number(),
      attribute: z.string(),
      operator: operatorSchema,
      value: z.union([z.string(), z.number(), z.boolean(), z.array(z.string())]),
      serveVariant: z.string(),
      rolloutBps: z.number().optional()
    })
  ),
  prerequisites: z.array(
    z.object({
      flagKey: z.string(),
      requiredVariant: z.string()
    })
  ),
  expectedVersion: z.number()
});

export const createExperimentSchema = z.object({
  key: z.string(),
  name: z.string(),
  hypothesis: z.string(),
  flagKey: z.string(),
  environment: environmentSchema,
  status: z.enum(["draft", "running", "paused", "completed"]),
  trafficBps: z.number(),
  allocations: z.array(
    z.object({
      variantKey: z.string(),
      weightBps: z.number()
    })
  )
});

export const evaluateRequestSchema = z.object({
  environment: environmentSchema.optional(),
  flagKey: z.string().optional(),
  flagKeys: z.array(z.string()).optional(),
  context: z.object({
    subjectKey: z.string(),
    attributes: z
      .record(z.union([z.string(), z.number(), z.boolean(), z.null()]))
      .optional()
  })
});

export const createApiKeySchema = z.object({
  label: z.string(),
  environment: environmentSchema
});

export function parseEnvironment(raw: unknown): EnvironmentName {
  if (!raw) {
    return "production";
  }
  return environmentSchema.parse(raw);
}
