import React, { useEffect, useMemo, useRef, useState } from 'react';

interface CaptureViewProps {
  notes: string;
  isAnalyzing: boolean;
  errorMsg: string | null;
  onChangeNotes: (next: string) => void;
  onAnalyze: () => void;
  onOpenApiModal: () => void;
  hasCustomAgentUrl: boolean;
  tenantName: string;
  tenantAddress: string;
  onChangeTenantName: (val: string) => void;
  onChangeTenantAddress: (val: string) => void;
}

type SpeechLang = 'en-US' | 'es-US';



/**
 * Detects apartment/unit PII identifiers (e.g., "Apt 4B", "Apartment 12C", "Unit 3F", "#4A")
 * without false-positiving on plain English phrases like "outside the unit."
 */
function detectUnitIdentifiers(text: string): string[] {
  const matches: string[] = [];
  const patterns = [
    /\b(?:apt\.?|apartment)\s*#?(?:\d+[a-z0-9-]*|[a-z](?=\b|\s|[.,;!?]))|\bunit\s*(?:#\s*[a-z0-9-]+|\d+[a-z0-9-]*)|(?:^|\s)#[0-9]{1,3}[a-z]?\b/gi,
    /\b(?:Unit|UNIT)\s+[A-Z](?=\b|\s|[.,;!?])/g,
  ];
  for (const unitRegex of patterns) {
    let m: RegExpExecArray | null;
    while ((m = unitRegex.exec(text)) !== null) {
      const token = m[0].trim();
      if (token && !matches.includes(token)) {
        matches.push(token);
      }
    }
  }
  return matches;
}

export const CaptureView: React.FC<CaptureViewProps> = ({
  notes,
  isAnalyzing,
  errorMsg,
  onChangeNotes,
  onAnalyze,
  onOpenApiModal,
  hasCustomAgentUrl,
  tenantName,
  tenantAddress,
  onChangeTenantName,
  onChangeTenantAddress,
}) => {
  const [elapsedSec, setElapsedSec] = useState<number>(0);
  const [activeVoiceLang, setActiveVoiceLang] = useState<SpeechLang | null>(null);
  const [voiceToast, setVoiceToast] = useState<string | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [nameError, setNameError] = useState<boolean>(false);
  const [addressError, setAddressError] = useState<boolean>(false);
  const recognitionRef = useRef<any>(null);
  const notesRef = useRef<string>(notes);

  useEffect(() => {
    notesRef.current = notes;
  }, [notes]);

  const detectedUnits = useMemo(() => detectUnitIdentifiers(notes), [notes]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    return () => {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // ignore cleanup error
        }
      }
    };
  }, []);

  const formatElapsed = (totalSec: number) => {
    const mins = String(Math.floor(totalSec / 60)).padStart(2, '0');
    const secs = String(totalSec % 60).padStart(2, '0');
    return `${mins}:${secs}`;
  };

  const toggleVoice = (lang: SpeechLang) => {
    setVoiceToast(null);
    if (activeVoiceLang === lang && recognitionRef.current) {
      recognitionRef.current.stop();
      setActiveVoiceLang(null);
      return;
    }

    const SpeechRecognitionCtor =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

    if (!SpeechRecognitionCtor) {
      setVoiceToast(
        'Browser Web Speech API is unavailable in this browser. Please use Chrome or type your notes directly.'
      );
      return;
    }

    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
    }

    const recognition = new SpeechRecognitionCtor();
    recognition.lang = lang;
    recognition.continuous = true;
    recognition.interimResults = false;

    recognition.onresult = (event: any) => {
      let transcript = '';
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        if (event.results[i].isFinal) {
          transcript += event.results[i][0].transcript + ' ';
        }
      }
      if (transcript.trim()) {
        const current = notesRef.current.trim();
        const sep = current ? ' ' : '';
        onChangeNotes(`${current}${sep}${transcript.trim()}`);
      }
    };

    recognition.onerror = () => {
      setActiveVoiceLang(null);
      setVoiceToast('Microphone permission denied or interrupted.');
    };

    recognition.onend = () => {
      setActiveVoiceLang(null);
    };

    recognitionRef.current = recognition;
    recognition.start();
    setActiveVoiceLang(lang);
  };

  const triggerAnalysis = () => {
    const missingName = !tenantName.trim();
    const missingAddress = !tenantAddress.trim();

    if (missingName || missingAddress) {
      setValidationError(
        'Tenant Full Name and Subject Premises Address are required before generating the legal case brief. Please complete these fields.'
      );
      setNameError(missingName);
      setAddressError(missingAddress);
      return;
    }

    setValidationError(null);
    setNameError(false);
    setAddressError(false);

    if (notes.trim() && !isAnalyzing) {
      onAnalyze();
    }
  };

  const handleNameChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    onChangeTenantName(val);
    if (val.trim()) {
      setNameError(false);
      setValidationError(null);
    }
  };

  const handleAddressChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    onChangeTenantAddress(val);
    if (val.trim()) {
      setAddressError(false);
      setValidationError(null);
    }
  };

  const handleKeyDown = (
    e: React.KeyboardEvent<HTMLTextAreaElement | HTMLInputElement>
  ) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault();
      if (!isAnalyzing) {
        triggerAnalysis();
      }
    }
  };

  const showNameError = nameError && !tenantName.trim();
  const showAddressError = addressError && !tenantAddress.trim();

  return (
    <main className="column-capture">
      <div className="eyebrow">NEW INTAKE · {formatElapsed(elapsedSec)} ELAPSED</div>

      <h1 className="capture-heading">What did the tenant describe?</h1>
      <p className="capture-subtitle">
        Hazards, hearing date, the address block. The agent corroborates against 311 and matches an
        open stabilization fund.
      </p>

      {/* Tenant & Premises Identification Card */}
      <section className="tenant-identification-card" aria-labelledby="tenant-card-heading">
        <div className="tenant-card-header">
          <div className="tenant-card-title-group">
            <span className="eyebrow" style={{ marginBottom: '2px' }}>
              MANDATORY CASE PARTIES
            </span>
            <h2 id="tenant-card-heading" className="tenant-card-title">
              Tenant & Premises Identification
            </h2>
          </div>
          <span className="tenant-card-meta-pill">
            Required for case brief & handout
          </span>
        </div>

        {validationError && (
          <div className="tenant-validation-banner" role="alert" aria-live="assertive">
            <span className="validation-banner-icon" aria-hidden="true">⚠️</span>
            <span className="validation-banner-text">{validationError}</span>
          </div>
        )}

        <div className="tenant-inputs-grid">
          <div className="tenant-input-group">
            <div className="tenant-input-header">
              <label htmlFor="tenant-name-input" className="tenant-input-label">
                Tenant Full Name (Respondent)
              </label>
              <span className="required-badge" aria-label="Required field">Required</span>
            </div>
            <input
              id="tenant-name-input"
              type="text"
              className={`tenant-text-input ${showNameError ? 'input-error' : ''}`}
              placeholder="e.g. Maria Rodriguez"
              value={tenantName}
              onChange={handleNameChange}
              onKeyDown={handleKeyDown}
              aria-required="true"
              aria-invalid={showNameError}
            />
          </div>

          <div className="tenant-input-group">
            <div className="tenant-input-header">
              <label htmlFor="tenant-address-input" className="tenant-input-label">
                Subject Premises Address
              </label>
              <span className="required-badge" aria-label="Required field">Required</span>
            </div>
            <input
              id="tenant-address-input"
              type="text"
              className={`tenant-text-input ${showAddressError ? 'input-error' : ''}`}
              placeholder="e.g. 149 E 149th St, Apt 4B, Bronx, NY 10451"
              value={tenantAddress}
              onChange={handleAddressChange}
              onKeyDown={handleKeyDown}
              aria-required="true"
              aria-invalid={showAddressError}
            />
          </div>
        </div>
      </section>

      <div className="notes-card">
        <textarea
          className="notes-textarea"
          aria-label="Tenant intake notes (100-block level, no names or apartment numbers)"
          value={notes}
          onChange={(e) => onChangeNotes(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Enter tenant intake notes (e.g. hearing date, Housing Court borough, 100-block address, habitability hazards like no heat, hot water outages, leaks, or mold)..."
        />
        <div className="notes-toolbar">
          <div className="voice-controls">
            <button
              type="button"
              className={`voice-btn ${activeVoiceLang === 'en-US' ? 'active' : ''}`}
              aria-pressed={activeVoiceLang === 'en-US'}
              onClick={() => toggleVoice('en-US')}
              title="Dictate intake notes in English via Web Speech API"
            >
              <span className="voice-dot" aria-hidden="true" />
              {activeVoiceLang === 'en-US' ? 'Listening EN…' : 'Voice EN'}
            </button>
            <button
              type="button"
              className={`voice-btn voice-btn-secondary ${activeVoiceLang === 'es-US' ? 'active' : ''}`}
              aria-pressed={activeVoiceLang === 'es-US'}
              onClick={() => toggleVoice('es-US')}
              title="Dictar notas en español (Web Speech API)"
            >
              {activeVoiceLang === 'es-US' && <span className="voice-dot" aria-hidden="true" />}
              {activeVoiceLang === 'es-US' ? 'Escuchando ES…' : 'Voice ES'}
            </button>
          </div>
          <span className="notes-char-count">{notes.length} chars</span>
        </div>
      </div>

      {detectedUnits.length > 0 && (
        <div className="pii-alert-badge" role="status" aria-live="polite">
          <span className="status-dot amber" aria-hidden="true" />
          <span>
            Unit identifier detected — will be redacted automatically before analysis.
          </span>
          <span className="pii-detected-tokens">{detectedUnits.join(', ')}</span>
        </div>
      )}

      {voiceToast && (
        <div className="inline-voice-toast" role="status" aria-live="polite">
          {voiceToast}
        </div>
      )}

      {errorMsg && (
        <div className="inline-error-banner" role="alert">
          {errorMsg}
        </div>
      )}

      <p className="pii-notice">
        <em>Keep notes at the 100-block level.</em> Tenant names and apartment numbers are treated as
        PII and dropped before storage.
      </p>

      <div className="capture-action-row">
        <span className="invariant-tagline">
          Vector search proposes · deterministic rules decide
        </span>
        <div className="analyze-control-group">
          <kbd className="shortcut-hint" title="Keyboard shortcut to analyze">
            ⌘/Ctrl+Enter
          </kbd>
          <button
            type="button"
            className="analyze-btn"
            disabled={!notes.trim() || isAnalyzing}
            aria-busy={isAnalyzing}
            aria-keyshortcuts="Control+Enter Meta+Enter"
            onClick={triggerAnalysis}
          >
            {isAnalyzing ? (
              <>
                <span className="btn-spinner" aria-hidden="true" />
                <span>Analyzing…</span>
              </>
            ) : (
              <>
                <span>Analyze</span>
                <span aria-hidden="true">→</span>
              </>
            )}
          </button>
        </div>
      </div>

      <footer className="capture-footer">
        <div>
          <strong>New York City</strong> · FIPS 36 · 168 tracts
        </div>
        <div className="capture-footer-right">
          <span>437,111 renter units · 25.2% severe rent burden</span>
          <button
            type="button"
            className={`footer-api-link ${hasCustomAgentUrl ? 'linked' : ''}`}
            onClick={onOpenApiModal}
          >
            {hasCustomAgentUrl ? 'ADK Agent Linked' : 'API & Agent Link'}
          </button>
        </div>
      </footer>
    </main>
  );
};
