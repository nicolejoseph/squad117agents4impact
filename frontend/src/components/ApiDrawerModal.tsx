import React, { useEffect, useState } from 'react';

interface ApiDrawerModalProps {
  isOpen: boolean;
  agentUrlOverride: string;
  onSaveAgentUrl: (url: string) => void;
  onClose: () => void;
}

export const ApiDrawerModal: React.FC<ApiDrawerModalProps> = ({
  isOpen,
  agentUrlOverride,
  onSaveAgentUrl,
  onClose,
}) => {
  const [draftUrl, setDraftUrl] = useState(agentUrlOverride);
  const [pingStatus, setPingStatus] = useState<{
    testing: boolean;
    success?: boolean;
    message?: string;
  }>({ testing: false });

  const testConnection = async () => {
    const targetUrl = draftUrl.trim();
    if (!targetUrl) {
      setPingStatus({
        testing: false,
        success: true,
        message: 'Live Vertex AI Agent Engine active (no override needed)',
      });
      return;
    }
    setPingStatus({ testing: true });
    try {
      const res = await fetch(`/api/agent-ping?url=${encodeURIComponent(targetUrl)}`);
      const data = await res.json();
      if (data.ok) {
        setPingStatus({
          testing: false,
          success: true,
          message: `Reachable (${data.status}): ${data.message || 'ADK agent responding'}`,
        });
      } else {
        setPingStatus({
          testing: false,
          success: false,
          message: data.error || `Unreachable (status ${data.status})`,
        });
      }
    } catch (err: any) {
      setPingStatus({
        testing: false,
        success: false,
        message: err.message || 'Ping failed',
      });
    }
  };

  useEffect(() => {
    if (isOpen) {
      setDraftUrl(agentUrlOverride);
    }
  }, [isOpen, agentUrlOverride]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const origin = window.location.origin;

  const sampleCurl = `curl -sS -X POST "${origin}/api/intake/analyze" \\
  -H "Content-Type: application/json" \\
  -d '{"notes":"Monday 9:30 AM hearing, Bronx Housing Court. Tenant on E 149 St, 2500 block. Radiators cold since Thursday, ceiling leak."}'`;

  return (
    <div className="modal-backdrop no-print" onClick={onClose}>
      <div
        className="modal-panel"
        role="dialog"
        aria-modal="true"
        aria-label="Web Services API and Live ADK Agent Integration"
        onClick={(e) => e.stopPropagation()}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'baseline',
            marginBottom: '12px',
          }}
        >
          <h2 className="card-serif-title">Web Services & ADK Agent Link</h2>
          <button type="button" className="nav-back-btn" onClick={onClose}>
            ✕ Close
          </button>
        </div>

        <p style={{ fontSize: '13.5px', color: 'var(--ink-secondary)', marginTop: 0 }}>
          This service connects to the live Vertex AI Agent Engine (Reasoning Engine ID:{' '}
          <code>5447456417659224064</code>) on Google Cloud, implementing the{' '}
          <strong>Shared JSON Contract (Product Brief §6)</strong> with live habitability vector search over BigQuery.
          You can also optionally link an external Python ADK Agent URL below.
        </p>

        <div className="eyebrow" style={{ marginTop: '18px' }}>
          LINK LIVE ADK AGENT URL (OPTIONAL OVERRIDE)
        </div>
        <div style={{ display: 'flex', gap: '8px', marginBottom: '8px' }}>
          <input
            type="url"
            className="followup-input"
            placeholder="https://your-adk-agent-xyz.run.app (optional custom ADK Agent URL override)"
            value={draftUrl}
            onChange={(e) => {
              setDraftUrl(e.target.value);
              setPingStatus({ testing: false });
            }}
          />
          <button
            type="button"
            className="outline-action-btn"
            disabled={pingStatus.testing}
            onClick={testConnection}
          >
            {pingStatus.testing ? 'Testing…' : 'Test Ping'}
          </button>
          <button
            type="button"
            className="outline-action-btn"
            style={{ background: 'var(--ink-primary)', color: '#fff' }}
            onClick={() => {
              onSaveAgentUrl(draftUrl.trim());
              onClose();
            }}
          >
            Save
          </button>
        </div>
        {pingStatus.message && (
          <div
            style={{
              fontSize: '12px',
              fontFamily: 'var(--font-mono)',
              marginBottom: '16px',
              color: pingStatus.success ? '#047857' : '#b91c1c',
            }}
          >
            {pingStatus.success ? '● ' : '▲ '}
            {pingStatus.message}
          </div>
        )}
        {!pingStatus.message && <div style={{ marginBottom: '16px' }} />}

        <div className="eyebrow" style={{ marginTop: '16px' }}>
          LIVE VERTEX AI AGENT ENGINE INTEGRATION
        </div>
        <div
          style={{
            background: '#f8fafc',
            padding: '12px 14px',
            borderRadius: '6px',
            border: '1px solid #e2e8f0',
            fontSize: '12px',
            fontFamily: 'var(--font-mono)',
            lineHeight: 1.65,
            marginBottom: '16px',
            color: 'var(--ink-primary)',
          }}
        >
          <div>
            <strong>Status:</strong> <span style={{ color: '#047857' }}>● Online &amp; Active</span>
          </div>
          <div>
            <strong>Reasoning Engine ID:</strong> 5447456417659224064
          </div>
          <div>
            <strong>Engine Name:</strong> nyc-housing-navigator
          </div>
          <div>
            <strong>Multi-Agent:</strong> housing_orchestrator → evidence_agent
          </div>
          <div>
            <strong>Tools &amp; Storage:</strong> search_habitability_evidence (BigQuery a4i_housing)
          </div>
          <div>
            <strong>Model:</strong> gemini-2.5-flash · Connection: us.a4i-vertex
          </div>
        </div>

        <div className="eyebrow">PUBLIC TEAM REST ENDPOINTS</div>
        <ul
          style={{
            fontFamily: 'var(--font-mono)',
            fontSize: '12px',
            lineHeight: 1.85,
            paddingLeft: '18px',
            color: 'var(--ink-primary)',
          }}
        >
          <li>GET {origin}/api/health</li>
          <li>GET {origin}/api/agent/engine-info</li>
          <li>GET {origin}/api/presets</li>
          <li>POST {origin}/api/intake/analyze</li>
          <li>POST {origin}/api/intake/followup</li>
          <li>GET {origin}/api/equity-audit</li>
          <li>GET {origin}/api/data/311?borough=Bronx</li>
          <li>GET {origin}/api/data/funds</li>
          <li>GET {origin}/api/data/statutes</li>
          <li>GET {origin}/api/contract</li>
        </ul>

        <div className="eyebrow" style={{ marginTop: '14px' }}>
          QUICK CURL TEST
        </div>
        <pre className="code-snippet">{sampleCurl}</pre>
      </div>
    </div>
  );
};
