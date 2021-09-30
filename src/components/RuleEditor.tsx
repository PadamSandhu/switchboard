import React, { useState } from "react";
import {
  FlagEnvironmentConfig,
  FlagPrerequisite,
  FlagVariant,
  RULE_OPERATORS,
  RuleOperator,
  TargetingRule
} from "../shared/types";
import { formatBps } from "../lib/api";

export interface RuleEditorProps {
  flagKey: string;
  config: FlagEnvironmentConfig;
  variants: FlagVariant[];
  availableFlags: string[];
  saving?: boolean;
  onSave: (nextConfig: FlagEnvironmentConfig) => Promise<void> | void;
}

export const RuleEditor: React.FC<RuleEditorProps> = ({
  flagKey,
  config,
  variants,
  availableFlags,
  saving = false,
  onSave
}) => {
  const [draft, setDraft] = useState<FlagEnvironmentConfig>(config);
  const [statusMsg, setStatusMsg] = useState<{ type: "error" | "success"; text: string } | null>(
    null
  );

  React.useEffect(() => {
    setDraft(config);
  }, [config]);

  const addRule = () => {
    const newRule: TargetingRule = {
      id: `rule_${Date.now().toString(36)}`,
      priority: draft.rules.length + 1,
      attribute: "email",
      operator: "ends_with",
      value: "@northstarcommerce.com",
      serveVariant: draft.defaultVariant
    };
    setDraft({ ...draft, rules: [...draft.rules, newRule] });
  };

  const updateRule = (idx: number, patch: Partial<TargetingRule>) => {
    const nextRules = draft.rules.map((rule, i) => (i === idx ? { ...rule, ...patch } : rule));
    setDraft({ ...draft, rules: nextRules });
  };

  const removeRule = (idx: number) => {
    const nextRules = draft.rules
      .filter((_, i) => i !== idx)
      .map((rule, i) => ({ ...rule, priority: i + 1 }));
    setDraft({ ...draft, rules: nextRules });
  };

  const addPrerequisite = () => {
    const candidates = availableFlags.filter((k) => k !== flagKey);
    if (candidates.length === 0) {
      return;
    }
    const nextPre: FlagPrerequisite = { flagKey: candidates[0], requiredVariant: "on" };
    setDraft({ ...draft, prerequisites: [...draft.prerequisites, nextPre] });
  };

  const removePrerequisite = (idx: number) => {
    setDraft({
      ...draft,
      prerequisites: draft.prerequisites.filter((_, i) => i !== idx)
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg(null);
    try {
      await onSave(draft);
      setStatusMsg({ type: "success", text: `Saved ${draft.environment} ruleset.` });
    } catch (err) {
      setStatusMsg({ type: "error", text: (err as Error).message });
    }
  };

  return (
    <form className="sb-card" onSubmit={handleSave}>
      <div className="sb-card-header">
        <div>
          <h2 className="sb-card-title">
            Targeting Rules & Rollout ({draft.environment})
          </h2>
          <div className="sb-mono" style={{ color: "#59636e", marginTop: 2 }}>
            version {draft.version} | salt {draft.salt}
          </div>
        </div>
        <button type="submit" className="sb-btn sb-btn-primary" disabled={saving}>
          {saving ? "Saving..." : "Save Configuration"}
        </button>
      </div>

      {statusMsg && (
        <div
          className={`sb-alert ${
            statusMsg.type === "error" ? "sb-alert-error" : "sb-alert-success"
          }`}
        >
          {statusMsg.text}
        </div>
      )}

      <div style={{ display: "flex", gap: 20, marginBottom: 16, flexWrap: "wrap" }}>
        <label style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 600 }}>
          <input
            type="checkbox"
            checked={draft.enabled}
            onChange={(e) => setDraft({ ...draft, enabled: e.target.checked })}
          />
          <span>Environment Enabled</span>
        </label>

        <label
          style={{
            display: "flex",
            alignItems: "center",
            gap: 6,
            fontWeight: 600,
            color: draft.killSwitch ? "#cf222e" : "inherit"
          }}
        >
          <input
            type="checkbox"
            checked={draft.killSwitch}
            onChange={(e) => setDraft({ ...draft, killSwitch: e.target.checked })}
          />
          <span>Emergency Kill-Switch</span>
        </label>
      </div>

      <div className="sb-field">
        <label htmlFor="rollout-range" className="sb-label">
          Percentage Rollout: <span className="sb-mono">{formatBps(draft.rolloutBps)}</span> (
          {draft.rolloutBps} bps)
        </label>
        <input
          id="rollout-range"
          type="range"
          min={0}
          max={10000}
          step={100}
          value={draft.rolloutBps}
          onChange={(e) => setDraft({ ...draft, rolloutBps: Number(e.target.value) })}
        />
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginBottom: 16 }}>
        <div className="sb-field">
          <label className="sb-label" htmlFor="default-variant-select">
            Default Rollout Variant
          </label>
          <select
            id="default-variant-select"
            className="sb-select"
            value={draft.defaultVariant}
            onChange={(e) => setDraft({ ...draft, defaultVariant: e.target.value })}
          >
            {variants.map((v) => (
              <option key={v.key} value={v.key}>
                {v.key} ({String(v.value)})
              </option>
            ))}
          </select>
        </div>

        <div className="sb-field">
          <label className="sb-label" htmlFor="off-variant-select">
            Off / Fallback Variant
          </label>
          <select
            id="off-variant-select"
            className="sb-select"
            value={draft.offVariant}
            onChange={(e) => setDraft({ ...draft, offVariant: e.target.value })}
          >
            {variants.map((v) => (
              <option key={v.key} value={v.key}>
                {v.key} ({String(v.value)})
              </option>
            ))}
          </select>
        </div>
      </div>

      <div style={{ marginBottom: 16 }}>
        <div className="sb-card-header" style={{ marginBottom: 8 }}>
          <span className="sb-label">Prerequisite Flags ({draft.prerequisites.length})</span>
          <button type="button" className="sb-btn" onClick={addPrerequisite}>
            Add Prerequisite
          </button>
        </div>
        {draft.prerequisites.map((pre, idx) => (
          <div
            key={`${pre.flagKey}-${idx}`}
            style={{ display: "grid", gridTemplateColumns: "1fr 1fr auto", gap: 8, marginBottom: 8 }}
          >
            <select
              className="sb-select"
              value={pre.flagKey}
              onChange={(e) => {
                const next = [...draft.prerequisites];
                next[idx] = { ...pre, flagKey: e.target.value };
                setDraft({ ...draft, prerequisites: next });
              }}
            >
              {availableFlags
                .filter((k) => k !== flagKey)
                .map((k) => (
                  <option key={k} value={k}>
                    {k}
                  </option>
                ))}
            </select>
            <input
              className="sb-input"
              value={pre.requiredVariant}
              placeholder="Required variant"
              onChange={(e) => {
                const next = [...draft.prerequisites];
                next[idx] = { ...pre, requiredVariant: e.target.value };
                setDraft({ ...draft, prerequisites: next });
              }}
            />
            <button
              type="button"
              className="sb-btn sb-btn-danger"
              onClick={() => removePrerequisite(idx)}
            >
              Remove
            </button>
          </div>
        ))}
      </div>

      <div>
        <div className="sb-card-header" style={{ marginBottom: 8 }}>
          <span className="sb-label">Ordered Attribute Rules ({draft.rules.length})</span>
          <button type="button" className="sb-btn" onClick={addRule}>
            Add Rule
          </button>
        </div>

        {draft.rules.length === 0 && (
          <div style={{ color: "#6e7781", fontSize: 13 }}>
            No attribute rules configured. Subjects evaluate against percentage rollout directly.
          </div>
        )}

        {draft.rules.map((rule, idx) => (
          <div key={rule.id} className="sb-rule-row">
            <div className="sb-rule-grid">
              <input
                className="sb-input"
                aria-label="Rule attribute"
                value={rule.attribute}
                placeholder="attribute"
                onChange={(e) => updateRule(idx, { attribute: e.target.value })}
              />
              <select
                className="sb-select"
                aria-label="Rule operator"
                value={rule.operator}
                onChange={(e) =>
                  updateRule(idx, { operator: e.target.value as RuleOperator })
                }
              >
                {RULE_OPERATORS.map((op) => (
                  <option key={op} value={op}>
                    {op}
                  </option>
                ))}
              </select>
              <input
                className="sb-input"
                aria-label="Rule value"
                value={Array.isArray(rule.value) ? rule.value.join(", ") : String(rule.value)}
                onChange={(e) => updateRule(idx, { value: e.target.value })}
              />
              <select
                className="sb-select"
                aria-label="Serve variant"
                value={rule.serveVariant}
                onChange={(e) => updateRule(idx, { serveVariant: e.target.value })}
              >
                {variants.map((v) => (
                  <option key={v.key} value={v.key}>
                    {v.key}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="sb-btn sb-btn-danger"
                onClick={() => removeRule(idx)}
              >
                Delete
              </button>
            </div>
          </div>
        ))}
      </div>
    </form>
  );
};
