import React, { useEffect, useMemo, useState } from "react";
import { Layout } from "../components/Layout";
import { RolloutBar } from "../components/RolloutBar";
import { createFlag, fetchFlags, formatBps, updateFlagEnvironment } from "../lib/api";
import { EnvironmentName, FeatureFlag } from "../shared/types";

export interface FlagsIndexPageProps {
  initialFlags?: FeatureFlag[];
  initialEnvironment?: EnvironmentName;
}

export default function FlagsIndexPage({
  initialFlags = [],
  initialEnvironment = "production"
}: FlagsIndexPageProps) {
  const [environment, setEnvironment] = useState<EnvironmentName>(initialEnvironment);
  const [flags, setFlags] = useState<FeatureFlag[]>(initialFlags);
  const [search, setSearch] = useState("");
  const [streamStatus, setStreamStatus] = useState<"live" | "connecting" | "offline">(
    "connecting"
  );
  const [showCreate, setShowCreate] = useState(false);
  const [newKey, setNewKey] = useState("");
  const [newName, setNewName] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (initialFlags.length === 0) {
      fetchFlags()
        .then(setFlags)
        .catch((err) => setErrorMsg((err as Error).message));
    }
  }, [initialFlags.length]);

  useEffect(() => {
    if (typeof EventSource === "undefined") {
      return;
    }
    const source = new EventSource(`/api/v1/stream?environment=${environment}`);
    source.onopen = () => setStreamStatus("live");
    source.onerror = () => setStreamStatus("offline");
    const refresh = () => {
      fetchFlags().then(setFlags).catch(() => {});
    };
    source.addEventListener("flag.updated", refresh);
    source.addEventListener("flag.created", refresh);
    return () => {
      source.close();
    };
  }, [environment]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) {
      return flags;
    }
    return flags.filter(
      (f) =>
        f.key.toLowerCase().includes(q) ||
        f.name.toLowerCase().includes(q) ||
        f.description.toLowerCase().includes(q)
    );
  }, [flags, search]);

  const handleToggleKillSwitch = async (flag: FeatureFlag) => {
    const envCfg = flag.environments[environment];
    if (!envCfg) {
      return;
    }
    setErrorMsg(null);
    try {
      const updated = await updateFlagEnvironment(flag.key, environment, {
        ...envCfg,
        killSwitch: !envCfg.killSwitch
      });
      setFlags((prev) =>
        prev.map((item) => (item.key === updated.flag.key ? updated.flag : item))
      );
    } catch (err) {
      setErrorMsg((err as Error).message);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    try {
      const { flag } = await createFlag({
        key: newKey.trim(),
        name: newName.trim(),
        description: newDesc.trim(),
        valueType: "boolean",
        variants: [
          { key: "off", value: false, weightBps: 0 },
          { key: "on", value: true, weightBps: 10000 }
        ],
        defaultVariant: "on",
        offVariant: "off",
        rolloutBps: 0
      });
      setFlags((prev) => [...prev, flag]);
      setNewKey("");
      setNewName("");
      setNewDesc("");
      setShowCreate(false);
    } catch (err) {
      setErrorMsg((err as Error).message);
    }
  };

  return (
    <Layout
      activeNav="flags"
      environment={environment}
      onEnvironmentChange={setEnvironment}
      streamStatus={streamStatus}
    >
      <div className="sb-page-header">
        <div>
          <h1 className="sb-page-title">Feature Flags</h1>
          <p className="sb-page-subtitle">
            Deterministic rollouts, kill-switches, and attribute rules for{" "}
            <strong>{environment}</strong>.
          </p>
        </div>
        <button
          type="button"
          className="sb-btn sb-btn-primary"
          onClick={() => setShowCreate(!showCreate)}
        >
          {showCreate ? "Cancel" : "New Feature Flag"}
        </button>
      </div>

      {errorMsg && <div className="sb-alert sb-alert-error">{errorMsg}</div>}

      {showCreate && (
        <form className="sb-card" onSubmit={handleCreate}>
          <h2 className="sb-card-title" style={{ marginBottom: 12 }}>
            Create Boolean Feature Flag
          </h2>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            <div className="sb-field">
              <label className="sb-label" htmlFor="create-flag-key">
                Flag Key
              </label>
              <input
                id="create-flag-key"
                className="sb-input sb-mono"
                value={newKey}
                onChange={(e) => setNewKey(e.target.value)}
                placeholder="checkout-express-pay"
                required
              />
            </div>
            <div className="sb-field">
              <label className="sb-label" htmlFor="create-flag-name">
                Display Name
              </label>
              <input
                id="create-flag-name"
                className="sb-input"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Express Checkout Flow"
                required
              />
            </div>
          </div>
          <div className="sb-field">
            <label className="sb-label" htmlFor="create-flag-desc">
              Description
            </label>
            <input
              id="create-flag-desc"
              className="sb-input"
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
              placeholder="Controls one-tap payment sheet availability."
            />
          </div>
          <button type="submit" className="sb-btn sb-btn-primary">
            Create Flag
          </button>
        </form>
      )}

      <div className="sb-card" style={{ padding: 12 }}>
        <input
          className="sb-input"
          aria-label="Filter flags"
          placeholder="Search flags by key, name, or description..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      <div className="sb-card" style={{ padding: 0, overflow: "hidden" }}>
        <table className="sb-table">
          <thead>
            <tr>
              <th>Flag</th>
              <th>Status</th>
              <th>Rollout ({environment})</th>
              <th>Rules</th>
              <th>Kill-Switch</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((flag) => {
              const cfg = flag.environments[environment];
              return (
                <tr key={flag.key}>
                  <td>
                    <a href={`/flags/${encodeURIComponent(flag.key)}`} className="sb-mono">
                      <strong>{flag.key}</strong>
                    </a>
                    <div style={{ fontWeight: 600 }}>{flag.name}</div>
                    <div style={{ color: "#59636e", fontSize: 12 }}>{flag.description}</div>
                  </td>
                  <td>
                    {cfg?.killSwitch ? (
                      <span className="sb-badge sb-badge-red">Kill-Switch</span>
                    ) : cfg?.enabled ? (
                      <span className="sb-badge sb-badge-green">
                        Active ({formatBps(cfg.rolloutBps)})
                      </span>
                    ) : (
                      <span className="sb-badge sb-badge-slate">Disabled</span>
                    )}
                  </td>
                  <td style={{ minWidth: 230 }}>
                    {cfg && (
                      <RolloutBar
                        rolloutBps={cfg.rolloutBps}
                        variants={flag.variants}
                        killSwitch={cfg.killSwitch}
                        enabled={cfg.enabled}
                      />
                    )}
                  </td>
                  <td className="sb-mono">
                    {cfg ? `${cfg.rules.length} rules` : "-"}
                  </td>
                  <td>
                    <button
                      type="button"
                      className={`sb-btn ${cfg?.killSwitch ? "sb-btn-danger" : ""}`}
                      onClick={() => handleToggleKillSwitch(flag)}
                    >
                      {cfg?.killSwitch ? "Restore" : "Kill"}
                    </button>
                  </td>
                </tr>
              );
            })}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={5} style={{ color: "#59636e", textAlign: "center", padding: 24 }}>
                  No feature flags match the current filter.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </Layout>
  );
}
