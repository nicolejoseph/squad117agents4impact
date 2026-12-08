export type SourceMode = 'DEMO_WEB_SERVICE' | 'LIVE_ADK_AGENT' | 'LIVE_VERTEX_AGENT_ENGINE';

export interface AgentTraceStep {
  step: number;
  author: string;
  type: 'transfer' | 'tool_call' | 'tool_response' | 'agent_synthesis';
  agent_name?: string;
  tool_name?: string;
  tool_args?: Record<string, any>;
  tool_response?: Record<string, any>;
  text?: string;
  model_version?: string;
  timestamp?: number;
}

export type CaseStatus = 'CORROBORATED' | 'SILENT_BLOCK_FALLBACK';

export type FundStatus = 'PRIMARY' | 'FALLBACK' | 'INELIGIBLE_PENDING_311';

export interface Kept311Record {
  request_id: string;
  block_address: string;
  complaint_type: string;
  status: 'Open' | string;
  similarity: number;
  summary: string;
  age_label?: string;
}

export interface SetAside311Record {
  request_id: string;
  block_address: string;
  complaint_type?: string;
  summary?: string;
  similarity: number;
  reason: string;
}

export interface StatuteMatch {
  code_citation: string;
  title: string;
  summary: string;
  related_citations?: Array<{
    citation: string;
    label: string;
  }>;
}

export interface FundMatch {
  program_name: string;
  agency: string;
  coverage_note?: string;
  requires_open_habitability_case: boolean;
  status: FundStatus;
  rationale: string;
  intake_url: string;
}

export interface TractContext {
  census_tract_geoid: string;
  severe_rent_burden_pct: number;
  annual_modeled_filings: number;
  provenance: string;
  borough?: string;
  recent_block_activity?: string;
}

export interface ChecklistItemDetail {
  title: string;
  subtitle: string;
}

export interface TenantPrintout {
  court_reminder: string;
  matched_fund_plain: string;
  monday_checklist: string[];
  silent_block_311_script: string | null;
  // Optional enriched printout presentation fields (auto-derived if omitted by external ADK agent)
  packet_heading?: string;
  packet_subheading?: string;
  legal_aid_org?: string;
  legal_aid_phone?: string;
  matched_fund_title?: string;
  help_center_phone?: string;
  help_center_name?: string;
  help_center_address?: string;
  checklist_details?: ChecklistItemDetail[];
  script_hazard_highlight?: string;
  script_category_highlight?: string;
}

/**
 * Shared JSON Contract (Agent <-> Front End) from Product Brief Section 6,
 * with optional UI metadata fields that gracefully auto-populate when linked to an external ADK Agent.
 */
export interface IntakeAnalysisResponse {
  case_status: CaseStatus;
  hearing_summary: string;
  kept_311: Kept311Record[];
  set_aside_311: SetAside311Record[];
  statute: StatuteMatch;
  funds: FundMatch[];
  tract_context: TractContext;
  evidentiary_boundary: string;
  attorney_memo_draft: string;
  tenant_printout: TenantPrintout;

  // Optional metadata & bilingual support
  tenant_name?: string;
  tenant_address?: string;
  case_id?: string;
  analyzed_seconds?: number;
  prepared_date?: string;
  block_label?: string;
  borough?: string;
  hearing_short?: string;
  hearing_countdown?: string;
  hearing_urgent?: boolean;
  pii_redacted?: boolean;
  pii_redacted_items?: string[];
  normalized_notes?: string;
  tenant_printout_es?: TenantPrintout;
  source_mode?: SourceMode;
  reasoning_engine_id?: string;
  agent_trace?: AgentTraceStep[];
  agent_summary?: string;
  tables_queried?: string[];
  tools_called?: string[];
}

export interface IntakePreset {
  id: string;
  title: string;
  subtitle: string;
  borough: string;
  expected_status: CaseStatus;
  notes: string;
}

export interface FollowUpMessage {
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
}

export interface FollowUpRequest {
  case_id?: string;
  question: string;
  case_data: IntakeAnalysisResponse;
  history?: FollowUpMessage[];
  agent_url_override?: string;
}

export interface FollowUpResponse {
  answer: string;
  rule_trace?: string;
  suggested_ui_action?: 'SWITCH_TO_PRINTOUT_ES' | 'EXPAND_SET_ASIDE' | null;
  source_mode: SourceMode;
  agent_trace?: AgentTraceStep[];
  reasoning_engine_id?: string;
}

export interface EquityAuditRow {
  borough: string;
  tracts: number;
  severe_burden_households: number;
  reached_311_only: number;
  reached_with_fallback: number;
  is_total?: boolean;
}

export interface EquityAuditCohortRow {
  cohort: string;
  tracts: number;
  severe_rent_burden_pct: number;
  filings_per_1k_renters: number;
  no_vehicle_pct: number;
  black_pct: number;
  hispanic_pct: number;
  asian_pct: number;
  white_pct: number;
}

export interface EquityAuditResponse {
  headline_skipped_households: number;
  total_tracts: number;
  confirmed_by_311_households: number;
  total_severe_burden_households: number;
  as_of_date: string;
  rows: EquityAuditRow[];
  provenance: Array<{
    title: string;
    color: 'emerald' | 'amber';
    description: string;
  }>;
  isolation_statement: string;
  silent_tracts_count?: number;
  open_311_tracts_count?: number;
  cohort_rows?: EquityAuditCohortRow[];
  cohort_insight?: string;
}
