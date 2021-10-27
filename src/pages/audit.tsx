import React, { useEffect, useState } from "react";
import { AuditFeed } from "../components/AuditFeed";
import { Layout } from "../components/Layout";
import { fetchAuditEvents } from "../lib/api";
import { AuditEvent, EnvironmentName } from "../shared/types";

export interface AuditPageProps {
  initialEvents?: AuditEvent[];
  initialEnvironment?: EnvironmentName;
}

export default function AuditPage({
  initialEvents = [],
  initialEnvironment = "production"
}: AuditPageProps) {
  const [environment, setEnvironment] = useState<EnvironmentName>(initialEnvironment);
  const [events, setEvents] = useState<AuditEvent[]>(initialEvents);
  const [resourceFilter, setResourceFilter] = useState("");

  useEffect(() => {
    if (initialEvents.length === 0) {
      fetchAuditEvents().then(setEvents).catch(() => {});
    }
  }, [initialEvents.length]);

  const filtered = resourceFilter.trim()
    ? events.filter((ev) =>
        ev.resourceKey.toLowerCase().includes(resourceFilter.trim().toLowerCase())
      )
    : events;

  return (
    <Layout
      activeNav="audit"
      environment={environment}
      onEnvironmentChange={setEnvironment}
    >
      <div className="sb-page-header">
        <div>
          <h1 className="sb-page-title">Immutable Audit Trail</h1>
          <p className="sb-page-subtitle">
            Structured before/after JSON field diffs across all flag, rule, and key mutations.
          </p>
        </div>
      </div>

      <div className="sb-card" style={{ padding: 12 }}>
        <input
          className="sb-input"
          aria-label="Filter audit events"
          placeholder="Filter by resource key (e.g. checkout-one-click)..."
          value={resourceFilter}
          onChange={(e) => setResourceFilter(e.target.value)}
        />
      </div>

      <AuditFeed events={filtered} />
    </Layout>
  );
}
