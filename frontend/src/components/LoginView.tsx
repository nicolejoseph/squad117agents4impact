import React, { useState } from 'react';

interface LoginViewProps {
  currentStaffId: string;
  onLogin: (staffId: string) => void;
}

const DEMO_STAFF_ACCOUNTS = [
  { id: 'legal-aid-117', label: 'Legal Aid Society (Bronx RTC)', shift: 'Morning Shift · Part C' },
  { id: 'bronx-defenders-04', label: 'The Bronx Defenders (Housing Unit)', shift: 'Intake Shift · Room 210' },
  { id: 'court-navigator-12', label: 'NYLAG / Court Navigator', shift: 'Hallway Triage' },
];

export const LoginView: React.FC<LoginViewProps> = ({ currentStaffId, onLogin }) => {
  const [inputStaffId, setInputStaffId] = useState(currentStaffId || 'legal-aid-117');
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = inputStaffId.trim();
    if (!cleaned) {
      setError('Please enter a Staff ID, Badge Number, or username.');
      return;
    }
    setError(null);
    onLogin(cleaned);
  };

  const handleSelectPreset = (id: string) => {
    setInputStaffId(id);
    setError(null);
    onLogin(id);
  };

  return (
    <main className="column-capture" style={{ maxWidth: '580px', marginTop: '64px' }}>
      <div className="eyebrow">Staff & Advocate Portal · NYC Housing Court</div>
      <h1 className="capture-heading" style={{ fontSize: '34px', marginBottom: '8px' }}>
        Housing Intake Sign-In
      </h1>
      <p className="capture-subtitle" style={{ marginBottom: '28px' }}>
        Enter your advocate ID or badge number to begin your intake shift. Your session, active case briefs, and statutory determinations are securely linked to your ID in the audit trail.
      </p>

      <form onSubmit={handleSubmit} className="notes-card" style={{ padding: '24px 28px' }}>
        <label
          htmlFor="staff-id-input"
          style={{
            display: 'block',
            fontSize: '12px',
            fontFamily: 'var(--font-mono)',
            textTransform: 'uppercase',
            letterSpacing: '0.04em',
            color: 'var(--ink-secondary)',
            marginBottom: '8px',
            fontWeight: 600,
          }}
        >
          Staff / Paralegal ID
        </label>
        <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
          <input
            id="staff-id-input"
            type="text"
            value={inputStaffId}
            onChange={(e) => {
              setInputStaffId(e.target.value);
              if (error) setError(null);
            }}
            placeholder="e.g. legal-aid-117"
            autoFocus
            style={{
              flex: 1,
              padding: '12px 14px',
              fontSize: '15px',
              fontFamily: 'var(--font-mono)',
              border: '1px solid var(--border-card)',
              borderRadius: 'var(--radius-sm)',
              background: 'var(--bg-canvas)',
              color: 'var(--ink-primary)',
            }}
          />
          <button
            type="submit"
            className="analyze-btn"
            style={{ padding: '12px 22px', fontSize: '14.5px', whiteSpace: 'nowrap' }}
          >
            Start Shift →
          </button>
        </div>

        {error && (
          <p style={{ color: 'var(--crimson)', fontSize: '13px', marginTop: '10px', marginBottom: 0 }}>
            {error}
          </p>
        )}

        <div style={{ marginTop: '24px', paddingTop: '20px', borderTop: '1px solid var(--border-card)' }}>
          <span
            style={{
              display: 'block',
              fontSize: '11px',
              fontFamily: 'var(--font-mono)',
              textTransform: 'uppercase',
              color: 'var(--ink-muted)',
              marginBottom: '10px',
              letterSpacing: '0.04em',
            }}
          >
            Or select a quick demo shift profile:
          </span>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {DEMO_STAFF_ACCOUNTS.map((acc) => (
              <button
                key={acc.id}
                type="button"
                onClick={() => handleSelectPreset(acc.id)}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  padding: '10px 14px',
                  background: inputStaffId === acc.id ? 'var(--bg-subtle)' : '#ffffff',
                  border: `1px solid ${inputStaffId === acc.id ? 'var(--border-strong)' : 'var(--border-card)'}`,
                  borderRadius: 'var(--radius-sm)',
                  cursor: 'pointer',
                  textAlign: 'left',
                }}
              >
                <div>
                  <div style={{ fontFamily: 'var(--font-mono)', fontSize: '13px', fontWeight: 600 }}>
                    {acc.id}
                  </div>
                  <div style={{ fontSize: '12px', color: 'var(--ink-secondary)' }}>{acc.label}</div>
                </div>
                <span
                  style={{
                    fontSize: '11.5px',
                    color: 'var(--ink-muted)',
                    fontFamily: 'var(--font-mono)',
                  }}
                >
                  {acc.shift}
                </span>
              </button>
            ))}
          </div>
        </div>
      </form>

      <div
        style={{
          marginTop: '24px',
          padding: '14px 18px',
          background: 'var(--bg-callout)',
          borderRadius: 'var(--radius-sm)',
          fontSize: '12.5px',
          color: 'var(--ink-secondary)',
          lineHeight: '1.6',
        }}
      >
        <strong>Session Persistence & Audit Guarantee:</strong> Switching staff accounts or refreshing your browser preserves each advocate&apos;s active case brief and stores complete audit trails for Right-to-Counsel statutory compliance.
      </div>
    </main>
  );
};
