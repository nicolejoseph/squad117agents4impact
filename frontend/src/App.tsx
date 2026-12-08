import React, { useEffect, useState } from 'react';
import { ApiDrawerModal } from './components/ApiDrawerModal';
import { CaptureView } from './components/CaptureView';
import { CaseBriefView } from './components/CaseBriefView';
import { EquityAuditView } from './components/EquityAuditView';
import { TenantPrintoutView } from './components/TenantPrintoutView';
import type { IntakeAnalysisResponse, IntakePreset } from './types/contract';
import { normalizeAnalysisResponse } from './utils/normalizeContract';

type ScreenMode = 'CAPTURE' | 'OUTPUT' | 'EQUITY_AUDIT';
type OutputTab = 'BRIEF' | 'PRINTOUT';

const DEFAULT_PRESETS: IntakePreset[] = [
  {
    id: 'bronx-corroborated',
    title: 'Heat / mold + Monday court',
    subtitle: 'E 149 St · corroborated on 100-block',
    borough: 'Bronx',
    expected_status: 'CORROBORATED',
    notes:
      'Monday 9:30 AM nonpayment hearing, Bronx Housing Court. Tenant on E 149 St, 2500 block. Radiators cold since Thursday — super said boiler is being looked at. Water stain on bedroom ceiling from upstairs leak. Exposed wires in hallway just outside the unit. Two kids under 10. Spanish-speaking household, interpreter present. No prior HP action.',
  },
  {
    id: 'brooklyn-silent',
    title: 'Silent block · severe mold',
    subtitle: '0 open 311s on block · fallback path',
    borough: 'Brooklyn',
    expected_status: 'SILENT_BLOCK_FALLBACK',
    notes:
      'Friday Dec 22 at 10:00 AM nonpayment hearing, Brooklyn Housing Court. Tenant on Hendrix St, 400 block in Brooklyn. Severe mold across bathroom ceiling and bedroom wall, damp drywall, two months rent arrears. Family of four, household below 50% AMI. No prior 311 complaint filed on the block for fear of retaliation.',
  },
];

export const App: React.FC = () => {
  const [screen, setScreen] = useState<ScreenMode>('CAPTURE');
  const [previousScreen, setPreviousScreen] = useState<'CAPTURE' | 'OUTPUT'>('CAPTURE');
  const [activeTab, setActiveTab] = useState<OutputTab>('BRIEF');
  const [printoutLang, setPrintoutLang] = useState<'EN' | 'ES'>('EN');

  const [presets, setPresets] = useState<IntakePreset[]>(DEFAULT_PRESETS);
  const [notes, setNotes] = useState<string>(DEFAULT_PRESETS[0].notes);
  const [selectedPresetId, setSelectedPresetId] = useState<string | undefined>(
    DEFAULT_PRESETS[0].id
  );

  const [analysis, setAnalysis] = useState<IntakeAnalysisResponse | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [shiftCasesCount, setShiftCasesCount] = useState<number>(11);

  const [isApiModalOpen, setIsApiModalOpen] = useState<boolean>(false);
  const [agentUrlOverride, setAgentUrlOverride] = useState<string>(() => {
    try {
      return window.localStorage.getItem('rtc_agent_url_override') || '';
    } catch {
      return '';
    }
  });

  useEffect(() => {
    fetch('/api/presets')
      .then((r) => r.json())
      .then((json) => {
        if (Array.isArray(json.presets) && json.presets.length > 0) {
          setPresets(json.presets);
        }
      })
      .catch(() => {
        // fallback to DEFAULT_PRESETS
      });
  }, []);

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

  const runAnalysis = async (customNotes: string, presetId?: string) => {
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
        {screen === 'CAPTURE' && (
          <>
            <div className="brand-group">
              <span className="brand-title">Stabilization Navigator</span>
              <span className="brand-meta">v0.4 · nyc</span>
            </div>
            <div className="top-nav-right">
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
                onClick={() => setScreen('CAPTURE')}
              >
                ← New intake
              </button>
              <span style={{ color: 'var(--ink-muted)' }} aria-hidden="true">
                ·
              </span>
              <span className="case-badge-mono">{analysis.case_id}</span>
            </div>
            <div className="top-nav-right">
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

      {/* Screen 1: Capture */}
      {screen === 'CAPTURE' && (
        <CaptureView
          notes={notes}
          selectedPresetId={selectedPresetId}
          presets={presets}
          isAnalyzing={isAnalyzing}
          errorMsg={errorMsg}
          onChangeNotes={(next, presetId) => {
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
