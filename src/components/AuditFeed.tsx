import React from "react";
import { AuditEvent } from "../shared/types";

export interface AuditFeedProps {
  events: AuditEvent[];
}

export const AuditFeed: React.FC<AuditFeedProps> = ({ events }) => {
  if (events.length === 0) {
    return (
      <div className="sb-card" style={{ color: "#59636e" }}>
        No audit events recorded yet.
      </div>
    );
  }

  return (
    <div className="sb-card" style={{ padding: 0, overflow: "hidden" }}>
      <table className="sb-table">
        <thead>
          <tr>
            <th>Timestamp</th>
            <th>Actor</th>
            <th>Action</th>
            <th>Resource</th>
            <th>Field Diffs</th>
          </tr>
        </thead>
        <tbody>
          {events.map((event) => (
            <tr key={event.id}>
              <td className="sb-mono" style={{ whiteSpace: "nowrap" }}>
                {event.createdAt.replace("T", " ").slice(0, 19)}
              </td>
              <td>{event.actor}</td>
              <td>
                <span className="sb-badge sb-badge-slate">{event.action}</span>
              </td>
              <td className="sb-mono">
                {event.resourceKey}
                {event.environment ? ` (${event.environment})` : ""}
              </td>
              <td>
                <div className="sb-diff-list">
                  {event.diffs.slice(0, 6).map((diff, idx) => (
                    <div key={`${event.id}-d-${idx}`} className="sb-diff-item">
                      <strong>{diff.path}</strong>: {JSON.stringify(diff.before)} -&gt;{" "}
                      {JSON.stringify(diff.after)}
                    </div>
                  ))}
                  {event.diffs.length > 6 && (
                    <div className="sb-mono" style={{ color: "#59636e" }}>
                      +{event.diffs.length - 6} more fields
                    </div>
                  )}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};
