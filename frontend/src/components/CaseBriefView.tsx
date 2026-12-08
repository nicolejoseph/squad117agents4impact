import React, { useEffect, useRef, useState } from 'react';
import type {
  FollowUpMessage,
  FollowUpResponse,
  IntakeAnalysisResponse,
} from '../types/contract';

interface CaseBriefViewProps {
  data: IntakeAnalysisResponse;
  agentUrlOverride: string;
  onSwitchToSpanishPrintout: () => void;
}

async function copyTextReliable(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fall through to textarea fallback
  }

  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '-9999px';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

function getCourtCounty(borough?: string, address?: string): string {
  const text = `${borough || ''} ${address || ''}`.toUpperCase();
  if (text.includes('BROOKLYN') || text.includes('KINGS')) return 'KINGS (BROOKLYN)';
  if (text.includes('MANHATTAN') || text.includes('NEW YORK')) return 'NEW YORK (MANHATTAN)';
  if (text.includes('QUEENS')) return 'QUEENS';
  if (text.includes('STATEN ISLAND') || text.includes('RICHMOND')) return 'RICHMOND (STATEN ISLAND)';
  if (text.includes('BRONX')) return 'BRONX';
  return borough?.toUpperCase() || 'NEW YORK';
}

export const CaseBriefView: React.FC<CaseBriefViewProps> = ({
  data,
  agentUrlOverride,
  onSwitchToSpanishPrintout,
}) => {
  const isCorroborated = data.case_status === 'CORROBORATED';
  const [showAllSetAside, setShowAllSetAside] = useState(false);
  const [memoText, setMemoText] = useState(data.attorney_memo_draft);
  const [copiedMemo, setCopiedMemo] = useState(false);
  const [copiedScript, setCopiedScript] = useState(false);
  const [copyAnnouncement, setCopyAnnouncement] = useState('');
  const [showEngineTrace, setShowEngineTrace] = useState<boolean>(false);
  const memoRef = useRef<HTMLTextAreaElement | null>(null);
  const memoTimerRef = useRef<number | null>(null);
  const scriptTimerRef = useRef<number | null>(null);

  // Multi-turn follow-up state
  const [followUpInput, setFollowUpInput] = useState('');
  const [isAskingFollowUp, setIsAskingFollowUp] = useState(false);
  const [thread, setThread] = useState<
    Array<{ role: 'user' | 'assistant'; content: string; rule_trace?: string }>
  >([]);

  useEffect(() => {
    setMemoText(data.attorney_memo_draft);
    setShowAllSetAside(false);
    setThread([]);
    setFollowUpInput('');
    setCopiedMemo(false);
    setCopiedScript(false);
    setShowEngineTrace(false);
  }, [data]);

  useEffect(() => {
    const el = memoRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.max(255, el.scrollHeight + 4)}px`;
  }, [memoText]);

  useEffect(() => {
    return () => {
      if (memoTimerRef.current) window.clearTimeout(memoTimerRef.current);
      if (scriptTimerRef.current) window.clearTimeout(scriptTimerRef.current);
    };
  }, []);

  const primaryFund = data.funds.find((f) => f.status === 'PRIMARY');
  const fallbackFund = data.funds.find((f) => f.status === 'FALLBACK');
  const blockedFund = data.funds.find((f) => f.status === 'INELIGIBLE_PENDING_311');

  const totalProposed = data.kept_311.length + data.set_aside_311.length;
  const primarySetAside = data.set_aside_311.slice(0, 3);
  const extraSetAside = data.set_aside_311.slice(3);
  const hiddenSetAsideCount = extraSetAside.length;
  const isMemoEdited = memoText !== data.attorney_memo_draft;

  const handleCopyMemo = async () => {
    const ok = await copyTextReliable(memoText);
    if (!ok) return;
    setCopiedMemo(true);
    setCopyAnnouncement('Attorney brief copied to clipboard.');
    if (memoTimerRef.current) window.clearTimeout(memoTimerRef.current);
    memoTimerRef.current = window.setTimeout(() => {
      setCopiedMemo(false);
      setCopyAnnouncement('');
    }, 2200);
  };

  const handleCopyScript = async () => {
    const script = data.tenant_printout.silent_block_311_script;
    if (!script) return;
    const ok = await copyTextReliable(script.replace(/^"|"$/g, ''));
    if (!ok) return;
    setCopiedScript(true);
    setCopyAnnouncement('311 filing script copied to clipboard.');
    if (scriptTimerRef.current) window.clearTimeout(scriptTimerRef.current);
    scriptTimerRef.current = window.setTimeout(() => {
      setCopiedScript(false);
      setCopyAnnouncement('');
    }, 2200);
  };

  const askFollowUp = async (questionText: string) => {
    const trimmed = questionText.trim();
    if (!trimmed || isAskingFollowUp) return;

    const nextHistory: FollowUpMessage[] = thread.map((m) => ({
      role: m.role,
      content: m.content,
      timestamp: new Date().toISOString(),
    }));

    setThread((prev) => [...prev, { role: 'user', content: trimmed }]);
    setFollowUpInput('');
    setIsAskingFollowUp(true);

    try {
      const res = await fetch('/api/intake/followup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          case_id: data.case_id,
          question: trimmed,
          case_data: data,
          history: nextHistory,
          agent_url_override: agentUrlOverride || undefined,
        }),
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const payload: FollowUpResponse = await res.json();
      setThread((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: payload.answer || 'No response returned.',
          rule_trace: payload.rule_trace,
        },
      ]);
      if (payload.suggested_ui_action === 'EXPAND_SET_ASIDE') {
        setShowAllSetAside(true);
      } else if (payload.suggested_ui_action === 'SWITCH_TO_PRINTOUT_ES') {
        window.setTimeout(() => onSwitchToSpanishPrintout(), 900);
      }
    } catch {
      setThread((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: 'Unable to reach follow-up service. Check network connection.',
        },
      ]);
    } finally {
      setIsAskingFollowUp(false);
    }
  };

  const renderHighlightedScript = () => {
    const raw = data.tenant_printout.silent_block_311_script || '';
    const hazard = data.tenant_printout.script_hazard_highlight;
    const category = data.tenant_printout.script_category_highlight;

    if (!hazard && !category) return raw;

    let parts: Array<string | React.ReactNode> = [raw];
    const applyMark = (
      target: string | undefined,
      keyPrefix: string,
      extraClass = ''
    ) => {
      if (!target) return;
      const next: Array<string | React.ReactNode> = [];
      parts.forEach((part, idx) => {
        if (typeof part !== 'string') {
          next.push(part);
          return;
        }
        const split = part.split(target);
        split.forEach((chunk, sIdx) => {
          if (chunk) next.push(chunk);
          if (sIdx < split.length - 1) {
            next.push(
              <mark
                key={`${keyPrefix}-${idx}-${sIdx}`}
                className={`amber-mark ${extraClass}`.trim()}
              >
                {target}
              </mark>
            );
          }
        });
      });
      parts = next;
    };

    applyMark(hazard, 'haz');
    applyMark(category, 'cat', 'code-mark');
    return parts;
  };

  const renderFundRationale = (rationale: string) => {
    const cleaned = rationale.replace(/^(Blocked\.|Matched\.|Eligible\.)\s*/, '');
    const segments = cleaned.split(/(requires_open_habitability_case\s*=\s*(?:TRUE|FALSE))/g);
    return segments.map((seg, idx) =>
      /^requires_open_habitability_case\s*=\s*(?:TRUE|FALSE)$/.test(seg) ? (
        <code key={idx}>{seg}</code>
      ) : (
        <React.Fragment key={idx}>{seg}</React.Fragment>
      )
    );
  };

  const renderBoundaryText = (text: string) => {
    if (!text.includes('block conditions')) return text;
    const [before, ...rest] = text.split('block conditions');
    return (
      <>
        {before}
        <span className="boundary-underline">block conditions</span>
        {rest.join('block conditions')}
      </>
    );
  };

  const firstDecoyId = data.set_aside_311[0]?.request_id;
  const secondDecoySummary = data.set_aside_311[1]?.summary;

  const quickChips = isCorroborated
    ? [
        firstDecoyId
          ? `Why did you set aside ${firstDecoyId}?`
          : 'Why were high-similarity records set aside?',
        secondDecoySummary
          ? `Why was the ${secondDecoySummary.toLowerCase()} complaint excluded?`
          : 'Why were closed complaints excluded?',
        'How does 100-block proof work under RPAPL § 755?',
        'Translate the Tenant Printout to Spanish',
      ]
    : [
        firstDecoyId
          ? `Why did you set aside ${firstDecoyId}?`
          : 'Why were nearby complaints set aside?',
        'Why is the Habitability Grant blocked?',
        'Why does One Shot Deal still match with 0 open 311s?',
        'Translate the Tenant Printout to Spanish',
      ];

  const renderStatuteAndTractSection = () => (
    <div className="two-col-split">
      <section className="section-card">
        <div className="eyebrow">APPLICABLE STATUTE</div>
        <div className="statute-code">{data.statute.code_citation}</div>
        <h3 className="statute-title">{data.statute.title}</h3>
        <p className="statute-body">{data.statute.summary}</p>
        {data.statute.related_citations && data.statute.related_citations.length > 0 && (
          <div className="statute-related">
            {data.statute.related_citations.map((rel) => (
              <span key={rel.citation}>
                <strong>{rel.citation}</strong> {rel.label}
              </span>
            ))}
          </div>
        )}
      </section>

      <section className="section-card">
        <div className="tract-header-row">
          <div className="eyebrow" style={{ marginBottom: 0 }}>
            TRACT CONTEXT
          </div>
          <span className="mono-id muted" style={{ fontSize: '11.5px' }}>
            {data.tract_context.census_tract_geoid}
          </span>
        </div>

        <div className="tract-stats-row">
          <div>
            <div className="tract-big-num">{data.tract_context.severe_rent_burden_pct}%</div>
            <div className="tract-stat-label">severe rent burden</div>
            <span className="provenance-tag real">ACS 5-YR B25070</span>
          </div>
          <div>
            <div className="tract-big-num">{data.tract_context.annual_modeled_filings}</div>
            <div className="tract-stat-label">annual filings</div>
            <span className="provenance-tag modeled">4-QTR ESTIMATE</span>
          </div>
        </div>
      </section>
    </div>
  );

  const renderBoundaryBanner = () => (
    <div className="boundary-banner">
      <div className="eyebrow" style={{ marginBottom: '2px' }}>
        EVIDENTIARY BOUNDARY
      </div>
      <p className="boundary-text">{renderBoundaryText(data.evidentiary_boundary)}</p>
    </div>
  );

  return (
    <div>
      <span className="sr-only" aria-live="polite">
        {copyAnnouncement}
      </span>

      {data.pii_redacted && (
        <div className="pii-redacted-banner" role="status">
          <strong>PII Guard Active:</strong> Dropped apartment/name identifiers (
          {data.pii_redacted_items?.join(', ')}) before analysis. Only 100-block context was
          evaluated.
        </div>
      )}

      {/* Formal NYC Housing Court Caption Box */}
      <section className="court-caption-card" aria-label="NYC Housing Court Caption">
        <div className="court-caption-header">
          CIVIL COURT OF THE CITY OF NEW YORK · HOUSING PART · COUNTY OF{' '}
          {getCourtCounty(data.borough, data.tenant_address)}
        </div>
        <div className="court-caption-grid">
          <div className="court-caption-left">
            <div className="caption-matter-title">
              IN THE MATTER OF THE TENANT STABILIZATION INTAKE:
            </div>
            <div className="caption-party-name">{data.tenant_name || 'TENANT RESPONDENT'},</div>
            <div className="caption-party-role">Tenant / Respondent,</div>
            <div className="caption-versus">- against -</div>
            <div className="caption-party-name">LANDLORD / OWNER OF RECORD,</div>
            <div className="caption-party-role">Petitioner / Landlord.</div>
          </div>
          <div className="court-caption-divider" aria-hidden="true" />
          <div className="court-caption-right">
            <div className="caption-field-row">
              <span className="caption-field-label">Index / Intake No.:</span>{' '}
              <span className="mono-id caption-field-val">{data.case_id}</span>
            </div>
            <div className="caption-field-row">
              <span className="caption-field-label">Subject Premises:</span>{' '}
              <span className="caption-field-val">{data.tenant_address || data.block_label}</span>
            </div>
            <div className="caption-field-row">
              <span className="caption-field-label">Intake Date:</span>{' '}
              <span className="caption-field-val">{data.prepared_date || 'Today'}</span>
            </div>
            <div className="caption-field-row">
              <span className="caption-field-label">Proceeding:</span>{' '}
              <span className="caption-field-val">
                Non-Payment / Habitability Defense (RPAPL § 755 / RPL § 235-b)
              </span>
            </div>
          </div>
        </div>
        <div className="court-doc-title">
          VERIFIED INTAKE BRIEF &amp; STATUTORY STABILIZATION ASSESSMENT
        </div>
      </section>

      {/* I. PRELIMINARY STATEMENT & SUMMARY OF RELIEF */}
      <div className="legal-section-heading">
        <span className="legal-roman-num">I.</span> PRELIMINARY STATEMENT &amp; SUMMARY OF RELIEF
      </div>
      <section className="verdict-strip" aria-label="Case verdict summary">
        <div className="verdict-cell">
          <div className="verdict-label">STATUS</div>
          <div className="verdict-serif-lg">
            <span
              className={`status-dot ${isCorroborated ? 'emerald' : 'amber'}`}
              aria-hidden="true"
            />
            {isCorroborated ? 'Corroborated' : 'Silent block'}
          </div>
          <div className="verdict-sub">
            {isCorroborated
              ? `${data.kept_311.length} of ${totalProposed} proposed · open, residential`
              : '0 open 311s · under-reporting likely'}
          </div>
        </div>

        <div className="verdict-cell">
          <div className="verdict-label">HEARING</div>
          <div className="verdict-serif-lg">{data.hearing_short}</div>
          <div className={`verdict-sub ${data.hearing_urgent ? 'urgent' : ''}`}>
            {data.hearing_countdown}
          </div>
        </div>

        <div className="verdict-cell">
          <div className="verdict-label">PRIMARY FUND</div>
          <div className="verdict-fund-name">{primaryFund?.program_name || 'Matched Relief'}</div>
          {primaryFund?.intake_url && (
            <a
              className="apply-link"
              href={primaryFund.intake_url}
              target="_blank"
              rel="noreferrer"
            >
              Apply
            </a>
          )}
        </div>

        <div className="verdict-cell">
          {isCorroborated ? (
            <>
              <div className="verdict-label">FALLBACK</div>
              <div className="verdict-fund-name">
                {fallbackFund?.program_name || 'City-wide ERAP Bridge'}
              </div>
              {fallbackFund?.intake_url && (
                <a
                  className="apply-link secondary"
                  href={fallbackFund.intake_url}
                  target="_blank"
                  rel="noreferrer"
                >
                  Apply
                </a>
              )}
            </>
          ) : (
            <>
              <div className="verdict-label">BLOCKED</div>
              <div className="verdict-fund-name struck">
                {blockedFund?.program_name || 'Habitability-Gated Grant'}
              </div>
              <div className="verdict-sub blocked-note">Requires open 311</div>
            </>
          )}
        </div>
      </section>

      {/* II. VERIFIED 311 EVIDENTIARY RECORD */}
      <div className="legal-section-heading">
        <span className="legal-roman-num">II.</span> VERIFIED 311 EVIDENTIARY RECORD (NYC Admin. Code § 27-2005)
      </div>

      {/* 2. 311 Corroboration Card */}
      <section className="section-card">
        <div className="card-header-row">
          <h2 className="card-serif-title">311 corroboration</h2>
          <div className="counts-summary">
            {isCorroborated ? (
              <>
                Proposed <span className="ink-num">{totalProposed}</span> · kept{' '}
                <span className="emerald-num">{data.kept_311.length}</span> · set aside{' '}
                <span className="crimson-num">{data.set_aside_311.length}</span>
              </>
            ) : data.set_aside_311.length > 0 ? (
              <>
                Proposed <span className="ink-num">{data.set_aside_311.length}</span> · kept{' '}
                <span className="ink-num">0</span> · set aside{' '}
                <span className="crimson-num">{data.set_aside_311.length}</span>
              </>
            ) : (
              <>
                Proposed <span className="ink-num">0</span> · kept <span className="ink-num">0</span>{' '}
                · nothing to set aside
              </>
            )}
          </div>
        </div>

        <div className="card-subtitle-mono">
          {data.block_label} · tract {data.tract_context.census_tract_geoid}
          {!isCorroborated && data.borough ? ` · ${data.borough}` : ''}
        </div>

        {isCorroborated ? (
          <>
            <div className="group-heading">
              <span className="status-dot emerald" aria-hidden="true" />
              <strong>Kept</strong>
              <span className="hint">open · residential</span>
            </div>

            <div className="table-scroll-wrap">
              <table className="records-table records-table-aligned">
                <colgroup>
                  <col style={{ width: '132px' }} />
                  <col />
                  <col style={{ width: '215px' }} />
                  <col style={{ width: '56px' }} />
                </colgroup>
                <thead>
                  <tr>
                    <th>REQUEST</th>
                    <th>COMPLAINT</th>
                    <th>ADDRESS</th>
                    <th className="num">SIM</th>
                  </tr>
                </thead>
                <tbody>
                  {data.kept_311.map((rec) => (
                    <tr key={rec.request_id}>
                      <td className="mono-id">{rec.request_id}</td>
                      <td>
                        <strong className="record-type-strong">{rec.complaint_type}</strong>
                        <span className="record-summary-muted"> · &ldquo;{rec.summary}&rdquo;</span>
                      </td>
                      <td className="record-address-cell">
                        {rec.block_address}
                        {rec.age_label ? ` · ${rec.age_label}` : ''}
                      </td>
                      <td className="num mono-id">{rec.similarity.toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {data.set_aside_311.length > 0 && (
              <>
                <div className="group-heading" style={{ marginTop: '8px' }}>
                  <span className="status-dot crimson" aria-hidden="true" />
                  <strong>Set aside</strong>
                  <span className="hint">high similarity, excluded for cause</span>
                </div>

                <div className="table-scroll-wrap">
                  <table className="records-table records-table-aligned records-table-setaside">
                    <colgroup>
                      <col style={{ width: '132px' }} />
                      <col />
                      <col style={{ width: '215px' }} />
                      <col style={{ width: '56px' }} />
                    </colgroup>
                    <tbody>
                      {primarySetAside.map((decoy) => (
                        <tr key={decoy.request_id}>
                          <td className="mono-id muted">{decoy.request_id}</td>
                          <td className="record-summary-muted">
                            {decoy.complaint_type
                              ? `${decoy.complaint_type} · ${decoy.summary || ''}`
                              : decoy.block_address}
                          </td>
                          <td className="exclusion-reason">{decoy.reason}</td>
                          <td className="num mono-id muted">{decoy.similarity.toFixed(2)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>

                  {hiddenSetAsideCount > 0 && (
                    <div
                      id="extra-set-aside-rows"
                      className={`collapsible-region ${showAllSetAside ? 'expanded' : ''}`}
                      aria-hidden={!showAllSetAside}
                    >
                      <div className="collapsible-inner">
                        <table className="records-table records-table-aligned records-table-setaside">
                          <colgroup>
                            <col style={{ width: '132px' }} />
                            <col />
                            <col style={{ width: '215px' }} />
                            <col style={{ width: '56px' }} />
                          </colgroup>
                          <tbody>
                            {extraSetAside.map((decoy) => (
                              <tr key={decoy.request_id}>
                                <td className="mono-id muted">{decoy.request_id}</td>
                                <td className="record-summary-muted">
                                  {decoy.complaint_type
                                    ? `${decoy.complaint_type} · ${decoy.summary || ''}`
                                    : decoy.block_address}
                                </td>
                                <td className="exclusion-reason">{decoy.reason}</td>
                                <td className="num mono-id muted">{decoy.similarity.toFixed(2)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                </div>

                {hiddenSetAsideCount > 0 && (
                  <button
                    type="button"
                    className="expand-decoy-btn"
                    aria-expanded={showAllSetAside}
                    aria-controls="extra-set-aside-rows"
                    onClick={() => setShowAllSetAside((v) => !v)}
                  >
                    {showAllSetAside
                      ? `− Collapse ${hiddenSetAsideCount} additional set-aside records`
                      : `+${hiddenSetAsideCount} more set aside · expand to review`}
                  </button>
                )}
              </>
            )}
          </>
        ) : (
          <div className="silent-311-callout">
            <div className="group-heading" style={{ marginBottom: 0 }}>
              <span className="status-dot amber" aria-hidden="true" />
              <strong>Zero open residential 311 complaints</strong>
            </div>
            <p className="silent-311-quote">
              Not evidence of a safe building. Severe under-reporting is well documented in tracts
              with recent displacement — the tenant may be the first on the block to call. The rules
              therefore block habitability-gated grants and route the household to a fallback that
              does not require an open 311.
            </p>
            <div className="silent-metrics-bar">
              <span>
                <strong>Tract filing rate</strong> · {data.tract_context.annual_modeled_filings} /
                year (modeled)
              </span>
              <span>
                <strong>Recent block 311 any kind</strong> ·{' '}
                {data.tract_context.recent_block_activity || '2 commercial, 1 closed'}
              </span>
              <span>
                <strong>Rent burden</strong> · {data.tract_context.severe_rent_burden_pct}% severe
              </span>
            </div>
          </div>
        )}

        {!isCorroborated && data.set_aside_311.length > 0 && (
          <div style={{ marginTop: '16px' }}>
            <div className="group-heading">
              <span className="status-dot crimson" aria-hidden="true" />
              <strong>Set aside by deterministic rules</strong>
              <span className="hint">closed · commercial · non-residential</span>
            </div>
            <div className="table-scroll-wrap">
              <table className="records-table records-table-aligned records-table-setaside">
                <colgroup>
                  <col style={{ width: '132px' }} />
                  <col />
                  <col style={{ width: '215px' }} />
                  <col style={{ width: '56px' }} />
                </colgroup>
                <thead>
                  <tr>
                    <th>REQUEST</th>
                    <th>COMPLAINT</th>
                    <th>RULE / SET ASIDE REASON</th>
                    <th className="num">SIM</th>
                  </tr>
                </thead>
                <tbody>
                  {data.set_aside_311.map((decoy) => (
                    <tr key={decoy.request_id}>
                      <td className="mono-id muted">{decoy.request_id}</td>
                      <td className="record-summary-muted">
                        {decoy.complaint_type
                          ? `${decoy.complaint_type} · ${decoy.summary || ''}`
                          : decoy.block_address}
                      </td>
                      <td className="exclusion-reason">{decoy.reason}</td>
                      <td className="num mono-id muted">{decoy.similarity.toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      {renderBoundaryBanner()}

      {/* III. STATUTORY HABITABILITY DEFENSES & MANDATORY ABATEMENTS */}
      <div className="legal-section-heading">
        <span className="legal-roman-num">III.</span> STATUTORY HABITABILITY DEFENSES &amp; MANDATORY ABATEMENTS (RPL § 235-b / MDL § 78)
      </div>
      {renderStatuteAndTractSection()}

      {/* IV. EMERGENCY STABILIZATION RELIEF PROGRAMS & ARREARS ALLOCATIONS */}
      <div className="legal-section-heading">
        <span className="legal-roman-num">IV.</span> EMERGENCY STABILIZATION RELIEF PROGRAMS &amp; ARREARS ALLOCATIONS
      </div>

      <section className="section-card">
        <h2 className="card-serif-title">Fund eligibility</h2>
        <div className="card-subtitle-sans">Deterministic rules — not a model</div>

        {data.funds.map((fund) => {
          const isBlocked = fund.status === 'INELIGIBLE_PENDING_311';
          const isPrimary = fund.status === 'PRIMARY';
          return (
            <div key={fund.program_name} className="fund-row">
              <div>
                <div className="fund-prog-title">{fund.program_name}</div>
                <div className="fund-prog-meta">
                  {fund.coverage_note ||
                    `${fund.agency} · ${fund.requires_open_habitability_case ? 'requires open 311' : 'no 311 required'}`}
                </div>
              </div>
              <div className="fund-rationale">
                <em
                  className={`fund-lead-in ${isBlocked ? 'crimson' : isPrimary ? 'emerald' : 'neutral'}`}
                >
                  {isBlocked ? 'Blocked.' : isPrimary ? 'Matched.' : 'Eligible.'}
                </em>{' '}
                {renderFundRationale(fund.rationale)}
              </div>
              <div
                className={`fund-badge ${isBlocked ? 'crimson' : isPrimary ? 'emerald' : 'neutral'}`}
              >
                <span
                  className={`status-dot ${isBlocked ? 'crimson' : isPrimary ? 'emerald' : 'neutral'}`}
                  aria-hidden="true"
                />
                {isBlocked ? 'Blocked' : isPrimary ? 'Primary' : 'Fallback'}
              </div>
            </div>
          );
        })}
      </section>

      {data.tenant_printout.silent_block_311_script && (
        <section className="section-card">
          <div className="card-header-row">
            <div>
              <h2 className="card-serif-title">311 filing script</h2>
              <div className="card-subtitle-sans" style={{ marginBottom: 0 }}>
                Added to the tenant printout — does not delay the rent-aid application
              </div>
            </div>
            <button
              type="button"
              className={`outline-action-btn ${copiedScript ? 'copied' : ''}`}
              onClick={handleCopyScript}
            >
              {copiedScript ? '✓ Copied script' : 'Copy script'}
            </button>
          </div>

          <div className="script-quote-box">
            <p className="script-quote-text">{renderHighlightedScript()}</p>
            <div className="script-call-note">
              Call <strong>311</strong>. The call takes about 4 minutes. Keep the complaint
              number.
            </div>
          </div>
        </section>
      )}

      {/* Live Vertex AI Reasoning Engine Execution Trace - Collapsed under CTA toggle */}
      {data.agent_trace && data.agent_trace.length > 0 && (
        <>
          <div className="agent-trace-toggle-bar no-print">
            <button
              type="button"
              className="agent-trace-cta-btn"
              onClick={() => setShowEngineTrace((prev) => !prev)}
              aria-expanded={showEngineTrace}
            >
              <span className="cta-icon">⚙</span>
              <span>
                {showEngineTrace
                  ? 'Hide Vertex AI Reasoning Engine Execution Trace ▲'
                  : 'View Vertex AI Reasoning Engine Execution Trace (Multi-Agent Audit Log) ▼'}
              </span>
              <span className="cta-badge">{data.tools_called?.length || 2} agent tools called</span>
            </button>
          </div>

          {showEngineTrace && (
            <section className="section-card agent-trace-card" aria-label="Live Vertex AI Agent Trace">
              <div className="card-header-row">
                <div>
                  <div
                    className="eyebrow"
                    style={{
                      color: '#047857',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '6px',
                    }}
                  >
                    <span className="status-dot emerald" aria-hidden="true" />
                    LIVE VERTEX AI REASONING ENGINE EXECUTION
                  </div>
                  <h2 className="card-serif-title" style={{ fontSize: '18px', marginTop: '2px' }}>
                    Multi-Agent Coordination &amp; BigQuery Vector Search
                  </h2>
                </div>
                <span
                  className="mono-id"
                  style={{ fontSize: '11px', color: 'var(--ink-secondary)' }}
                >
                  Engine: {data.reasoning_engine_id || '5447456417659224064'}
                </span>
              </div>

              <div className="agent-meta-banner">
                <div>
                  <strong>Framework:</strong> google-adk (Gemini 2.5 Flash)
                </div>
                <div>
                  <strong>Orchestrator:</strong> housing_orchestrator
                </div>
                <div>
                  <strong>Specialist:</strong> evidence_agent
                </div>
                <div>
                  <strong>BigQuery Index:</strong> a4i_housing.complaints_embedded (us.a4i-vertex)
                </div>
              </div>

              <div className="agent-trace-timeline">
                {data.agent_trace.map((step) => (
                  <div key={step.step} className={`agent-trace-item type-${step.type}`}>
                    <div className="agent-trace-step-num">Step {step.step}</div>
                    <div className="agent-trace-body">
                      <div className="agent-trace-author-row">
                        <span className="agent-badge">{step.author}</span>
                        {step.type === 'transfer' && (
                          <span className="agent-action-tag transfer">
                            → Transfer to {step.agent_name}
                          </span>
                        )}
                        {step.type === 'tool_call' && (
                          <span className="agent-action-tag call">
                            ⚙ Tool: {step.tool_name}
                          </span>
                        )}
                        {step.type === 'tool_response' && (
                          <span className="agent-action-tag response">
                            ✓ BigQuery Vector Response (
                            {step.tool_response?.matches_count ?? 0} matches)
                          </span>
                        )}
                        {step.type === 'agent_synthesis' && (
                          <span className="agent-action-tag synthesis">
                            ✦ Synthesis ({step.model_version || 'Gemini 2.5 Flash'})
                          </span>
                        )}
                      </div>

                      {step.tool_args && (
                        <div className="agent-trace-detail-code">
                          <strong>Args:</strong> {JSON.stringify(step.tool_args, null, 2)}
                        </div>
                      )}
                      {step.tool_response && (
                        <div className="agent-trace-detail-code">
                          <strong>Queried:</strong>{' '}
                          {step.tool_response.tables_queried?.join(', ') ||
                            '1010117218695.a4i_housing.complaints_embedded'}
                          <br />
                          <strong>Method:</strong>{' '}
                          {step.tool_response.method || 'BigQuery AI.EMBED + VECTOR_SEARCH'}
                        </div>
                      )}
                      {step.text && (
                        <div className="agent-trace-text-box">{step.text}</div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}
        </>
      )}

      {/* V. ATTORNEY INTAKE AFFIRMATION & RECOMMENDED PLEADINGS */}
      <div className="legal-section-heading">
        <span className="legal-roman-num">V.</span> ATTORNEY INTAKE AFFIRMATION &amp; RECOMMENDED PLEADINGS
      </div>

      {/* Editable Attorney Memo */}
      <section className="section-card">
        <div className="card-header-row">
          <div className="memo-title-group">
            <h2 className="card-serif-title">Attorney memo</h2>
            <span className="memo-editable-hint">editable</span>
            {isMemoEdited && (
              <button
                type="button"
                className="memo-reset-btn"
                onClick={() => setMemoText(data.attorney_memo_draft)}
              >
                Edited · Reset draft
              </button>
            )}
          </div>
          <button
            type="button"
            className={`outline-action-btn ${copiedMemo ? 'copied' : ''}`}
            onClick={handleCopyMemo}
          >
            {copiedMemo ? '✓ Copied brief' : 'Copy brief'}
          </button>
        </div>

        <textarea
          ref={memoRef}
          className="memo-editor"
          aria-label="Editable intake memo for supervising Right-to-Counsel attorney"
          value={memoText}
          onChange={(e) => setMemoText(e.target.value)}
        />
      </section>

      {/* Formal Attorney / Paralegal Verification Block */}
      <section
        className="legal-affirmation-card"
        aria-label="Legal Affirmation pursuant to CPLR § 2106"
      >
        <div className="legal-affirmation-header">
          ATTORNEY / PARALEGAL AFFIRMATION PURSUANT TO CPLR § 2106 AND 22 NYCRR § 130-1.1-a:
        </div>
        <p className="legal-affirmation-body">
          I affirm under penalty of perjury that the foregoing intake brief has been prepared for
          Right-to-Counsel defense, habitability counterclaim formulation, and emergency stabilization
          assistance allocation.
        </p>
        <div className="legal-signature-row">
          <div className="legal-signature-meta">
            <div>
              <strong>Dated:</strong> {data.prepared_date || 'Today'}
            </div>
            <div>New York, New York</div>
          </div>
          <div className="legal-signature-block">
            <div className="legal-signature-line" aria-hidden="true" />
            <div className="legal-signatory-title">
              Intake Specialist / Right-to-Counsel Staff Paralegal
            </div>
          </div>
        </div>
      </section>

      {/* Quiet Optional Multi-Turn Follow-up Bar */}
      <section className="followup-card no-print" aria-label="Case follow-up session">
        <div className="followup-header">
          <div className="eyebrow" style={{ marginBottom: 0 }}>
            CASE INQUIRIES · MULTI-TURN AGENT SESSION
          </div>
          <span className="followup-sub-hint">Grounded in NYC housing law and evidence trace</span>
        </div>

        <div className="followup-chips">
          {quickChips.map((chip) => (
            <button
              key={chip}
              type="button"
              className="chip-btn"
              disabled={isAskingFollowUp}
              onClick={() => askFollowUp(chip)}
            >
              {chip}
            </button>
          ))}
        </div>

        <form
          className="followup-form"
          onSubmit={(e) => {
            e.preventDefault();
            askFollowUp(followUpInput);
          }}
        >
          <input
            type="text"
            className="followup-input"
            aria-label="Ask a follow-up question about this case"
            value={followUpInput}
            onChange={(e) => setFollowUpInput(e.target.value)}
            placeholder='Ask a follow-up (e.g., "Why did you set aside that boiler complaint?" or "Translate printout to Spanish")'
          />
          <button
            type="submit"
            className="outline-action-btn"
            disabled={!followUpInput.trim() || isAskingFollowUp}
            aria-busy={isAskingFollowUp}
          >
            {isAskingFollowUp ? 'Asking…' : 'Ask'}
          </button>
        </form>

        {thread.length > 0 && (
          <div className="followup-thread" aria-live="polite">
            {thread.map((msg, i) => (
              <div key={i} className={`followup-msg ${msg.role}`}>
                <div className="followup-msg-role">
                  {msg.role === 'user' ? 'Inquiry' : 'Navigator agent response'}
                </div>
                <div>{msg.content}</div>
                {msg.rule_trace && (
                  <div className="rule-trace-line">Rule trace: {msg.rule_trace}</div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
