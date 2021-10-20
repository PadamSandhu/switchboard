import React, { useEffect, useState } from "react";
import { Layout } from "../components/Layout";
import { RolloutBar } from "../components/RolloutBar";
import { fetchExperiments, formatBps } from "../lib/api";
import { EnvironmentName, Experiment } from "../shared/types";

export interface ExperimentsPageProps {
  initialExperiments?: Experiment[];
  initialEnvironment?: EnvironmentName;
}

export default function ExperimentsPage({
  initialExperiments = [],
  initialEnvironment = "production"
}: ExperimentsPageProps) {
  const [environment, setEnvironment] = useState<EnvironmentName>(initialEnvironment);
  const [experiments, setExperiments] = useState<Experiment[]>(initialExperiments);

  useEffect(() => {
    if (initialExperiments.length === 0) {
      fetchExperiments(environment).then(setExperiments).catch(() => {});
    }
  }, [environment, initialExperiments.length]);

  const visible = experiments.filter((exp) => exp.environment === environment);

  return (
    <Layout
      activeNav="experiments"
      environment={environment}
      onEnvironmentChange={setEnvironment}
    >
      <div className="sb-page-header">
        <div>
          <h1 className="sb-page-title">A/B/n Experiments</h1>
          <p className="sb-page-subtitle">
            Deterministic multivariate traffic splits backed by MurmurHash3 cohort salts.
          </p>
        </div>
      </div>

      {visible.map((exp) => (
        <section key={exp.id} className="sb-card">
          <div className="sb-card-header">
            <div>
              <h2 className="sb-card-title">{exp.name}</h2>
              <div className="sb-mono" style={{ color: "#59636e", marginTop: 2 }}>
                {exp.key} | flag:{" "}
                <a href={`/flags/${encodeURIComponent(exp.flagKey)}`}>{exp.flagKey}</a>
              </div>
            </div>
            <span
              className={`sb-badge ${
                exp.status === "running" ? "sb-badge-green" : "sb-badge-slate"
              }`}
            >
              {exp.status} ({formatBps(exp.trafficBps)})
            </span>
          </div>

          <p style={{ marginTop: 0, color: "#59636e" }}>{exp.hypothesis}</p>

          <RolloutBar
            rolloutBps={exp.trafficBps}
            variants={exp.allocations.map((alloc) => ({
              key: alloc.variantKey,
              value: alloc.variantKey,
              weightBps: alloc.weightBps
            }))}
          />
        </section>
      ))}

      {visible.length === 0 && (
        <div className="sb-card" style={{ color: "#59636e" }}>
          No experiments active in {environment}.
        </div>
      )}
    </Layout>
  );
}
