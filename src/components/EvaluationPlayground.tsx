import React, { useMemo, useState } from "react";
import { evaluateFlag } from "../sdk/evaluator";
import { EnvironmentName, FeatureFlag } from "../shared/types";
import { formatBps } from "../lib/api";

export interface EvaluationPlaygroundProps {
  flagKey: string;
  environment: EnvironmentName;
  flags: FeatureFlag[];
}

export const EvaluationPlayground: React.FC<EvaluationPlaygroundProps> = ({
  flagKey,
  environment,
  flags
}) => {
  const [subjectKey, setSubjectKey] = useState("usr_84920");
  const [email, setEmail] = useState("alex.rivera@northstarcommerce.com");
  const [country, setCountry] = useState("US");
  const [appVersion, setAppVersion] = useState("2.5.1");
  const [planTier, setPlanTier] = useState("enterprise");

  const result = useMemo(() => {
    const flagsByKey: Record<
      string,
      { key: string; variants: FeatureFlag["variants"]; config: FeatureFlag["environments"][EnvironmentName] }
    > = {};
    for (const flag of flags) {
      const envConfig = flag.environments[environment];
      if (envConfig) {
        flagsByKey[flag.key] = {
          key: flag.key,
          variants: flag.variants,
          config: envConfig
        };
      }
    }
    return evaluateFlag(flagsByKey, flagKey, {
      subjectKey: subjectKey || "anonymous",
      attributes: {
        email,
        country,
        appVersion,
        planTier
      }
    });
  }, [flags, flagKey, environment, subjectKey, email, country, appVersion, planTier]);

  return (
    <section className="sb-card" aria-label="Evaluation Playground">
      <div className="sb-card-header">
        <h2 className="sb-card-title">Dry-Run Evaluation Playground</h2>
        <span className="sb-badge sb-badge-slate">{environment}</span>
      </div>

      <div className="sb-field">
        <label className="sb-label" htmlFor="pg-subject">
          Subject Key
        </label>
        <input
          id="pg-subject"
          className="sb-input sb-mono"
          value={subjectKey}
          onChange={(e) => setSubjectKey(e.target.value)}
        />
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
        <div className="sb-field">
          <label className="sb-label" htmlFor="pg-email">
            email
          </label>
          <input
            id="pg-email"
            className="sb-input"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>
        <div className="sb-field">
          <label className="sb-label" htmlFor="pg-country">
            country
          </label>
          <input
            id="pg-country"
            className="sb-input"
            value={country}
            onChange={(e) => setCountry(e.target.value)}
          />
        </div>
        <div className="sb-field">
          <label className="sb-label" htmlFor="pg-version">
            appVersion
          </label>
          <input
            id="pg-version"
            className="sb-input sb-mono"
            value={appVersion}
            onChange={(e) => setAppVersion(e.target.value)}
          />
        </div>
        <div className="sb-field">
          <label className="sb-label" htmlFor="pg-tier">
            planTier
          </label>
          <input
            id="pg-tier"
            className="sb-input"
            value={planTier}
            onChange={(e) => setPlanTier(e.target.value)}
          />
        </div>
      </div>

      <div
        style={{
          marginTop: 12,
          padding: 12,
          borderRadius: 6,
          background: "#f6f8fa",
          border: "1px solid #d0d7de"
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 8 }}>
          <span className="sb-label">Resolved Output</span>
          <span className="sb-badge sb-badge-green">{result.reason}</span>
        </div>
        <div className="sb-mono" style={{ display: "grid", gap: 4 }}>
          <div>
            variant: <strong>{result.variant}</strong> | value:{" "}
            <strong>{JSON.stringify(result.value)}</strong>
          </div>
          <div>
            murmur3 bucket: <strong>{result.bucket}</strong> / 9999 ({formatBps(result.bucket)})
          </div>
          <div>matched rule: {result.ruleId || "none"}</div>
        </div>
      </div>
    </section>
  );
};
