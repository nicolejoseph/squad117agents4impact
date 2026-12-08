import type { IntakeAnalysisResponse } from '../types/contract';

/**
 * Ensures any response conforming to Section 6's Shared JSON Contract
 * (whether from our Demo Web Service or a future Python ADK Agent)
 * has complete UI presentation fields.
 */
export function normalizeAnalysisResponse(raw: IntakeAnalysisResponse): IntakeAnalysisResponse {
  const hearingParts = (raw.hearing_summary || 'Monday at 9:30 AM').split('(');
  const derivedCountdown = hearingParts[1] ? hearingParts[1].replace(')', '').trim() : 'within 72h';

  const primaryFund = raw.funds?.find((f) => f.status === 'PRIMARY') || raw.funds?.[0];
  const defaultChecklistDetails = (raw.tenant_printout?.monday_checklist || []).map((item) => ({
    title: item,
    subtitle: 'Bring physical copies or clear phone photos.',
  }));

  return {
    ...raw,
    case_id: raw.case_id || 'RTC-2026-12-08-04',
    analyzed_seconds: raw.analyzed_seconds ?? 2.2,
    prepared_date: raw.prepared_date || '12/08/2026',
    block_label:
      raw.block_label ||
      (raw.kept_311?.[0]?.block_address
        ? `100-block near ${raw.kept_311[0].block_address}`
        : 'NYC 100-block'),
    borough: raw.borough || raw.tract_context?.borough || 'Bronx',
    hearing_short: raw.hearing_short || hearingParts[0].trim().slice(0, 14),
    hearing_countdown: raw.hearing_countdown || derivedCountdown,
    hearing_urgent: raw.hearing_urgent ?? raw.case_status === 'CORROBORATED',
    tenant_printout: {
      ...raw.tenant_printout,
      matched_fund_title:
        raw.tenant_printout?.matched_fund_title || primaryFund?.program_name || 'Emergency Rent Relief',
      packet_heading:
        raw.tenant_printout?.packet_heading || 'Monday morning · NYC Housing Court',
      packet_subheading:
        raw.tenant_printout?.packet_subheading ||
        `${raw.hearing_summary} · prepared by NYC Right-to-Counsel`,
      legal_aid_org: raw.tenant_printout?.legal_aid_org || 'NYC Right-to-Counsel Legal Aid',
      legal_aid_phone: raw.tenant_printout?.legal_aid_phone || '(718) 928-3700',
      help_center_phone: raw.tenant_printout?.help_center_phone || '(718) 590-2800',
      help_center_name: raw.tenant_printout?.help_center_name || 'NYC Housing Help Center',
      help_center_address: raw.tenant_printout?.help_center_address || 'Mon–Fri 9–5',
      checklist_details:
        raw.tenant_printout?.checklist_details || defaultChecklistDetails,
    },
  };
}
