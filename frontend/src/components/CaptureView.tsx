import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { IntakePreset } from '../types/contract';

interface CaptureViewProps {
  notes: string;
  selectedPresetId: string | undefined;
  presets: IntakePreset[];
  isAnalyzing: boolean;
  errorMsg: string | null;
  onChangeNotes: (next: string, presetId?: string) => void;
  onAnalyze: () => void;
  onOpenApiModal: () => void;
  hasCustomAgentUrl: boolean;
}

type SpeechLang = 'en-US' | 'es-US';

const EXTRA_BOROUGH_SCENARIOS: Array<{ id: string; label: string; notes: string }> = [
  {
    id: 'manhattan-custom',
    label: 'Manhattan',
    notes:
      'Tuesday 9:30 AM nonpayment hearing, Manhattan Housing Court. Tenant on 1000 Block St Nicholas Ave in Harlem, Manhattan. Building-wide boiler outage overnight and peeling lead-suspect paint on bedroom ceiling. Two children under 6. No prior HP action.',
  },
  {
    id: 'brooklyn-custom',
    label: 'Brooklyn',
    notes:
      'Thursday 9:30 AM nonpayment hearing, Brooklyn Housing Court. Tenant on 300 Block Gates Ave in Bed-Stuy, Brooklyn. Active plumbing leak behind bathroom wall, recurring black mold, and intermittent hot water outage across upper apartments.',
  },
  {
    id: 'queens-custom',
    label: 'Queens',
    notes:
      'Wednesday 9:30 AM nonpayment hearing, Queens Housing Court. Tenant on 100 Block 53-109 63 St in Woodside, Queens. Chronic bathroom wall moisture, black mold spreading to closet, and no hot water in upper apartments for four days.',
  },
];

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
  selectedPresetId,
  presets,
  isAnalyzing,
  errorMsg,
  onChangeNotes,
  onAnalyze,
  onOpenApiModal,
  hasCustomAgentUrl,
}) => {
  const [elapsedSec, setElapsedSec] = useState<number>(34);
  const [activeVoiceLang, setActiveVoiceLang] = useState<SpeechLang | null>(null);
  const [voiceToast, setVoiceToast] = useState<string | null>(null);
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
        'Browser Web Speech API is unavailable in this browser. Use Chrome or type/select a preset below.'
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
        onChangeNotes(`${current}${sep}${transcript.trim()}`, undefined);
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

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && notes.trim() && !isAnalyzing) {
      e.preventDefault();
      onAnalyze();
    }
  };

  return (
    <main className="column-capture">
      <div className="eyebrow">NEW INTAKE · {formatElapsed(elapsedSec)} ELAPSED</div>

      <h1 className="capture-heading">What did the tenant describe?</h1>
      <p className="capture-subtitle">
        Hazards, hearing date, the address block. The agent corroborates against 311 and matches an
        open stabilization fund.
      </p>

      <div className="notes-card">
        <textarea
          className="notes-textarea"
          aria-label="Tenant intake notes (100-block level, no names or apartment numbers)"
          value={notes}
          onChange={(e) => onChangeNotes(e.target.value, undefined)}
          onKeyDown={handleKeyDown}
          placeholder="Example: Monday 9:30 AM nonpayment hearing, Bronx Housing Court. Tenant on 1600 Block Metropolitan Ave in the Bronx. Radiators cold since Thursday..."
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

      <div className="demo-presets-header">
        <div className="eyebrow" style={{ marginBottom: 0 }}>
          DEMO PRESETS
        </div>
        <div className="extra-scenarios-row" aria-label="Additional borough scenarios">
          <span>Try custom:</span>
          {EXTRA_BOROUGH_SCENARIOS.map((item, idx) => (
            <React.Fragment key={item.id}>
              {idx > 0 && <span aria-hidden="true">·</span>}
              <button
                type="button"
                className={`preset-extra-link ${selectedPresetId === item.id ? 'active' : ''}`}
                onClick={() => onChangeNotes(item.notes, item.id)}
              >
                {item.label}
              </button>
            </React.Fragment>
          ))}
        </div>
      </div>

      <div className="presets-grid">
        {presets.slice(0, 2).map((preset) => (
          <button
            key={preset.id}
            type="button"
            className={`preset-cell ${selectedPresetId === preset.id ? 'selected' : ''}`}
            aria-pressed={selectedPresetId === preset.id}
            onClick={() => onChangeNotes(preset.notes, preset.id)}
          >
            <div className="preset-title">{preset.title}</div>
            <div className="preset-sub">{preset.subtitle}</div>
          </button>
        ))}
      </div>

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
            onClick={onAnalyze}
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
