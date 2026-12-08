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
          This service currently serves deterministic NYC demo data implementing{' '}
          <strong>Shared JSON Contract (Product Brief §6)</strong>. When your Python ADK Agent is
          ready, link it below (or set <code>AGENT_BACKEND_URL</code> on Cloud Run).
        </p>

        <div className="eyebrow" style={{ marginTop: '18px' }}>
          LINK LIVE ADK AGENT URL (OPTIONAL OVERRIDE)
        </div>
        <div style={{ display: 'flex', gap: '8px', marginBottom: '18px' }}>
          <input
            type="url"
            className="followup-input"
            placeholder="https://your-adk-agent-xyz.run.app (leave blank for built-in Demo Web Service)"
            value={draftUrl}
            onChange={(e) => setDraftUrl(e.target.value)}
          />
          <button
            type="button"
            className="outline-action-btn"
            onClick={() => {
              onSaveAgentUrl(draftUrl.trim());
              onClose();
            }}
          >
            Save
          </button>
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
