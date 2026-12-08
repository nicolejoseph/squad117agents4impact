import type {
  CaseStatus,
  ChecklistItemDetail,
  FundMatch,
  FundStatus,
  IntakeAnalysisResponse,
  Kept311Record,
  SetAside311Record,
  StatuteMatch,
  TenantPrintout,
  TractContext,
} from '../types/contract';

const COUNTY_TO_BOROUGH: Record<string, string> = {
  'bronx county': 'Bronx',
  bronx: 'Bronx',
  'kings county': 'Brooklyn',
  kings: 'Brooklyn',
  brooklyn: 'Brooklyn',
  'new york county': 'Manhattan',
  'new york': 'Manhattan',
  manhattan: 'Manhattan',
  'queens county': 'Queens',
  queens: 'Queens',
  'richmond county': 'Staten Island',
  'staten island': 'Staten Island',
};

const BOROUGH_COURT_CONTACTS: Record<
  string,
  {
    court_name: string;
    legal_aid_org: string;
    legal_aid_phone: string;
    help_center_name: string;
    help_center_phone: string;
    help_center_address: string;
  }
> = {
  Bronx: {
    court_name: 'Bronx Housing Court',
    legal_aid_org: 'Bronx Legal Services',
    legal_aid_phone: '(718) 928-3700',
    help_center_name: 'Bronx Housing Help Center',
    help_center_phone: '(718) 590-2800',
    help_center_address: '851 Grand Concourse, Mon–Fri 9–5',
  },
  Brooklyn: {
    court_name: 'Brooklyn Housing Court',
    legal_aid_org: 'Brooklyn Legal Services',
    legal_aid_phone: '(718) 237-5500',
    help_center_name: 'Brooklyn Housing Help Center',
    help_center_phone: '(718) 557-1379',
    help_center_address: '141 Livingston St, Room 202, Mon–Fri 9–5',
  },
  Manhattan: {
    court_name: 'Manhattan Housing Court',
    legal_aid_org: 'Manhattan Legal Services',
    legal_aid_phone: '(646) 442-3100',
    help_center_name: 'Northern Manhattan Housing Help Center',
    help_center_phone: '(212) 348-7449',
    help_center_address: '5030 Broadway, Suite 664, Mon–Fri 9–5',
  },
  Queens: {
    court_name: 'Queens Housing Court',
    legal_aid_org: 'Queens Legal Services',
    legal_aid_phone: '(347) 592-2200',
    help_center_name: 'Queens Housing Help Center',
    help_center_phone: '(718) 557-1393',
    help_center_address: '89-17 Sutphin Blvd, Room 207, Mon–Fri 9–5',
  },
};

const DEFAULT_CHECKLIST_EN: ChecklistItemDetail[] = [
  {
    title: 'Your lease, or rent receipts',
    subtitle: 'Old receipts help too.',
  },
  {
    title: '3–5 dated photos of the problems',
    subtitle: 'Clear phone photos of leaks, mold, or cold radiators.',
  },
  {
    title: 'Indoor temperatures, morning and night',
    subtitle: 'Phone notes are fine. Judges look for this.',
  },
  {
    title: 'All of the papers from court',
    subtitle: 'The whole envelope, even what you do not understand.',
  },
];

const DEFAULT_CHECKLIST_ES: ChecklistItemDetail[] = [
  {
    title: 'Su contrato de alquiler o recibos de pago',
    subtitle: 'Los recibos anteriores también ayudan.',
  },
  {
    title: '3 a 5 fotos con fecha de los problemas',
    subtitle: 'Fotos claras con su teléfono de filtraciones, moho o radiadores fríos.',
  },
  {
    title: 'Registro de temperatura interior (mañana y noche)',
    subtitle: 'Puede anotarlo en su teléfono. Los jueces revisan esto.',
  },
  {
    title: 'Todos los documentos de la corte',
    subtitle: 'Traiga el sobre completo, incluso lo que no entienda.',
  },
];

const DEFAULT_311_SCRIPT_EN =
  '"I want to file a residential complaint about unsafe repair conditions in my apartment. The complaint category is HPD · UNSANITARY CONDITION. Please send an HPD inspector and give me the 311 complaint number."';

const DEFAULT_311_SCRIPT_ES =
  '"Quiero presentar una queja residencial por condiciones graves de falta de reparación en mi apartamento. La categoría es HPD · UNSANITARY CONDITION. Por favor envíen a un inspector en español y denme el número de queja 311."';

function mapBorough(rawBorough?: unknown, rawCounty?: unknown): string {
  for (const candidate of [rawBorough, rawCounty]) {
    if (typeof candidate === 'string' && candidate.trim()) {
      const normalized = candidate.trim().toLowerCase();
      if (COUNTY_TO_BOROUGH[normalized]) {
        return COUNTY_TO_BOROUGH[normalized];
      }
      return candidate.trim();
    }
  }
  return 'Bronx';
}

function resolveSimilarity(item: any): number {
  if (typeof item?.similarity === 'number' && Number.isFinite(item.similarity)) {
    return Number(Math.max(0.01, Math.min(1, item.similarity)).toFixed(2));
  }
  if (
    item?.cosine_distance !== undefined &&
    item?.cosine_distance !== null &&
    item?.cosine_distance !== '' &&
    Number.isFinite(Number(item.cosine_distance))
  ) {
    return Number(Math.max(0.01, Math.min(1, 1 - Number(item.cosine_distance))).toFixed(2));
  }
  return 0.82;
}

function isDecoyId(requestId: string): boolean {
  return requestId.trim().toUpperCase().startsWith('DECOY-');
}

function toKeptRecord(item: any, fallbackBlock?: string): Kept311Record {
  const rawStatus = String(item?.status || item?.inspection_status || 'Open').trim();
  const formattedStatus = rawStatus.toUpperCase() === 'OPEN' ? 'Open' : rawStatus || 'Open';
  return {
    request_id: String(item?.request_id || item?.complaint_id || item?.unique_key || '311-OPEN'),
    block_address: String(
      item?.block_address || item?.incident_address || item?.street_address || fallbackBlock || 'NYC 100-block'
    ),
    complaint_type: String(
      item?.complaint_type || item?.raw_complaint_type || 'Habitability violation'
    ),
    status: formattedStatus,
    similarity: resolveSimilarity(item),
    summary: String(
      item?.summary ||
        item?.complaint_narrative ||
        item?.descriptor ||
        item?.complaint_type ||
        item?.raw_complaint_type ||
        'Open residential habitability complaint'
    ),
    ...(item?.age_label ? { age_label: String(item.age_label) } : {}),
  };
}

function toSetAsideRecord(item: any, fallbackBlock?: string): SetAside311Record {
  const reqId = String(item?.request_id || item?.complaint_id || item?.unique_key || 'DECOY-311');
  const rawEligibility = typeof item?.eligibility === 'string' ? item.eligibility.trim() : '';
  const strippedEligibility =
    rawEligibility && rawEligibility.toUpperCase() !== 'ELIGIBLE'
      ? rawEligibility.replace(/^EXCLUDED\s*[:·-]?\s*/i, '').trim()
      : '';

  const reason = String(
    item?.reason ||
      strippedEligibility ||
      item?.exclusion_reason ||
      item?.closed_note ||
      (item?.inspection_status && String(item.inspection_status).toLowerCase() !== 'open'
        ? String(item.inspection_status)
        : '') ||
      (isDecoyId(reqId) ? 'Excluded by deterministic rule gate' : 'Excluded for cause')
  );

  const complaintType = item?.complaint_type || item?.raw_complaint_type;
  const summary = item?.summary || item?.complaint_narrative || item?.descriptor;

  return {
    request_id: reqId,
    block_address: String(
      item?.block_address || item?.incident_address || item?.street_address || fallbackBlock || 'NYC 100-block'
    ),
    ...(complaintType ? { complaint_type: String(complaintType) } : {}),
    ...(summary ? { summary: String(summary) } : {}),
    similarity: resolveSimilarity(item),
    reason,
  };
}

function ensureFourChecklistItems(
  rawList: unknown,
  defaults: ChecklistItemDetail[],
  rawDetails?: unknown,
  defaultSubtitle = 'Bring physical copies or clear phone photos.'
): { items: string[]; details: ChecklistItemDetail[] } {
  const cleanStrings: string[] = Array.isArray(rawList)
    ? rawList
        .filter((entry): entry is string => typeof entry === 'string' && entry.trim().length > 0)
        .map((s) => s.trim())
    : [];

  const items = cleanStrings.slice(0, 4);
  for (const fallback of defaults) {
    if (items.length >= 4) break;
    if (!items.some((existing) => existing.toLowerCase() === fallback.title.toLowerCase())) {
      items.push(fallback.title);
    }
  }
  while (items.length < 4) {
    items.push(defaults[items.length]?.title || `Court preparation item ${items.length + 1}`);
  }

  const providedDetails = Array.isArray(rawDetails) ? rawDetails : [];
  const details: ChecklistItemDetail[] = items.map((title, idx) => {
    const matchedDetail = providedDetails[idx];
    if (
      matchedDetail &&
      typeof matchedDetail === 'object' &&
      typeof (matchedDetail as any).title === 'string' &&
      (matchedDetail as any).title.trim()
    ) {
      return {
        title: (matchedDetail as any).title.trim(),
        subtitle:
          typeof (matchedDetail as any).subtitle === 'string'
            ? (matchedDetail as any).subtitle
            : defaults[idx]?.subtitle || defaultSubtitle,
      };
    }
    const matchingDefault = defaults.find((d) => d.title.toLowerCase() === title.toLowerCase());
    return {
      title,
      subtitle: matchingDefault?.subtitle || defaultSubtitle,
    };
  });

  return { items, details };
}

/**
 * Universal ADK Agent Payload Adapter.
 * Normalizes both strict Product Brief Section 6 payloads and raw/variant ADK tool shapes
 * so the UI never crashes and deterministic invariants (e.g., DECOY-* exclusion, 4-item checklist,
 * silent-block 311 script, and bilingual EN/ES printout) always hold.
 */
export function normalizeAnalysisResponse(rawInput: any): IntakeAnalysisResponse {
  const raw = rawInput && typeof rawInput === 'object' ? rawInput : {};
  const fallbackBlock = typeof raw.block_label === 'string' ? raw.block_label : undefined;

  // 1. Normalize kept_311 & set_aside_311 (supporting raw.complaints split + strict DECOY-* guard)
  const kept_311: Kept311Record[] = [];
  const set_aside_311: SetAside311Record[] = [];

  const hasExplicitArrays = Array.isArray(raw.kept_311) || Array.isArray(raw.set_aside_311);
  if (hasExplicitArrays) {
    for (const item of Array.isArray(raw.kept_311) ? raw.kept_311 : []) {
      const reqId = String(item?.request_id || item?.complaint_id || '');
      const elig = String(item?.eligibility || '').toUpperCase();
      if (isDecoyId(reqId) || elig.startsWith('EXCLUDED')) {
        set_aside_311.push(toSetAsideRecord(item, fallbackBlock));
      } else {
        kept_311.push(toKeptRecord(item, fallbackBlock));
      }
    }
    for (const item of Array.isArray(raw.set_aside_311) ? raw.set_aside_311 : []) {
      set_aside_311.push(toSetAsideRecord(item, fallbackBlock));
    }
  } else if (Array.isArray(raw.complaints)) {
    for (const item of raw.complaints) {
      const reqId = String(item?.request_id || item?.complaint_id || '');
      const elig = String(item?.eligibility || '').trim().toUpperCase();
      if (!isDecoyId(reqId) && elig === 'ELIGIBLE') {
        kept_311.push(toKeptRecord(item, fallbackBlock));
      } else {
        set_aside_311.push(toSetAsideRecord(item, fallbackBlock));
      }
    }
  }

  // 2. Derive authoritative case_status from kept_311 count
  const case_status: CaseStatus =
    kept_311.length > 0 ? 'CORROBORATED' : 'SILENT_BLOCK_FALLBACK';

  // 3. Normalize tract_context & borough
  const rawTract =
    raw.tract_context && typeof raw.tract_context === 'object' ? raw.tract_context : {};
  const borough = mapBorough(
    raw.borough || rawTract.borough,
    rawTract.county_name || raw.county_name
  );
  const severeBurdenRaw = Number(
    rawTract.severe_rent_burden_pct ?? raw.severe_rent_burden_pct ?? 33.1
  );
  const annualFilingsRaw = Number(
    rawTract.annual_modeled_filings ??
      rawTract.annual_filings_total ??
      raw.annual_filings_total ??
      384
  );

  const tract_context: TractContext = {
    census_tract_geoid: String(
      rawTract.census_tract_geoid ||
        rawTract.tract_geoid ||
        raw.census_tract_geoid ||
        '36005019700'
    ),
    severe_rent_burden_pct: Number.isFinite(severeBurdenRaw)
      ? Number(severeBurdenRaw.toFixed(1))
      : 33.1,
    annual_modeled_filings: Number.isFinite(annualFilingsRaw)
      ? Math.round(annualFilingsRaw)
      : 384,
    provenance:
      typeof rawTract.provenance === 'string' && rawTract.provenance.trim()
        ? rawTract.provenance
        : 'ACS rent burden is real Census data; eviction filings are modeled 4-quarter baselines.',
    borough,
    ...(rawTract.recent_block_activity
      ? { recent_block_activity: String(rawTract.recent_block_activity) }
      : set_aside_311.length > 0 && case_status === 'SILENT_BLOCK_FALLBACK'
        ? {
            recent_block_activity: `${set_aside_311.length} excluded (${set_aside_311[0].reason})`,
          }
        : {}),
  };

  // 4. Normalize statute (mapping ordinance_title -> title, raw_statute_text -> summary)
  const rawStatuteSource = Array.isArray(raw.statute)
    ? raw.statute[0]
    : raw.statute || (Array.isArray(raw.statutes) ? raw.statutes[0] : undefined) || {};
  const statute: StatuteMatch = {
    code_citation: String(
      rawStatuteSource.code_citation ||
        rawStatuteSource.citation ||
        'NYC Admin Code § 27-2005'
    ),
    title: String(
      rawStatuteSource.title ||
        rawStatuteSource.ordinance_title ||
        'Owner duty to repair & maintain safe premises'
    ),
    summary: String(
      rawStatuteSource.summary ||
        rawStatuteSource.raw_statute_text ||
        'Owner of a multiple dwelling must keep heating, plumbing, electrical systems, ceilings, and apartments in good repair and free from health hazards under the NYC Housing Maintenance Code and RPL § 235-b.'
    ),
    ...(Array.isArray(rawStatuteSource.related_citations)
      ? { related_citations: rawStatuteSource.related_citations }
      : {}),
  };

  // 5. Normalize funds (mapping administering_agency -> agency & fund_status -> status)
  const rawFundsList = Array.isArray(raw.funds)
    ? raw.funds
    : Array.isArray(raw.relief_funds)
      ? raw.relief_funds
      : [];

  let hasAssignedPrimary = rawFundsList.some(
    (f: any) =>
      f?.status === 'PRIMARY' && !(Boolean(f?.requires_open_habitability_case) && kept_311.length === 0)
  );

  const funds: FundMatch[] = rawFundsList.map((f: any): FundMatch => {
    const agency = String(f?.agency || f?.administering_agency || 'NYC HRA');
    const requiresOpen = Boolean(f?.requires_open_habitability_case);
    const rawStatusStr = String(f?.status || '').trim();
    const rawFundStatusStr = String(f?.fund_status || '').trim().toUpperCase();

    let status: FundStatus;
    if (requiresOpen && kept_311.length === 0) {
      status = 'INELIGIBLE_PENDING_311';
    } else if (
      rawStatusStr === 'PRIMARY' ||
      rawStatusStr === 'FALLBACK' ||
      rawStatusStr === 'INELIGIBLE_PENDING_311'
    ) {
      status = rawStatusStr;
    } else if (
      rawFundStatusStr.startsWith('NOT YET') ||
      rawFundStatusStr.includes('INELIGIBLE') ||
      rawFundStatusStr.includes('BLOCKED')
    ) {
      status = 'INELIGIBLE_PENDING_311';
    } else if (!hasAssignedPrimary) {
      hasAssignedPrimary = true;
      status = 'PRIMARY';
    } else {
      status = 'FALLBACK';
    }

    const defaultRationale =
      status === 'INELIGIBLE_PENDING_311'
        ? 'Blocked. requires_open_habitability_case = TRUE. No open residential 311 is on file for this block.'
        : status === 'PRIMARY'
          ? `Matched. requires_open_habitability_case = ${requiresOpen ? 'TRUE' : 'FALSE'}.`
          : `Eligible fallback. requires_open_habitability_case = ${requiresOpen ? 'TRUE' : 'FALSE'}.`;

    return {
      program_name: String(f?.program_name || f?.fund_name || 'NYC Emergency Rent Relief'),
      agency,
      ...(f?.coverage_note
        ? { coverage_note: String(f.coverage_note) }
        : f?.max_grant_usd
          ? { coverage_note: `${agency} · up to $${Number(f.max_grant_usd).toLocaleString()}` }
          : {}),
      requires_open_habitability_case: requiresOpen,
      status,
      rationale: String(f?.rationale || f?.eligibility_rationale || defaultRationale),
      intake_url: String(
        f?.intake_url || f?.application_url || 'https://www.nyc.gov/site/hra/help/one-shot-deal.page'
      ),
    };
  });

  if (funds.length === 0) {
    funds.push({
      program_name: 'NYC HRA One-Shot Deal Emergency Arrears',
      agency: 'NYC HRA',
      coverage_note: 'NYC HRA · emergency arrears grant, no 311 required',
      requires_open_habitability_case: false,
      status: 'PRIMARY',
      rationale: 'Matched. requires_open_habitability_case = FALSE. Emergency Housing Court arrears support.',
      intake_url: 'https://www.nyc.gov/site/hra/help/one-shot-deal.page',
    });
  } else if (!funds.some((f) => f.status === 'PRIMARY')) {
    const firstEligible = funds.find((f) => f.status !== 'INELIGIBLE_PENDING_311');
    if (firstEligible) {
      firstEligible.status = 'PRIMARY';
    }
  }

  const primaryFund =
    funds.find((f) => f.status === 'PRIMARY') ||
    funds.find((f) => f.status !== 'INELIGIBLE_PENDING_311') ||
    funds[0];

  // 6. Hearing & block metadata
  const hearingSummary =
    typeof raw.hearing_summary === 'string' && raw.hearing_summary.trim()
      ? raw.hearing_summary.trim()
      : 'Upcoming hearing (within 72h intake window)';
  const hearingParts = hearingSummary.split('(');
  const derivedCountdown = hearingParts[1]
    ? hearingParts[1].replace(')', '').trim()
    : 'within 72h';

  const blockLabel =
    (typeof raw.block_label === 'string' && raw.block_label.trim()) ||
    (kept_311[0]?.block_address
      ? `100-block near ${kept_311[0].block_address}`
      : set_aside_311[0]?.block_address
        ? `100-block near ${set_aside_311[0].block_address}`
        : `${borough} 100-block`);

  const evidentiary_boundary =
    typeof raw.evidentiary_boundary === 'string' && raw.evidentiary_boundary.trim()
      ? raw.evidentiary_boundary
      : case_status === 'CORROBORATED'
        ? "100-block 311 records corroborate block conditions, not apartment-level habitability. Not a substitute for an HPD inspection, and does not reflect the tenant's live Housing Court docket."
        : 'Zero open 311 matches does not prove the building is safe. The agent treats a quiet block in a high-burden tract as a signal of under-reporting, not of adequacy.';

  const courtInfo = BOROUGH_COURT_CONTACTS[borough] || BOROUGH_COURT_CONTACTS.Bronx;

  const attorney_memo_draft =
    typeof raw.attorney_memo_draft === 'string' && raw.attorney_memo_draft.trim()
      ? raw.attorney_memo_draft
      : case_status === 'CORROBORATED'
        ? `Re. ${hearingParts[0].trim()} nonpayment hearing, ${courtInfo.court_name}.\n\nPosture. Tenant reports active habitability hazards on ${blockLabel}. 311 corroborates open residential complaints at the 100-block level (${kept_311.map((k) => k.request_id).join(', ')}).\n\nProposed defense. Assert habitability defense under ${statute.code_citation} and move for rent-escrow stay under RPAPL § 755 pending HPD inspection.\n\nRelief parallel track. ${primaryFund.program_name} matched as primary relief.`
        : `Re. ${hearingParts[0].trim()} nonpayment appearance, ${courtInfo.court_name}.\n\nPosture. Tenant reports habitability hazards and arrears on ${blockLabel} (tract ${tract_context.census_tract_geoid}, ${tract_context.severe_rent_burden_pct}% severe rent burden). Zero open residential 311 records on file.\n\nProposed defense. Assert breach of warranty of habitability under RPL § 235-b and ${statute.code_citation}; request court-ordered HPD inspection while tenant files 311 today.\n\nRelief parallel track. Habitability-gated funds blocked pending open 311; routed immediately to ${primaryFund.program_name}.`;

  // 7. Normalize English Tenant Printout (guaranteed 4 checklist items + conditional 311 script)
  const rawPrintout =
    raw.tenant_printout && typeof raw.tenant_printout === 'object' ? raw.tenant_printout : {};

  const enChecklist = ensureFourChecklistItems(
    rawPrintout.monday_checklist,
    DEFAULT_CHECKLIST_EN,
    rawPrintout.checklist_details,
    'Bring physical copies or clear phone photos.'
  );

  const enScript =
    case_status === 'CORROBORATED'
      ? null
      : typeof rawPrintout.silent_block_311_script === 'string' &&
          rawPrintout.silent_block_311_script.trim()
        ? rawPrintout.silent_block_311_script.trim()
        : DEFAULT_311_SCRIPT_EN;

  const matchedFundPlainEn =
    typeof rawPrintout.matched_fund_plain === 'string' && rawPrintout.matched_fund_plain.trim()
      ? rawPrintout.matched_fund_plain
      : case_status === 'CORROBORATED'
        ? 'Covers emergency back rent when serious repair hazards are corroborated on your block.'
        : 'Covers emergency back rent to help stop eviction in Housing Court, even when no 311 complaint is open yet.';

  const tenant_printout: TenantPrintout = {
    ...rawPrintout,
    court_reminder:
      typeof rawPrintout.court_reminder === 'string' && rawPrintout.court_reminder.trim()
        ? rawPrintout.court_reminder
        : 'Do not sign a hallway agreement before you speak with your Right-to-Counsel attorney. Agreements signed in the hallway are hard to undo.',
    matched_fund_plain: matchedFundPlainEn,
    monday_checklist: enChecklist.items,
    silent_block_311_script: enScript,
    matched_fund_title:
      rawPrintout.matched_fund_title || primaryFund?.program_name || 'Emergency Rent Relief',
    packet_heading:
      rawPrintout.packet_heading || `Court morning · ${courtInfo.court_name}`,
    packet_subheading:
      rawPrintout.packet_subheading ||
      `${hearingSummary} · prepared by NYC Right-to-Counsel`,
    legal_aid_org: rawPrintout.legal_aid_org || courtInfo.legal_aid_org,
    legal_aid_phone: rawPrintout.legal_aid_phone || courtInfo.legal_aid_phone,
    help_center_phone: rawPrintout.help_center_phone || courtInfo.help_center_phone,
    help_center_name: rawPrintout.help_center_name || courtInfo.help_center_name,
    help_center_address: rawPrintout.help_center_address || courtInfo.help_center_address,
    checklist_details: enChecklist.details,
    ...(case_status === 'SILENT_BLOCK_FALLBACK'
      ? {
          script_hazard_highlight:
            rawPrintout.script_hazard_highlight || 'unsafe repair conditions',
          script_category_highlight:
            rawPrintout.script_category_highlight || 'HPD · UNSANITARY CONDITION',
        }
      : {}),
  };

  // 8. Normalize or auto-build Spanish Tenant Printout so EN | ES toggle ALWAYS works
  const rawPrintoutEs =
    raw.tenant_printout_es && typeof raw.tenant_printout_es === 'object'
      ? raw.tenant_printout_es
      : null;

  const esChecklist = ensureFourChecklistItems(
    rawPrintoutEs?.monday_checklist,
    DEFAULT_CHECKLIST_ES,
    rawPrintoutEs?.checklist_details,
    'Traiga copias físicas o fotos claras en su teléfono.'
  );

  const esScript =
    case_status === 'CORROBORATED'
      ? null
      : typeof rawPrintoutEs?.silent_block_311_script === 'string' &&
          rawPrintoutEs.silent_block_311_script.trim()
        ? rawPrintoutEs.silent_block_311_script.trim()
        : DEFAULT_311_SCRIPT_ES;

  const matchedFundPlainEs =
    typeof rawPrintoutEs?.matched_fund_plain === 'string' &&
    rawPrintoutEs.matched_fund_plain.trim()
      ? rawPrintoutEs.matched_fund_plain
      : case_status === 'CORROBORATED'
        ? `Usted precalifica para ${primaryFund?.program_name || 'ayuda de emergencia de alquiler'}, que cubre alquiler atrasado cuando existen problemas graves de reparación en su cuadra.`
        : `Usted precalifica para ${primaryFund?.program_name || 'ayuda de emergencia de alquiler'} para detener el desalojo en la Corte de Vivienda, incluso si aún no existe una queja 311 abierta.`;

  const tenant_printout_es: TenantPrintout = {
    ...(rawPrintoutEs || {}),
    court_reminder:
      typeof rawPrintoutEs?.court_reminder === 'string' && rawPrintoutEs.court_reminder.trim()
        ? rawPrintoutEs.court_reminder
        : 'No firme ningún acuerdo en el pasillo antes de hablar con su abogado gratuito de Derecho a un Abogado (Right-to-Counsel). Los acuerdos firmados en el pasillo son muy difíciles de anular.',
    matched_fund_plain: matchedFundPlainEs,
    monday_checklist: esChecklist.items,
    silent_block_311_script: esScript,
    matched_fund_title:
      rawPrintoutEs?.matched_fund_title ||
      tenant_printout.matched_fund_title ||
      primaryFund?.program_name ||
      'Ayuda de Emergencia para el Alquiler',
    packet_heading:
      rawPrintoutEs?.packet_heading || `Mañana de audiencia · ${courtInfo.court_name}`,
    packet_subheading:
      rawPrintoutEs?.packet_subheading ||
      `${hearingParts[0].trim()} · preparado por NYC Right-to-Counsel`,
    legal_aid_org: rawPrintoutEs?.legal_aid_org || tenant_printout.legal_aid_org,
    legal_aid_phone: rawPrintoutEs?.legal_aid_phone || tenant_printout.legal_aid_phone,
    help_center_phone: rawPrintoutEs?.help_center_phone || tenant_printout.help_center_phone,
    help_center_name:
      rawPrintoutEs?.help_center_name ||
      `${tenant_printout.help_center_name} (Atención en español)`,
    help_center_address: rawPrintoutEs?.help_center_address || tenant_printout.help_center_address,
    checklist_details: esChecklist.details,
    ...(case_status === 'SILENT_BLOCK_FALLBACK'
      ? {
          script_hazard_highlight:
            rawPrintoutEs?.script_hazard_highlight || 'condiciones graves de falta de reparación',
          script_category_highlight:
            rawPrintoutEs?.script_category_highlight || 'HPD · UNSANITARY CONDITION',
        }
      : {}),
  };

  return {
    ...raw,
    case_status,
    hearing_summary: hearingSummary,
    kept_311,
    set_aside_311,
    statute,
    funds,
    tract_context,
    evidentiary_boundary,
    attorney_memo_draft,
    tenant_printout,
    tenant_printout_es,
    tenant_name: raw.tenant_name || undefined,
    tenant_address: raw.tenant_address || undefined,
    case_id: raw.case_id || `RTC-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-01`,
    analyzed_seconds: raw.analyzed_seconds ?? 2.2,
    prepared_date: raw.prepared_date || new Date().toLocaleDateString('en-US'),
    block_label: blockLabel,
    borough,
    hearing_short: raw.hearing_short || hearingParts[0].trim().slice(0, 14),
    hearing_countdown: raw.hearing_countdown || derivedCountdown,
    hearing_urgent: raw.hearing_urgent ?? case_status === 'CORROBORATED',
    source_mode:
      raw.source_mode === 'LIVE_VERTEX_AGENT_ENGINE'
        ? 'LIVE_VERTEX_AGENT_ENGINE'
        : raw.source_mode === 'LIVE_ADK_AGENT'
        ? 'LIVE_ADK_AGENT'
        : 'DEMO_WEB_SERVICE',
    reasoning_engine_id: raw.reasoning_engine_id,
    agent_trace: raw.agent_trace,
    agent_summary: raw.agent_summary,
    tables_queried: raw.tables_queried,
    tools_called: raw.tools_called,
  };
}
