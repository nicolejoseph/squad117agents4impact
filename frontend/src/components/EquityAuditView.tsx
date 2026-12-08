import React, { useEffect, useState } from 'react';
import type { EquityAuditResponse } from '../types/contract';

export const EquityAuditView: React.FC = () => {
  const [audit, setAudit] = useState<EquityAuditResponse | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [retryToken, setRetryToken] = useState<number>(0);

  useEffect(() => {
    const controller = new AbortController();
    setIsLoading(true);
    setErrorMsg(null);

    fetch('/api/equity-audit', { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) {
          let detail = `HTTP ${res.status}`;
          try {
            const errJson = await res.json();
            if (errJson?.error) detail = errJson.error;
          } catch {
            // keep status text
          }
          throw new Error(detail);
        }
        return res.json() as Promise<EquityAuditResponse>;
      })
      .then((json) => {
        if (!json || !Array.isArray(json.rows)) {
          throw new Error('Unexpected equity audit response payload.');
        }
        setAudit(json);
      })
      .catch((err) => {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setErrorMsg(
          err instanceof Error
            ? err.message
            : 'Unable to load the isolated equity audit dataset.'
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      });

    return () => controller.abort();
  }, [retryToken]);

  if (isLoading) {
    return (
      <main className="column-output" aria-busy="true">
        <div className="eyebrow">EQUITY IMPACT AUDIT · NYC 2026</div>
        <div className="section-card audit-status-card">
          <div className="audit-loading-row">
            <span className="btn-spinner dark" aria-hidden="true" />
            <span>Loading isolated post-output equity audit…</span>
          </div>
        </div>
      </main>
    );
  }

  if (errorMsg || !audit) {
    return (
      <main className="column-output">
        <div className="eyebrow">EQUITY IMPACT AUDIT · NYC 2026</div>
        <section className="section-card audit-error-card" role="alert">
          <div className="group-heading" style={{ marginBottom: '6px' }}>
            <span className="status-dot crimson" aria-hidden="true" />
            <strong>Unable to load equity audit</strong>
          </div>
          <p className="audit-error-copy">
            {errorMsg || 'The /api/equity-audit endpoint did not return a valid report.'} This view
            is isolated from live intake scoring — retry when the service is reachable.
          </p>
          <button
            type="button"
            className="outline-action-btn"
            onClick={() => setRetryToken((c) => c + 1)}
          >
            Retry audit request
          </button>
        </section>
      </main>
    );
  }

  return (
    <main className="column-output">
      <div className="eyebrow">EQUITY IMPACT AUDIT · NYC 2026</div>

      <section className="audit-hero">
        <div className="audit-giant-num">
          {audit.headline_skipped_households.toLocaleString()}
        </div>
        <div className="audit-hero-copy">
          <h1 className="audit-hero-title">
            severely rent-burdened NYC households would be skipped by a 311-only eligibility rule.
          </h1>
          <p className="audit-hero-sub">
            Across {audit.total_tracts} tracts · the silent-block fallback brings them back in
            without weakening the habitability defense for the{' '}
            {audit.confirmed_by_311_households.toLocaleString()} households a 311 record confirms.
          </p>
        </div>
      </section>

      <div className="eyebrow">METHODOLOGY · ELIGIBILITY SIMULATION</div>
      <div className="audit-table-card">
        <div className="table-scroll-wrap">
          <table className="audit-table">
            <thead>
              <tr>
                <th aria-label="Borough"></th>
                <th>SEVERE BURDEN</th>
                <th>311-ONLY RULE</th>
                <th>WITH FALLBACK</th>
              </tr>
            </thead>
            <tbody>
              {audit.rows.map((row) => (
                <tr key={row.borough} className={row.is_total ? 'total-row' : ''}>
                  <td>
                    <div className="audit-borough-name">{row.borough}</div>
                    <div className="audit-tracts-sub">{row.tracts} tracts</div>
                  </td>
                  <td>{row.severe_burden_households.toLocaleString()}</td>
                  <td className="audit-num-crimson">
                    {row.reached_311_only.toLocaleString()}
                    {!row.is_total ? ' reached' : ''}
                  </td>
                  <td className="audit-num-emerald">
                    {row.reached_with_fallback.toLocaleString()}
                    {!row.is_total ? ' reached' : ''}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <p className="audit-footnote">
        Severe burden: households paying 50%+ of income on rent, per ACS 5-yr B25070. Reached:
        households eligible for at least one matched fund given active residential 311 complaints on
        their 100-block as of {audit.as_of_date}.
      </p>

      <section className="section-card">
        <div className="eyebrow" style={{ marginBottom: '6px' }}>
          DATA PROVENANCE
        </div>
        <div className="provenance-grid">
          {audit.provenance.map((item) => (
            <div key={item.title}>
              <div className="audit-provenance-title">
                <span className={`status-dot ${item.color}`} aria-hidden="true" />
                {item.title}
              </div>
              <div className="audit-provenance-desc">{item.description}</div>
            </div>
          ))}
        </div>
      </section>

      <div className="boundary-banner audit-isolation-banner">
        <p className="boundary-text" style={{ margin: 0 }}>
          {audit.isolation_statement}
        </p>
      </div>
    </main>
  );
};
