export const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  revision INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS environments (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  name TEXT NOT NULL,
  sort_order INTEGER NOT NULL,
  UNIQUE(project_id, name)
);

CREATE TABLE IF NOT EXISTS flags (
  key TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  value_type TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS variants (
  id TEXT PRIMARY KEY,
  flag_key TEXT NOT NULL,
  variant_key TEXT NOT NULL,
  value_json TEXT NOT NULL,
  weight_bps INTEGER NOT NULL DEFAULT 0,
  sort_order INTEGER NOT NULL DEFAULT 0,
  UNIQUE(flag_key, variant_key)
);

CREATE TABLE IF NOT EXISTS flag_environments (
  id TEXT PRIMARY KEY,
  flag_key TEXT NOT NULL,
  environment TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 1,
  kill_switch INTEGER NOT NULL DEFAULT 0,
  salt TEXT NOT NULL,
  rollout_bps INTEGER NOT NULL DEFAULT 0,
  default_variant TEXT NOT NULL,
  off_variant TEXT NOT NULL,
  prerequisites_json TEXT NOT NULL DEFAULT '[]',
  version INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL,
  UNIQUE(flag_key, environment)
);

CREATE TABLE IF NOT EXISTS rules (
  id TEXT PRIMARY KEY,
  flag_key TEXT NOT NULL,
  environment TEXT NOT NULL,
  priority INTEGER NOT NULL,
  attribute TEXT NOT NULL,
  operator TEXT NOT NULL,
  value_json TEXT NOT NULL,
  serve_variant TEXT NOT NULL,
  rollout_bps INTEGER
);

CREATE TABLE IF NOT EXISTS experiments (
  id TEXT PRIMARY KEY,
  key TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  hypothesis TEXT NOT NULL,
  flag_key TEXT NOT NULL,
  environment TEXT NOT NULL,
  status TEXT NOT NULL,
  traffic_bps INTEGER NOT NULL,
  allocations_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS api_keys (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  environment TEXT NOT NULL,
  label TEXT NOT NULL,
  prefix TEXT NOT NULL,
  key_hash TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS audit_events (
  id TEXT PRIMARY KEY,
  actor TEXT NOT NULL,
  action TEXT NOT NULL,
  resource_type TEXT NOT NULL,
  resource_key TEXT NOT NULL,
  environment TEXT,
  diffs_json TEXT NOT NULL,
  created_at TEXT NOT NULL
);
`;
