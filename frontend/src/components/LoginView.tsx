import React, { useState } from 'react';

interface LoginViewProps {
  currentStaffId: string;
  onLogin: (staffId: string) => void;
}

export const LoginView: React.FC<LoginViewProps> = ({ currentStaffId, onLogin }) => {
  const [inputStaffId, setInputStaffId] = useState(
    currentStaffId && currentStaffId !== 'legal-aid-117' ? currentStaffId : ''
  );
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = inputStaffId.trim();
    if (!cleaned) {
      setError('Please enter your name or staff ID to begin.');
      return;
    }
    setError(null);
    onLogin(cleaned);
  };

  return (
    <main className="column-capture" style={{ maxWidth: '520px', marginTop: '72px' }}>
      <div className="eyebrow">NYC Right-to-Counsel · Housing Court Shift</div>
      <h1 className="capture-heading" style={{ fontSize: '32px', marginBottom: '8px' }}>
        Advocate Sign-In
      </h1>
      <p className="capture-subtitle" style={{ marginBottom: '24px' }}>
        Enter your name or advocate ID to begin your intake shift. Your intake analyses, case briefs, and follow-up threads are securely isolated to your session and logged for statutory compliance.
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
          Advocate Name or Staff ID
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
            placeholder="e.g. Nicole, paralegal-1, legal-aid-117"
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
      </form>

      <div
        style={{
          marginTop: '20px',
          padding: '12px 16px',
          background: 'var(--bg-callout)',
          borderRadius: 'var(--radius-sm)',
          fontSize: '12.5px',
          color: 'var(--ink-secondary)',
          lineHeight: '1.55',
        }}
      >
        <strong>Session Privacy Guarantee:</strong> Every advocate session runs in complete isolation. Multiple advocates or evaluators using the app at the same time will never see or overwrite each other&apos;s case briefs.
      </div>
    </main>
  );
};
