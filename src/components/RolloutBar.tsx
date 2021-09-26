import React from "react";
import { FlagVariant } from "../shared/types";
import { formatBps } from "../lib/api";

const PALETTE = ["#0969da", "#1a7f37", "#bf8700", "#8250df", "#cf222e"];

export interface RolloutBarProps {
  rolloutBps: number;
  variants: FlagVariant[];
  killSwitch?: boolean;
  enabled?: boolean;
}

export const RolloutBar: React.FC<RolloutBarProps> = ({
  rolloutBps,
  variants,
  killSwitch = false,
  enabled = true
}) => {
  if (killSwitch || !enabled) {
    return (
      <div>
        <div className="sb-rollout-track" aria-label="Rollout disabled">
          <div
            className="sb-rollout-seg"
            style={{ width: "100%", background: "#cf222e" }}
          />
        </div>
        <div className="sb-mono" style={{ marginTop: 6, color: "#cf222e" }}>
          {killSwitch ? "Kill-switch active (0% traffic)" : "Environment disabled"}
        </div>
      </div>
    );
  }

  const weighted = variants.filter((v) => v.weightBps > 0);
  const totalWeight = weighted.reduce((acc, v) => acc + v.weightBps, 0) || 10000;

  return (
    <div>
      <div className="sb-rollout-track" aria-label={`Rollout ${formatBps(rolloutBps)}`}>
        {weighted.length > 1 ? (
          weighted.map((variant, idx) => {
            const pct = ((rolloutBps / 10000) * (variant.weightBps / totalWeight)) * 100;
            return (
              <div
                key={variant.key}
                className="sb-rollout-seg"
                style={{
                  width: `${pct.toFixed(2)}%`,
                  background: PALETTE[idx % PALETTE.length]
                }}
                title={`${variant.key}: ${formatBps(variant.weightBps)}`}
              />
            );
          })
        ) : (
          <div
            className="sb-rollout-seg"
            style={{
              width: `${(rolloutBps / 100).toFixed(2)}%`,
              background: "#0969da"
            }}
          />
        )}
      </div>
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          gap: 12,
          marginTop: 6,
          fontSize: 12,
          color: "#59636e"
        }}
      >
        <span className="sb-mono">Traffic: {formatBps(rolloutBps)}</span>
        {weighted.length > 1 &&
          weighted.map((variant, idx) => (
            <span key={variant.key} className="sb-mono">
              <span
                style={{
                  display: "inline-block",
                  width: 8,
                  height: 8,
                  borderRadius: 2,
                  background: PALETTE[idx % PALETTE.length],
                  marginRight: 5
                }}
              />
              {variant.key} ({formatBps(variant.weightBps)})
            </span>
          ))}
      </div>
    </div>
  );
};
