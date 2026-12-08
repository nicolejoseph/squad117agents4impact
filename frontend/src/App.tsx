import React, { useEffect, useRef, useState } from 'react';
import { ApiDrawerModal } from './components/ApiDrawerModal';
import { CaptureView } from './components/CaptureView';
import { CaseBriefView } from './components/CaseBriefView';
import { EquityAuditView } from './components/EquityAuditView';
import { LoginView } from './components/LoginView';
import { TenantPrintoutView } from './components/TenantPrintoutView';
import type { IntakeAnalysisResponse, IntakePreset } from './types/contract';
import { normalizeAnalysisResponse } from './utils/normalizeContract';

type ScreenMode = 'LOGIN' | 'CAPTURE' | 'OUTPUT' | 'EQUITY_AUDIT';
type OutputTab = 'BRIEF' | 'PRINTOUT';

const DEFAULT_PRESETS: IntakePreset[] = [
  {
    id: 'bronx-corroborated',
    title: 'Heat / leak + Monday court',
    subtitle: '1600 Block Metropolitan Ave · corroborated',
    borough: 'Bronx',
    expected_status: 'CORROBORATED',
    notes:
      'Monday 9:30 AM nonpayment hearing, Bronx Housing Court. Tenant on 1600 Block Metropolitan Ave in the Bronx. Radiators cold since Thursday — super said boiler is being looked at. Water stain on bedroom ceiling from upstairs leak and mold forming near window. Two kids under 10. Spanish-speaking household, interpreter present. No prior HP action.',
  },
  {
    id: 'bronx-silent',
    title: 'Silent block · severe mold',
    subtitle: 'Bronx tract 36005019700 · fallback path',
    borough: 'Bronx',
    expected_status: 'SILENT_BLOCK_FALLBACK',
    notes:
      'Friday 10:00 AM nonpayment hearing, Bronx Housing Court. Tenant in Bronx tract 36005019700. Severe mold across bathroom ceiling and bedroom wall, damp drywall, two months rent arrears. Family of four, household below 50% AMI. No open 311 complaint on the block — prior building complaint was closed earlier this year.',
  },
];

function getBrowserSessionId(): string {
  try {
    let id = window.localStorage.getItem('rtc_browser_session_id');
    if (!id) {
      id = 'sess_' + Math.random().toString(36).slice(2, 8) + '_' + Date.now().toString(36).slice(-4);
      window.localStorage.setItem('rtc_browser_session_id', id);
    }
    return id;
  } catch {
    return 'sess_' + Math.random().toString(36).slice(2, 8);
  }
}

export const App: React.FC = () => {
  const [screen, setScreen] = useState<ScreenMode>(() => {
    try {
      const isSessionActive = window.sessionStorage.getItem('rtc_logged_in');
      return isSessionActive ? 'CAPTURE' : 'LOGIN';
    } catch {
      return 'LOGIN';
    }
  });
  const [previousScreen, setPreviousScreen] = useState<'CAPTURE' | 'OUTPUT'>('CAPTURE');
  const [activeTab, setActiveTab] = useState<OutputTab>('BRIEF');
  const [printoutLang, setPrintoutLang] = useState<'EN' | 'ES'>('EN');

  const [presets, setPresets] = useState<IntakePreset[]>(DEFAULT_PRESETS);
  const [notes, setNotes] = useState<string>(DEFAULT_PRESETS[0].notes);
  const [selectedPresetId, setSelectedPresetId] = useState<string | undefined>(
    DEFAULT_PRESETS[0].id
  );
  const hasEditedNotesRef = useRef<boolean>(false);
  const selectedPresetIdRef = useRef<string | undefined>(DEFAULT_PRESETS[0].id);

  useEffect(() => {
    selectedPresetIdRef.current = selectedPresetId;
  }, [selectedPresetId]);

  const [analysis, setAnalysis] = useState<IntakeAnalysisResponse | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [shiftCasesCount, setShiftCasesCount] = useState<number>(11);

  const [isApiModalOpen, setIsApiModalOpen] = useState<boolean>(false);
  const [sessionId] = useState<string>(getBrowserSessionId);
  const [staffId, setStaffId] = useState<string>(() => {
    try {
      return window.localStorage.getItem('rtc_staff_id') || 'legal-aid-117';
    } catch {
      return 'legal-aid-117';
    }
  });
  const [agentUrlOverride, setAgentUrlOverride] = useState<string>(() => {
    try {
      return window.localStorage.getItem('rtc_agent_url_override') || '';
    } catch {
      return '';
    }
  });

  const handleStaffIdChange = (nextStaffId: string) => {
    const cleaned = nextStaffId.trim() || 'legal-aid-117';
    setStaffId(cleaned);
    try {
      window.localStorage.setItem('rtc_staff_id', cleaned);
    } catch {
      // ignore storage error
    }
  };

  useEffect(() => {
    // Attempt to restore last active session for this staff member + browser session upon refresh
    if (staffId && sessionId) {
      fetch(`/api/staff/session?staff_id=${encodeURIComponent(staffId)}&session_id=${encodeURIComponent(sessionId)}`)
        .then((r) => r.json())
        .then((json) => {
          if (json?.ok && json.session?.active_case) {
            const restored = normalizeAnalysisResponse(json.session.active_case);
            setAnalysis(restored);
            setScreen('OUTPUT');
          }
        })
        .catch(() => {
          // ignore session restore errors
        });
    }

    fetch('/api/presets')
      .then((r) => r.json())
      .then((json) => {
        if (Array.isArray(json.presets) && json.presets.length > 0) {
          setPresets(json.presets);
          if (
            selectedPresetIdRef.current === DEFAULT_PRESETS[0].id &&
            !hasEditedNotesRef.current
          ) {
            setNotes(json.presets[0].notes);
            setSelectedPresetId(json.presets[0].id);
          }
        }
      })
      .catch(() => {
        // fallback to DEFAULT_PRESETS
      });
  }, [staffId]);

  const handleSaveAgentUrl = (nextUrl: string) => {
    setAgentUrlOverride(nextUrl);
    try {
      if (nextUrl) {
        window.localStorage.setItem('rtc_agent_url_override', nextUrl);
      } else {
        window.localStorage.removeItem('rtc_agent_url_override');
      }
    } catch {
      // ignore storage error
    }
  };

  const handleNewIntake = () => {
    fetch('/api/staff/session/reset', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ staff_id: staffId, session_id: sessionId }),
    }).catch(() => {});
    setAnalysis(null);
    setScreen('CAPTURE');
  };

  const handleLogin = (newStaffId: string) => {
    handleStaffIdChange(newStaffId);
    try {
      window.sessionStorage.setItem('rtc_logged_in', 'true');
    } catch {
      // ignore
    }
    fetch(`/api/staff/session?staff_id=${encodeURIComponent(newStaffId)}&session_id=${encodeURIComponent(sessionId)}`)
      .then((r) => r.json())
      .then((json) => {
        if (json?.ok && json.session?.active_case) {
          const restored = normalizeAnalysisResponse(json.session.active_case);
          setAnalysis(restored);
          setScreen('OUTPUT');
        } else {
          setAnalysis(null);
          setScreen('CAPTURE');
        }
      })
      .catch(() => {
        setScreen('CAPTURE');
      });
  };

  const handleLogout = () => {
    try {
      window.sessionStorage.removeItem('rtc_logged_in');
    } catch {
      // ignore
    }
    setScreen('LOGIN');
  };

  const runAnalysis = async (customNotes: string, presetId?: string) => {
    hasEditedNotesRef.current = true;
    setIsAnalyzing(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/intake/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          notes: customNotes,
          preset_id: presetId,
          agent_url_override: agentUrlOverride || undefined,
          staff_id: staffId,
          session_id: sessionId,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || `HTTP ${res.status}`);
      }
      const normalized = normalizeAnalysisResponse(json);
      setAnalysis(normalized);
      setActiveTab('BRIEF');
      setPrintoutLang('EN');
      setScreen('OUTPUT');
      setShiftCasesCount((c) => c + 1);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Analysis request failed.');
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleJumpOppositeCase = () => {
    const targetPreset =
      analysis?.case_status === 'CORROBORATED'
        ? presets.find((p) => p.expected_status === 'SILENT_BLOCK_FALLBACK') || presets[1]
        : presets.find((p) => p.expected_status === 'CORROBORATED') || presets[0];

    if (targetPreset) {
      setNotes(targetPreset.notes);
      setSelectedPresetId(targetPreset.id);
      runAnalysis(targetPreset.notes, targetPreset.id);
    }
  };

  const openEquityAudit = () => {
    if (screen !== 'EQUITY_AUDIT') {
      setPreviousScreen(screen);
      setScreen('EQUITY_AUDIT');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  return (
    <div className="app-shell">
      {/* Top Navigation Bar matching all 5 screens of UI Design PDF */}
      <header className="top-nav no-print">
        {screen === 'LOGIN' && (
          <>
            <div className="brand-group">
              <span className="brand-title">Stabilization Navigator</span>
              <span className="brand-meta">v0.4 · nyc</span>
            </div>
            <div className="top-nav-right">
              <span className="brand-meta">Advocate Portal</span>
            </div>
          </>
        )}

        {screen === 'CAPTURE' && (
          <>
            <div className="brand-group">
              <span className="brand-title">Stabilization Navigator</span>
              <span className="brand-meta">v0.4 · nyc</span>
            </div>
            <div className="top-nav-right">
              <div className="staff-badge" title="Active advocate ID tracked in session & audit trail">
                <span className="staff-badge-label">Staff</span>
                <span className="staff-badge-name">{staffId}</span>
                <button
                  type="button"
                  className="staff-switch-btn"
                  onClick={handleLogout}
                  title="Switch advocate or change badge ID"
                >
                  switch
                </button>
              </div>
              <span>Shift · {shiftCasesCount} cases · 4 awaiting attorney</span>
              <button type="button" className="equity-link-btn" onClick={openEquityAudit}>
                Equity audit
              </button>
            </div>
          </>
        )}

        {screen === 'OUTPUT' && analysis && (
          <>
            <div className="brand-group">
              <button
                type="button"
                className="nav-back-btn"
                onClick={handleNewIntake}
              >
                ← New intake
              </button>
              <span style={{ color: 'var(--ink-muted)' }} aria-hidden="true">
                ·
              </span>
              <span className="case-badge-mono">{analysis.case_id}</span>
            </div>
            <div className="top-nav-right">
              <div className="staff-badge" title="Active advocate ID tracked in session & audit trail">
                <span className="staff-badge-label">Staff</span>
                <span className="staff-badge-name">{staffId}</span>
                <button
                  type="button"
                  className="staff-switch-btn"
                  onClick={handleLogout}
                  title="Switch advocate or change badge ID"
                >
                  switch
                </button>
              </div>
              <span
                className={`source-mode-pill ${
                  analysis.source_mode === 'LIVE_VERTEX_AGENT_ENGINE'
                    ? 'live'
                    : analysis.source_mode === 'LIVE_ADK_AGENT'
                    ? 'live'
                    : 'demo'
                }`}
                title={
                  analysis.source_mode === 'LIVE_VERTEX_AGENT_ENGINE'
                    ? `Live Vertex AI Reasoning Engine: ${analysis.reasoning_engine_id || '5447456417659224064'}`
                    : undefined
                }
              >
                <span
                  className={`status-dot ${
                    analysis.source_mode === 'LIVE_VERTEX_AGENT_ENGINE' ||
                    analysis.source_mode === 'LIVE_ADK_AGENT'
                      ? 'emerald'
                      : 'neutral'
                  }`}
                  aria-hidden="true"
                />
                {analysis.source_mode === 'LIVE_VERTEX_AGENT_ENGINE'
                  ? 'Live Vertex Agent Engine'
                  : analysis.source_mode === 'LIVE_ADK_AGENT'
                  ? 'Live ADK Agent'
                  : 'Demo Engine'}
              </span>
              {activeTab === 'BRIEF' && <span>Analyzed in {analysis.analyzed_seconds}s</span>}
              <button type="button" className="equity-link-btn" onClick={openEquityAudit}>
                Equity audit
              </button>
            </div>
          </>
        )}

        {screen === 'EQUITY_AUDIT' && (
          <>
            <div className="brand-group">
              <button
                type="button"
                className="nav-back-btn"
                onClick={() => setScreen(previousScreen)}
              >
                ← Back to {previousScreen === 'OUTPUT' ? 'case brief' : 'intake'}
              </button>
              <span style={{ color: 'var(--ink-muted)' }}>·</span>
              <span style={{ fontWeight: 500, fontSize: '14px' }}>Equity audit</span>
            </div>
            <div className="top-nav-right">
              <span className="brand-meta">Isolated · never enters scoring</span>
            </div>
          </>
        )}
      </header>

      {/* Screen 0: Login */}
      {screen === 'LOGIN' && (
        <LoginView
          currentStaffId={staffId}
          onLogin={handleLogin}
        />
      )}

      {/* Screen 1: Capture */}
      {screen === 'CAPTURE' && (
        <CaptureView
          notes={notes}
          selectedPresetId={selectedPresetId}
          presets={presets}
          isAnalyzing={isAnalyzing}
          errorMsg={errorMsg}
          onChangeNotes={(next, presetId) => {
            hasEditedNotesRef.current = true;
            setNotes(next);
            setSelectedPresetId(presetId);
          }}
          onAnalyze={() => runAnalysis(notes, selectedPresetId)}
          onOpenApiModal={() => setIsApiModalOpen(true)}
          hasCustomAgentUrl={Boolean(agentUrlOverride)}
        />
      )}

      {/* Screens 2, 3 & 4: Actionable Outputs */}
      {screen === 'OUTPUT' && analysis && (
        <main className="column-output">
          <div className="tabs-bar no-print">
            <div className="tabs-left" role="tablist" aria-label="Case outputs">
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'BRIEF'}
                className={`tab-btn ${activeTab === 'BRIEF' ? 'active' : ''}`}
                onClick={() => setActiveTab('BRIEF')}
              >
                <strong>Case brief</strong>{' '}
                <span className="tab-role-hint">· for attorney</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'PRINTOUT'}
                className={`tab-btn ${activeTab === 'PRINTOUT' ? 'active' : ''}`}
                onClick={() => setActiveTab('PRINTOUT')}
              >
                <strong>Tenant printout</strong>{' '}
                {activeTab === 'PRINTOUT' && (
                  <span className="tab-role-hint">· for the tenant</span>
                )}
              </button>
            </div>

            {activeTab === 'BRIEF' && (
              <button
                type="button"
                className="jump-case-btn"
                disabled={isAnalyzing}
                onClick={handleJumpOppositeCase}
              >
                {isAnalyzing
                  ? 'Switching case…'
                  : analysis.case_status === 'CORROBORATED'
                    ? 'Jump to silent-block case →'
                    : '← back to corroborated case'}
              </button>
            )}
          </div>

          {activeTab === 'BRIEF' ? (
            <CaseBriefView
              data={analysis}
              agentUrlOverride={agentUrlOverride}
              staffId={staffId}
              sessionId={sessionId}
              onSwitchToSpanishPrintout={() => {
                setPrintoutLang('ES');
                setActiveTab('PRINTOUT');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
            />
          ) : (
            <TenantPrintoutView
              data={analysis}
              lang={printoutLang}
              onChangeLang={setPrintoutLang}
            />
          )}
        </main>
      )}

      {/* Screen 5: Isolated Post-Output Equity Audit */}
      {screen === 'EQUITY_AUDIT' && <EquityAuditView />}

      <ApiDrawerModal
        isOpen={isApiModalOpen}
        agentUrlOverride={agentUrlOverride}
        onSaveAgentUrl={handleSaveAgentUrl}
        onClose={() => setIsApiModalOpen(false)}
      />
    </div>
  );
};
