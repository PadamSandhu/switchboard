import crypto from "crypto";
import fs from "fs";
import path from "path";
import initSqlJs, { Database, SqlValue } from "sql.js";
import { nanoid } from "nanoid";
import {
  ApiKeySummary,
  AuditEvent,
  ENVIRONMENTS,
  EnvironmentName,
  Experiment,
  ExperimentAllocation,
  FeatureFlag,
  FlagEnvironmentConfig,
  FlagPrerequisite,
  FlagValue,
  FlagVariant,
  RuleOperator,
  RulesetSnapshot,
  TargetingRule
} from "../shared/types";
import { computeJsonDiff } from "./diff";
import { SCHEMA_SQL } from "./schema";

export class VersionConflictError extends Error {
  readonly expectedVersion: number;
  readonly actualVersion: number;

  constructor(flagKey: string, environment: EnvironmentName, expectedVersion: number, actualVersion: number) {
    super(
      `Version conflict for ${flagKey} (${environment}): expected ${expectedVersion}, found ${actualVersion}`
    );
    this.name = "VersionConflictError";
    this.expectedVersion = expectedVersion;
    this.actualVersion = actualVersion;
  }
}

export class NotFoundError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "NotFoundError";
  }
}

export class ConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConflictError";
  }
}

export interface CreateFlagInput {
  key: string;
  name: string;
  description: string;
  valueType: "boolean" | "string" | "number";
  variants: FlagVariant[];
  defaultVariant: string;
  offVariant: string;
  rolloutBps?: number;
}

export interface UpdateFlagEnvironmentInput {
  enabled: boolean;
  killSwitch: boolean;
  salt?: string;
  rolloutBps: number;
  defaultVariant: string;
  offVariant: string;
  rules: TargetingRule[];
  prerequisites: FlagPrerequisite[];
  expectedVersion: number;
}

export interface CreateExperimentInput {
  key: string;
  name: string;
  hypothesis: string;
  flagKey: string;
  environment: EnvironmentName;
  status: "draft" | "running" | "paused" | "completed";
  trafficBps: number;
  allocations: ExperimentAllocation[];
}

function hashApiKey(rawKey: string): string {
  return crypto.createHash("sha256").update(rawKey).digest("hex");
}

function nowIso(): string {
  return new Date().toISOString();
}

export class SwitchboardStore {
  private db: Database;
  private dbPath: string | null;
  private readonly projectId = "proj_default";
  private readonly projectSlug = "core-platform";

  private constructor(db: Database, dbPath: string | null) {
    this.db = db;
    this.dbPath = dbPath;
  }

  static async create(dbPath?: string): Promise<SwitchboardStore> {
    const wasmPath = require.resolve("sql.js/dist/sql-wasm.wasm");
    const wasmBinary = fs.readFileSync(wasmPath);
    const SQL = await initSqlJs({ wasmBinary });

    let initialBytes: Buffer | null = null;
    if (dbPath && fs.existsSync(dbPath)) {
      initialBytes = fs.readFileSync(dbPath);
    }

    const db = new SQL.Database(initialBytes);
    const store = new SwitchboardStore(db, dbPath || null);
    store.initialize();
    return store;
  }

  private initialize(): void {
    this.db.run(SCHEMA_SQL);
    const existing = this.queryOne("SELECT id FROM projects WHERE id = $id", {
      $id: this.projectId
    });
    if (!existing) {
      const ts = nowIso();
      this.db.run(
        "INSERT INTO projects (id, slug, name, revision, created_at) VALUES ($id, $slug, $name, 1, $ts)",
        {
          $id: this.projectId,
          $slug: this.projectSlug,
          $name: "Core Platform",
          $ts: ts
        }
      );
      ENVIRONMENTS.forEach((env, idx) => {
        this.db.run(
          "INSERT INTO environments (id, project_id, name, sort_order) VALUES ($id, $pid, $name, $order)",
          {
            $id: `env_${env}`,
            $pid: this.projectId,
            $name: env,
            $order: idx
          }
        );
      });
      this.persist();
    }
  }

  persist(): void {
    if (!this.dbPath) {
      return;
    }
    const dir = path.dirname(this.dbPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const bytes = this.db.export();
    fs.writeFileSync(this.dbPath, Buffer.from(bytes));
  }

  close(): void {
    this.db.close();
  }

  private queryAll(
    sql: string,
    params: Record<string, SqlValue> = {}
  ): Record<string, SqlValue>[] {
    const stmt = this.db.prepare(sql);
    stmt.bind(params);
    const rows: Record<string, SqlValue>[] = [];
    while (stmt.step()) {
      rows.push(stmt.getAsObject());
    }
    stmt.free();
    return rows;
  }

  private queryOne(
    sql: string,
    params: Record<string, SqlValue> = {}
  ): Record<string, SqlValue> | null {
    const rows = this.queryAll(sql, params);
    return rows.length > 0 ? rows[0] : null;
  }

  getProjectRevision(): number {
    const row = this.queryOne("SELECT revision FROM projects WHERE id = $id", {
      $id: this.projectId
    });
    return row ? Number(row.revision) : 1;
  }

  private bumpRevision(): number {
    this.db.run("UPDATE projects SET revision = revision + 1 WHERE id = $id", {
      $id: this.projectId
    });
    return this.getProjectRevision();
  }

  listFlags(): FeatureFlag[] {
    const rows = this.queryAll(
      "SELECT key, name, description, value_type, created_at, updated_at FROM flags ORDER BY created_at ASC"
    );
    return rows.map((row) => this.hydrateFlag(String(row.key), row));
  }

  getFlag(flagKey: string): FeatureFlag | null {
    const row = this.queryOne(
      "SELECT key, name, description, value_type, created_at, updated_at FROM flags WHERE key = $key",
      { $key: flagKey }
    );
    if (!row) {
      return null;
    }
    return this.hydrateFlag(flagKey, row);
  }

  private hydrateFlag(flagKey: string, row: Record<string, SqlValue>): FeatureFlag {
    const variantRows = this.queryAll(
      "SELECT variant_key, value_json, weight_bps FROM variants WHERE flag_key = $key ORDER BY sort_order ASC",
      { $key: flagKey }
    );
    const variants: FlagVariant[] = variantRows.map((vr) => ({
      key: String(vr.variant_key),
      value: JSON.parse(String(vr.value_json)) as FlagValue,
      weightBps: Number(vr.weight_bps)
    }));

    const envRows = this.queryAll(
      "SELECT environment, enabled, kill_switch, salt, rollout_bps, default_variant, off_variant, prerequisites_json, version, updated_at FROM flag_environments WHERE flag_key = $key",
      { $key: flagKey }
    );
    const ruleRows = this.queryAll(
      "SELECT id, environment, priority, attribute, operator, value_json, serve_variant, rollout_bps FROM rules WHERE flag_key = $key ORDER BY priority ASC",
      { $key: flagKey }
    );

    const rulesByEnv: Record<EnvironmentName, TargetingRule[]> = {
      development: [],
      staging: [],
      production: []
    };
    for (const rr of ruleRows) {
      const env = String(rr.environment) as EnvironmentName;
      if (rulesByEnv[env]) {
        const parsed: TargetingRule = {
          id: String(rr.id),
          priority: Number(rr.priority),
          attribute: String(rr.attribute),
          operator: String(rr.operator) as RuleOperator,
          value: JSON.parse(String(rr.value_json)) as TargetingRule["value"],
          serveVariant: String(rr.serve_variant)
        };
        if (rr.rollout_bps !== null && rr.rollout_bps !== undefined) {
          parsed.rolloutBps = Number(rr.rollout_bps);
        }
        rulesByEnv[env].push(parsed);
      }
    }

    const envMap = {} as Record<EnvironmentName, FlagEnvironmentConfig>;
    for (const er of envRows) {
      const env = String(er.environment) as EnvironmentName;
      envMap[env] = {
        environment: env,
        enabled: Number(er.enabled) === 1,
        killSwitch: Number(er.kill_switch) === 1,
        salt: String(er.salt),
        rolloutBps: Number(er.rollout_bps),
        defaultVariant: String(er.default_variant),
        offVariant: String(er.off_variant),
        rules: rulesByEnv[env] || [],
        prerequisites: JSON.parse(String(er.prerequisites_json)) as FlagPrerequisite[],
        version: Number(er.version),
        updatedAt: String(er.updated_at)
      };
    }

    return {
      key: String(row.key),
      name: String(row.name),
      description: String(row.description),
      valueType: String(row.value_type) as FeatureFlag["valueType"],
      variants,
      environments: envMap,
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at)
    };
  }

  createFlag(input: CreateFlagInput, actor = "system"): { flag: FeatureFlag; revision: number } {
    if (this.getFlag(input.key)) {
      throw new ConflictError(`Flag '${input.key}' already exists`);
    }
    const ts = nowIso();
    this.db.run(
      "INSERT INTO flags (key, project_id, name, description, value_type, created_at, updated_at) VALUES ($key, $pid, $name, $desc, $vt, $ts, $ts)",
      {
        $key: input.key,
        $pid: this.projectId,
        $name: input.name,
        $desc: input.description,
        $vt: input.valueType,
        $ts: ts
      }
    );

    input.variants.forEach((variant, idx) => {
      this.db.run(
        "INSERT INTO variants (id, flag_key, variant_key, value_json, weight_bps, sort_order) VALUES ($id, $fk, $vk, $val, $w, $ord)",
        {
          $id: `var_${nanoid(10)}`,
          $fk: input.key,
          $vk: variant.key,
          $val: JSON.stringify(variant.value),
          $w: variant.weightBps,
          $ord: idx
        }
      );
    });

    const initialRollout = input.rolloutBps === undefined ? 0 : input.rolloutBps;
    for (const env of ENVIRONMENTS) {
      this.db.run(
        "INSERT INTO flag_environments (id, flag_key, environment, enabled, kill_switch, salt, rollout_bps, default_variant, off_variant, prerequisites_json, version, updated_at) VALUES ($id, $fk, $env, 1, 0, $salt, $rollout, $def, $off, '[]', 1, $ts)",
        {
          $id: `fe_${nanoid(10)}`,
          $fk: input.key,
          $env: env,
          $salt: nanoid(12),
          $rollout: env === "development" ? Math.max(initialRollout, 10000) : initialRollout,
          $def: input.defaultVariant,
          $off: input.offVariant,
          $ts: ts
        }
      );
    }

    const revision = this.bumpRevision();
    const created = this.getFlag(input.key)!;
    this.recordAudit({
      actor,
      action: "flag.created",
      resourceType: "flag",
      resourceKey: input.key,
      environment: null,
      before: null,
      after: {
        key: created.key,
        name: created.name,
        valueType: created.valueType,
        variants: created.variants
      }
    });
    this.persist();
    return { flag: created, revision };
  }

  updateFlagEnvironment(
    flagKey: string,
    environment: EnvironmentName,
    input: UpdateFlagEnvironmentInput,
    actor = "system"
  ): { flag: FeatureFlag; revision: number } {
    const existingFlag = this.getFlag(flagKey);
    if (!existingFlag) {
      throw new NotFoundError(`Flag '${flagKey}' not found`);
    }
    const currentEnv = existingFlag.environments[environment];
    if (!currentEnv) {
      throw new NotFoundError(`Environment '${environment}' not found for '${flagKey}'`);
    }
    if (currentEnv.version !== input.expectedVersion) {
      throw new VersionConflictError(
        flagKey,
        environment,
        input.expectedVersion,
        currentEnv.version
      );
    }

    const ts = nowIso();
    const nextVersion = currentEnv.version + 1;
    const nextSalt = input.salt || currentEnv.salt;

    this.db.run(
      "UPDATE flag_environments SET enabled = $en, kill_switch = $ks, salt = $salt, rollout_bps = $rb, default_variant = $def, off_variant = $off, prerequisites_json = $pre, version = $ver, updated_at = $ts WHERE flag_key = $fk AND environment = $env",
      {
        $en: input.enabled ? 1 : 0,
        $ks: input.killSwitch ? 1 : 0,
        $salt: nextSalt,
        $rb: input.rolloutBps,
        $def: input.defaultVariant,
        $off: input.offVariant,
        $pre: JSON.stringify(input.prerequisites),
        $ver: nextVersion,
        $ts: ts,
        $fk: flagKey,
        $env: environment
      }
    );

    this.db.run("DELETE FROM rules WHERE flag_key = $fk AND environment = $env", {
      $fk: flagKey,
      $env: environment
    });

    input.rules.forEach((rule, idx) => {
      const ruleId = rule.id || `rule_${nanoid(8)}`;
      this.db.run(
        "INSERT INTO rules (id, flag_key, environment, priority, attribute, operator, value_json, serve_variant, rollout_bps) VALUES ($id, $fk, $env, $pri, $attr, $op, $val, $sv, $rb)",
        {
          $id: ruleId,
          $fk: flagKey,
          $env: environment,
          $pri: rule.priority ?? idx + 1,
          $attr: rule.attribute,
          $op: rule.operator,
          $val: JSON.stringify(rule.value),
          $sv: rule.serveVariant,
          $rb: rule.rolloutBps === undefined ? null : rule.rolloutBps
        }
      );
    });

    this.db.run("UPDATE flags SET updated_at = $ts WHERE key = $fk", {
      $ts: ts,
      $fk: flagKey
    });

    const revision = this.bumpRevision();
    const updatedFlag = this.getFlag(flagKey)!;
    const afterEnv = updatedFlag.environments[environment];

    this.recordAudit({
      actor,
      action: "flag_environment.updated",
      resourceType: "flag_environment",
      resourceKey: flagKey,
      environment,
      before: {
        enabled: currentEnv.enabled,
        killSwitch: currentEnv.killSwitch,
        rolloutBps: currentEnv.rolloutBps,
        defaultVariant: currentEnv.defaultVariant,
        offVariant: currentEnv.offVariant,
        rules: currentEnv.rules,
        prerequisites: currentEnv.prerequisites,
        version: currentEnv.version
      },
      after: {
        enabled: afterEnv.enabled,
        killSwitch: afterEnv.killSwitch,
        rolloutBps: afterEnv.rolloutBps,
        defaultVariant: afterEnv.defaultVariant,
        offVariant: afterEnv.offVariant,
        rules: afterEnv.rules,
        prerequisites: afterEnv.prerequisites,
        version: afterEnv.version
      }
    });

    this.persist();
    return { flag: updatedFlag, revision };
  }

  listExperiments(environment?: EnvironmentName): Experiment[] {
    const sql = environment
      ? "SELECT * FROM experiments WHERE environment = $env ORDER BY created_at DESC"
      : "SELECT * FROM experiments ORDER BY created_at DESC";
    const rows = this.queryAll(sql, environment ? { $env: environment } : {});
    return rows.map((row) => ({
      id: String(row.id),
      key: String(row.key),
      name: String(row.name),
      hypothesis: String(row.hypothesis),
      flagKey: String(row.flag_key),
      environment: String(row.environment) as EnvironmentName,
      status: String(row.status) as Experiment["status"],
      trafficBps: Number(row.traffic_bps),
      allocations: JSON.parse(String(row.allocations_json)) as ExperimentAllocation[],
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at)
    }));
  }

  createExperiment(input: CreateExperimentInput, actor = "system"): { experiment: Experiment; revision: number } {
    const flag = this.getFlag(input.flagKey);
    if (!flag) {
      throw new NotFoundError(`Flag '${input.flagKey}' not found`);
    }
    const existing = this.queryOne("SELECT id FROM experiments WHERE key = $key", {
      $key: input.key
    });
    if (existing) {
      throw new ConflictError(`Experiment '${input.key}' already exists`);
    }

    const ts = nowIso();
    const id = `exp_${nanoid(10)}`;
    this.db.run(
      "INSERT INTO experiments (id, key, name, hypothesis, flag_key, environment, status, traffic_bps, allocations_json, created_at, updated_at) VALUES ($id, $key, $name, $hyp, $fk, $env, $st, $tb, $alloc, $ts, $ts)",
      {
        $id: id,
        $key: input.key,
        $name: input.name,
        $hyp: input.hypothesis,
        $fk: input.flagKey,
        $env: input.environment,
        $st: input.status,
        $tb: input.trafficBps,
        $alloc: JSON.stringify(input.allocations),
        $ts: ts
      }
    );

    const envCfg = flag.environments[input.environment];
    for (const alloc of input.allocations) {
      this.db.run(
        "UPDATE variants SET weight_bps = $w WHERE flag_key = $fk AND variant_key = $vk",
        {
          $w: alloc.weightBps,
          $fk: input.flagKey,
          $vk: alloc.variantKey
        }
      );
    }
    this.db.run(
      "UPDATE flag_environments SET rollout_bps = $rb, version = version + 1, updated_at = $ts WHERE flag_key = $fk AND environment = $env",
      {
        $rb: input.trafficBps,
        $ts: ts,
        $fk: input.flagKey,
        $env: input.environment
      }
    );

    const revision = this.bumpRevision();
    const created: Experiment = {
      id,
      key: input.key,
      name: input.name,
      hypothesis: input.hypothesis,
      flagKey: input.flagKey,
      environment: input.environment,
      status: input.status,
      trafficBps: input.trafficBps,
      allocations: input.allocations,
      createdAt: ts,
      updatedAt: ts
    };

    this.recordAudit({
      actor,
      action: "experiment.created",
      resourceType: "experiment",
      resourceKey: input.key,
      environment: input.environment,
      before: { rolloutBps: envCfg.rolloutBps },
      after: {
        status: created.status,
        trafficBps: created.trafficBps,
        allocations: created.allocations
      }
    });

    this.persist();
    return { experiment: created, revision };
  }

  createApiKey(
    label: string,
    environment: EnvironmentName,
    actor = "system"
  ): { apiKey: ApiKeySummary; plaintextKey: string } {
    const prefixMap: Record<EnvironmentName, string> = {
      development: "sb_dev",
      staging: "sb_stg",
      production: "sb_live"
    };
    const token = nanoid(24);
    const plaintextKey = `${prefixMap[environment]}_${token}`;
    const prefix = plaintextKey.slice(0, 14);
    const keyHash = hashApiKey(plaintextKey);
    const id = `key_${nanoid(10)}`;
    const ts = nowIso();

    this.db.run(
      "INSERT INTO api_keys (id, project_id, environment, label, prefix, key_hash, created_at) VALUES ($id, $pid, $env, $lbl, $pfx, $kh, $ts)",
      {
        $id: id,
        $pid: this.projectId,
        $env: environment,
        $lbl: label,
        $pfx: prefix,
        $kh: keyHash,
        $ts: ts
      }
    );

    const summary: ApiKeySummary = {
      id,
      label,
      environment,
      prefix,
      createdAt: ts
    };

    this.recordAudit({
      actor,
      action: "api_key.created",
      resourceType: "api_key",
      resourceKey: id,
      environment,
      before: null,
      after: { label, prefix, environment }
    });

    this.persist();
    return { apiKey: summary, plaintextKey };
  }

  listApiKeys(): ApiKeySummary[] {
    const rows = this.queryAll(
      "SELECT id, label, environment, prefix, created_at FROM api_keys ORDER BY created_at DESC"
    );
    return rows.map((row) => ({
      id: String(row.id),
      label: String(row.label),
      environment: String(row.environment) as EnvironmentName,
      prefix: String(row.prefix),
      createdAt: String(row.created_at)
    }));
  }

  verifyApiKey(plaintextKey: string): { environment: EnvironmentName; label: string } | null {
    const keyHash = hashApiKey(plaintextKey);
    const row = this.queryOne(
      "SELECT environment, label FROM api_keys WHERE key_hash = $kh",
      { $kh: keyHash }
    );
    if (!row) {
      return null;
    }
    return {
      environment: String(row.environment) as EnvironmentName,
      label: String(row.label)
    };
  }

  buildRulesetSnapshot(environment: EnvironmentName): RulesetSnapshot {
    const flags = this.listFlags();
    const revision = this.getProjectRevision();
    const flagMap: RulesetSnapshot["flags"] = {};

    for (const flag of flags) {
      const envConfig = flag.environments[environment];
      if (envConfig) {
        flagMap[flag.key] = {
          key: flag.key,
          valueType: flag.valueType,
          variants: flag.variants,
          config: envConfig
        };
      }
    }

    const canonical = JSON.stringify({ environment, revision, flags: flagMap });
    const etag = `"${crypto.createHash("sha256").update(canonical).digest("hex").slice(0, 20)}"`;

    return {
      project: this.projectSlug,
      environment,
      revision,
      etag,
      generatedAt: nowIso(),
      flags: flagMap
    };
  }

  recordAudit(entry: {
    actor: string;
    action: string;
    resourceType: AuditEvent["resourceType"];
    resourceKey: string;
    environment: EnvironmentName | null;
    before: unknown;
    after: unknown;
  }): AuditEvent {
    const id = `aud_${nanoid(12)}`;
    const ts = nowIso();
    const diffs = computeJsonDiff(entry.before, entry.after);
    this.db.run(
      "INSERT INTO audit_events (id, actor, action, resource_type, resource_key, environment, diffs_json, created_at) VALUES ($id, $actor, $action, $rt, $rk, $env, $diffs, $ts)",
      {
        $id: id,
        $actor: entry.actor,
        $action: entry.action,
        $rt: entry.resourceType,
        $rk: entry.resourceKey,
        $env: entry.environment,
        $diffs: JSON.stringify(diffs),
        $ts: ts
      }
    );
    return {
      id,
      actor: entry.actor,
      action: entry.action,
      resourceType: entry.resourceType,
      resourceKey: entry.resourceKey,
      environment: entry.environment,
      diffs,
      createdAt: ts
    };
  }

  listAuditEvents(options?: {
    resourceKey?: string;
    actor?: string;
    limit?: number;
  }): AuditEvent[] {
    const clauses: string[] = [];
    const params: Record<string, SqlValue> = {};
    if (options?.resourceKey) {
      clauses.push("resource_key = $rk");
      params.$rk = options.resourceKey;
    }
    if (options?.actor) {
      clauses.push("actor = $actor");
      params.$actor = options.actor;
    }
    const where = clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "";
    const limit = Math.min(Math.max(Math.floor(options?.limit || 50), 1), 200);
    const rows = this.queryAll(
      `SELECT id, actor, action, resource_type, resource_key, environment, diffs_json, created_at FROM audit_events ${where} ORDER BY rowid DESC LIMIT ${limit}`,
      params
    );
    return rows.map((row) => ({
      id: String(row.id),
      actor: String(row.actor),
      action: String(row.action),
      resourceType: String(row.resource_type) as AuditEvent["resourceType"],
      resourceKey: String(row.resource_key),
      environment: row.environment ? (String(row.environment) as EnvironmentName) : null,
      diffs: JSON.parse(String(row.diffs_json)),
      createdAt: String(row.created_at)
    }));
  }
}
