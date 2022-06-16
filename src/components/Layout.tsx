import React from "react";
import clsx from "clsx";
import { ENVIRONMENTS, EnvironmentName } from "../shared/types";

export interface LayoutProps {
  activeNav: "flags" | "experiments" | "audit";
  environment: EnvironmentName;
  onEnvironmentChange: (env: EnvironmentName) => void;
  streamStatus?: "live" | "connecting" | "offline";
  children?: React.ReactNode;
}

export const Layout: React.FC<LayoutProps> = ({
  activeNav,
  environment,
  onEnvironmentChange,
  streamStatus = "live",
  children
}) => {
  return (
    <div className="sb-shell">
      <header className="sb-header">
        <div className="sb-brand-group">
          <a href="/" className="sb-brand">
            <svg
              className="sb-brand-toggle"
              width="28"
              height="16"
              viewBox="0 0 28 16"
              aria-hidden="true"
            >
              <rect x="0" y="0" width="28" height="16" rx="8" fill="#0969da" />
              <circle cx="20" cy="8" r="5" fill="#ffffff" />
            </svg>
            <span className="sb-brand-name">switchboard</span>
            <span className="sb-brand-version">v1</span>
          </a>
          <nav className="sb-nav" aria-label="Primary">
            <a
              href="/"
              className={clsx(
                "sb-nav-link",
                activeNav === "flags" && "sb-nav-link-active"
              )}
            >
              Feature Flags
            </a>
            <a
              href="/experiments"
              className={clsx(
                "sb-nav-link",
                activeNav === "experiments" && "sb-nav-link-active"
              )}
            >
              Experiments
            </a>
            <a
              href="/audit"
              className={clsx(
                "sb-nav-link",
                activeNav === "audit" && "sb-nav-link-active"
              )}
            >
              Audit Log
            </a>
          </nav>
        </div>

        <div className="sb-header-controls">
          <label htmlFor="env-selector" className="sb-label">
            Environment
          </label>
          <select
            id="env-selector"
            aria-label="Environment selector"
            className="sb-env-select"
            value={environment}
            onChange={(e) => onEnvironmentChange(e.target.value as EnvironmentName)}
          >
            {ENVIRONMENTS.map((env) => (
              <option key={env} value={env}>
                {env}
              </option>
            ))}
          </select>
          <span className="sb-stream-pill" title="SSE Ruleset Stream">
            <span
              className={clsx(
                "sb-stream-dot",
                streamStatus !== "live" && "sb-stream-dot-offline"
              )}
            />
            <span>{streamStatus === "live" ? "SSE Live" : streamStatus}</span>
          </span>
        </div>
      </header>
      <main className="sb-main">{children}</main>
    </div>
  );
};
