import React, { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/router";
import { EvaluationPlayground } from "../../components/EvaluationPlayground";
import { Layout } from "../../components/Layout";
import { RolloutBar } from "../../components/RolloutBar";
import { RuleEditor } from "../../components/RuleEditor";
import { fetchFlags, updateFlagEnvironment } from "../../lib/api";
import { EnvironmentName, FeatureFlag, FlagEnvironmentConfig } from "../../shared/types";

export interface FlagDetailPageProps {
  initialFlagKey?: string;
  initialFlags?: FeatureFlag[];
  initialEnvironment?: EnvironmentName;
}

export default function FlagDetailPage({
  initialFlagKey,
  initialFlags = [],
  initialEnvironment = "production"
}: FlagDetailPageProps) {
  const router = useRouter();
  const flagKey =
    initialFlagKey || (typeof router?.query?.key === "string" ? router.query.key : "");

  const [environment, setEnvironment] = useState<EnvironmentName>(initialEnvironment);
  const [flags, setFlags] = useState<FeatureFlag[]>(initialFlags);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (initialFlags.length === 0 && flagKey) {
      fetchFlags().then(setFlags).catch(() => {});
    }
  }, [flagKey, initialFlags.length]);

  const currentFlag = useMemo(
    () => flags.find((item) => item.key === flagKey) || null,
    [flags, flagKey]
  );

  const envConfig = currentFlag ? currentFlag.environments[environment] : null;

  const handleSave = async (nextConfig: FlagEnvironmentConfig) => {
    if (!currentFlag) {
      return;
    }
    setSaving(true);
    try {
      const { flag: updated } = await updateFlagEnvironment(
        currentFlag.key,
        environment,
        nextConfig
      );
      setFlags((prev) =>
        prev.map((item) => (item.key === updated.key ? updated : item))
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Layout
      activeNav="flags"
      environment={environment}
      onEnvironmentChange={setEnvironment}
    >
      <div className="sb-page-header">
        <div>
          <div style={{ marginBottom: 4 }}>
            <a href="/" className="sb-mono">
              &lt;- All Feature Flags
            </a>
          </div>
          <h1 className="sb-page-title sb-mono">{flagKey || "Loading flag..."}</h1>
          {currentFlag && (
            <p className="sb-page-subtitle">
              {currentFlag.name} — {currentFlag.description}
            </p>
          )}
        </div>
      </div>

      {currentFlag && envConfig ? (
        <>
          <div className="sb-card">
            <div className="sb-card-header">
              <h2 className="sb-card-title">{`Traffic Distribution (${environment})`}</h2>
              <span className="sb-mono" style={{ color: "#59636e" }}>
                {`type: ${currentFlag.valueType}`}
              </span>
            </div>
            <RolloutBar
              rolloutBps={envConfig.rolloutBps}
              variants={currentFlag.variants}
              killSwitch={envConfig.killSwitch}
              enabled={envConfig.enabled}
            />
          </div>

          <div className="sb-grid-2">
            <RuleEditor
              flagKey={currentFlag.key}
              config={envConfig}
              variants={currentFlag.variants}
              availableFlags={flags.map((f) => f.key)}
              saving={saving}
              onSave={handleSave}
            />
            <EvaluationPlayground
              flagKey={currentFlag.key}
              environment={environment}
              flags={flags}
            />
          </div>
        </>
      ) : (
        <div className="sb-card" style={{ color: "#59636e" }}>
          {flagKey ? `Flag '${flagKey}' is loading or unavailable.` : "Select a flag."}
        </div>
      )}
    </Layout>
  );
}
