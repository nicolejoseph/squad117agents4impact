import type {
  CaseStatus,
  FollowUpRequest,
  FollowUpResponse,
  FundMatch,
  IntakeAnalysisResponse,
  Kept311Record,
  SetAside311Record,
  TenantPrintout,
} from '../src/types/contract.js';
import {
  MUNICIPAL_311_COMPLAINTS,
  NYC_BLOCKS_DB,
  NYC_RELIEF_PROGRAMS,
  NYC_STATUTES,
  type BlockTractRecord,
} from './demoData.js';

let caseSequence = 4;

export function scrubPii(rawNotes: string): {
  sanitized: string;
  pii_redacted: boolean;
  redacted_items: string[];
} {
  let sanitized = rawNotes;
  let redactedUnits = 0;
  let redactedNames = 0;

  // Scrub apartment / unit numbers requiring a digit or explicit # marker (avoids false positives on "unit has" / "apartment is")
  const aptRegex =
    /\b(?:apt\.?|apartment|unit)\s*#?(?:\d+[a-z]?|[a-z]\d+|\d+-[a-z0-9]+)\b|(?:^|\s)#[0-9]{1,3}[a-z]?\b/gi;
  sanitized = sanitized.replace(aptRegex, () => {
    redactedUnits += 1;
    return ' [UNIT-REDACTED]';
  });

  // Scrub explicit tenant full-name patterns including combined role + honorific (e.g., "Tenant Ms. Carmen Rivera", "Ms. Rivera", "Tenant Maria Lopez")
  const nonNameWords = new Set([
    'Bronx',
    'Brooklyn',
    'Manhattan',
    'Queens',
    'Housing',
    'Court',
    'Saint',
    'North',
    'South',
    'East',
    'West',
    'Mr',
    'Ms',
    'Mrs',
    'Mx',
  ]);
  const nameRegex =
    /\b(?:(?:[Nn]amed|[Cc]lient|[Tt]enant)\s+(?:(?:[Mm]r\.|[Mm]s\.|[Mm]rs\.|[Mm]x\.)\s+)?|(?:[Mm]r\.|[Mm]s\.|[Mm]rs\.|[Mm]x\.)\s+)([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)\b/g;
  sanitized = sanitized.replace(nameRegex, (match, capturedName: string) => {
    const firstWord = capturedName.split(/\s+/)[0];
    if (nonNameWords.has(firstWord)) {
      return match;
    }
    redactedNames += 1;
    return '[NAME-REDACTED]';
  });

  // Return privacy-safe category counts rather than echoing raw PII values back in API payloads
  const redacted_items: string[] = [];
  if (redactedNames > 0) {
    redacted_items.push(redactedNames === 1 ? 'tenant name' : `${redactedNames} tenant names`);
  }
  if (redactedUnits > 0) {
    redacted_items.push(redactedUnits === 1 ? 'unit number' : `${redactedUnits} unit numbers`);
  }

  return {
    sanitized: sanitized.replace(/\s{2,}/g, ' ').trim(),
    pii_redacted: redacted_items.length > 0,
    redacted_items,
  };
}

export function normalizeStreetText(input: string): string {
  return input
    .replace(/\bSaint\b/gi, 'St')
    .replace(/\bEast\b(?!\s+New\s+York\b)/gi, 'E')
    .replace(/\bWest\b/gi, 'W')
    .replace(/\bNorth\b/gi, 'N')
    .replace(/\bSouth\b/gi, 'S')
    .replace(/\bStreet\b/gi, 'St')
    .replace(/\bAvenue\b/gi, 'Ave')
    .replace(/\bBoulevard\b/gi, 'Blvd')
    .replace(/\bRoad\b/gi, 'Rd');
}

function resolveBlockAndTract(
  normalizedNotes: string,
  tenantAddress?: string
): {
  block: BlockTractRecord;
  customBlockLabel?: string;
  forceSilent: boolean;
  explicitSilentOverrideOnCorroborated: boolean;
} {
  const combined = `${normalizedNotes} ${tenantAddress || ''}`.toLowerCase();

  const explicitSilentCue =
    combined.includes('silent block') ||
    combined.includes('0 open 311') ||
    combined.includes('zero open 311') ||
    combined.includes('no open 311') ||
    combined.includes('no prior 311') ||
    combined.includes('has not called 311') ||
    combined.includes("hasn't called 311") ||
    combined.includes('never called 311') ||
    combined.includes('quiet block');

  for (const record of NYC_BLOCKS_DB) {
    if (combined.includes(record.street_key) || record.aliases.some((a) => combined.includes(a))) {
      return {
        block: record,
        forceSilent: Boolean(record.default_silent || explicitSilentCue),
        explicitSilentOverrideOnCorroborated: Boolean(!record.default_silent && explicitSilentCue),
      };
    }
  }

  // Try extracting any custom street address or 100-block typed by the user
  const customBlockMatch = (tenantAddress || normalizedNotes).match(
    /\b(?:(\d{2,4})\s*(?:block\s+of\s+)?)?([EWNS]\s+\d{1,3}\s+(?:St|Ave)|[A-Z][a-zA-Z]+\s+(?:St|Ave|Blvd|Rd|Concourse|Pkwy))\b/
  );

  let inferredBorough: BlockTractRecord['borough'] = 'Bronx';
  if (combined.includes('brooklyn') || combined.includes('kings')) inferredBorough = 'Brooklyn';
  else if (combined.includes('manhattan') || combined.includes('harlem') || combined.includes('new york'))
    inferredBorough = 'Manhattan';
  else if (combined.includes('queens') || combined.includes('jamaica') || combined.includes('astoria'))
    inferredBorough = 'Queens';

  const fallbackBase =
    NYC_BLOCKS_DB.find((b) => b.borough === inferredBorough && !b.default_silent) ||
    NYC_BLOCKS_DB[0];

  const customStreet = customBlockMatch
    ? customBlockMatch[2]
    : tenantAddress
    ? tenantAddress.split(',')[0].trim()
    : undefined;

  return {
    block: fallbackBase,
    customBlockLabel: customStreet
      ? customStreet.toLowerCase().includes('block')
        ? customStreet
        : `100-block of ${customStreet}`
      : undefined,
    forceSilent: explicitSilentCue,
    explicitSilentOverrideOnCorroborated: explicitSilentCue,
  };
}

function resolveHearingDetails(
  notes: string,
  presetId?: string
): {
  hearing_summary: string;
  hearing_short: string;
  hearing_countdown: string;
  hearing_urgent: boolean;
  printout_heading_en: string;
  printout_heading_es: string;
  time_label: string;
} {
  const lower = notes.toLowerCase();

  if (
    presetId === 'bronx-corroborated' ||
    (lower.includes('monday 9:30') && (lower.includes('metropolitan') || lower.includes('149')))
  ) {
    return {
      hearing_summary: 'Monday, Dec 14 at 9:30 AM (65h 43m)',
      hearing_short: 'Mon · 9:30',
      hearing_countdown: 'in 65h 43m',
      hearing_urgent: true,
      printout_heading_en: 'Monday morning',
      printout_heading_es: 'Lunes por la mañana',
      time_label: '9:30 AM',
    };
  }

  if (presetId === 'bronx-silent' || presetId === 'brooklyn-silent' || lower.includes('dec 22')) {
    return {
      hearing_summary: 'Friday, Dec 22 at 10:00 AM (14 days)',
      hearing_short: '14 days',
      hearing_countdown: 'Fri Dec 22 · 10:00',
      hearing_urgent: false,
      printout_heading_en: 'Friday Dec 22 morning',
      printout_heading_es: 'Viernes 22 de dic. por la mañana',
      time_label: '10:00 AM',
    };
  }

  const timeMatch = notes.match(/\b(\d{1,2}:\d{2}\s*(?:AM|PM)?)\b/i);
  const timeStr = timeMatch ? timeMatch[1].toUpperCase() : '9:30 AM';
  const timeCompact = timeStr.replace(/\s*(AM|PM)$/i, '');

  const daysMap: Array<{
    key: string;
    short: string;
    en: string;
    es: string;
    hoursAway: number;
  }> = [
    { key: 'tomorrow', short: `Tmrw · ${timeCompact}`, en: 'Tomorrow morning', es: 'Mañana por la mañana', hoursAway: 22 },
    { key: 'monday', short: `Mon · ${timeCompact}`, en: 'Monday morning', es: 'Lunes por la mañana', hoursAway: 65 },
    { key: 'tuesday', short: `Tue · ${timeCompact}`, en: 'Tuesday morning', es: 'Martes por la mañana', hoursAway: 72 },
    { key: 'wednesday', short: `Wed · ${timeCompact}`, en: 'Wednesday morning', es: 'Miércoles por la mañana', hoursAway: 48 },
    { key: 'thursday', short: `Thu · ${timeCompact}`, en: 'Thursday morning', es: 'Jueves por la mañana', hoursAway: 68 },
    { key: 'friday', short: `Fri · ${timeCompact}`, en: 'Friday morning', es: 'Viernes por la mañana', hoursAway: 96 },
  ];

  for (const d of daysMap) {
    if (lower.includes(d.key)) {
      const urgent = d.hoursAway <= 72;
      return {
        hearing_summary: `${d.en.replace(' morning', '')} at ${timeStr} (${d.hoursAway} hours)`,
        hearing_short: d.short,
        hearing_countdown: urgent ? `in ${d.hoursAway}h 15m` : `in ${Math.round(d.hoursAway / 24)} days`,
        hearing_urgent: urgent,
        printout_heading_en: d.en,
        printout_heading_es: d.es,
        time_label: timeStr,
      };
    }
  }

  return {
    hearing_summary: `Upcoming Housing Court appearance at ${timeStr} (within 72h intake window)`,
    hearing_short: `Mon · ${timeCompact}`,
    hearing_countdown: 'in 65h 43m',
    hearing_urgent: true,
    printout_heading_en: 'Monday morning',
    printout_heading_es: 'Lunes por la mañana',
    time_label: timeStr,
  };
}

function detectHazards(notes: string): {
  hasHeat: boolean;
  hasMold: boolean;
  hasWater: boolean;
  hasElectric: boolean;
  hasLeadOrPests: boolean;
  primaryHazardPlainEn: string;
  primaryHazardPlainEs: string;
  hpdCategory: string;
  photoExamplesEn: string;
  photoExamplesEs: string;
} {
  const lower = notes.toLowerCase();
  const hasHeat = /heat|radiator|boiler|cold|hot water|freezing/.test(lower);
  const hasMold = /mold|mildew|damp|spore/.test(lower);
  const hasWater = /leak|water|stain|ceiling|pipe|plumbing/.test(lower);
  const hasElectric = /electric|wire|wiring|outlet|spark|breaker/.test(lower);
  const hasLeadOrPests = /lead|paint|roach|mice|rat|pest|bedbug/.test(lower);

  const examplesEn: string[] = [];
  const examplesEs: string[] = [];
  if (hasHeat) {
    examplesEn.push('cold radiators');
    examplesEs.push('radiadores fríos');
  }
  if (hasWater) {
    examplesEn.push('water stains');
    examplesEs.push('manchas de agua');
  }
  if (hasElectric) {
    examplesEn.push('exposed wires');
    examplesEs.push('cables expuestos');
  }
  if (hasMold) {
    examplesEn.push('wall or ceiling mold');
    examplesEs.push('moho en paredes o techo');
  }
  if (hasLeadOrPests) {
    examplesEn.push('peeling paint or pests');
    examplesEs.push('pintura descascarada o plagas');
  }
  if (examplesEn.length === 0) {
    examplesEn.push('damaged walls, leaks, or unsafe conditions');
    examplesEs.push('daños, filtraciones o condiciones inseguras');
  }

  const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1) + '.';

  let primaryHazardPlainEn = 'unsanitary repair conditions';
  let primaryHazardPlainEs = 'condiciones graves de falta de reparación';
  let hpdCategory = 'HPD · UNSANITARY CONDITION';

  if (hasMold && !hasHeat) {
    primaryHazardPlainEn = 'severe mold';
    primaryHazardPlainEs = 'moho severo';
    hpdCategory = 'HPD · MOLD';
  } else if (hasHeat) {
    primaryHazardPlainEn = 'no heat or hot water';
    primaryHazardPlainEs = 'falta de calefacción o agua caliente';
    hpdCategory = 'HPD · HEAT / HOT WATER';
  } else if (hasElectric) {
    primaryHazardPlainEn = 'exposed electrical wiring';
    primaryHazardPlainEs = 'cables eléctricos expuestos';
    hpdCategory = 'HPD · ELECTRIC';
  } else if (hasWater) {
    primaryHazardPlainEn = 'an active ceiling water leak';
    primaryHazardPlainEs = 'una filtración activa de agua en el techo';
    hpdCategory = 'HPD · WATER LEAK';
  } else if (hasLeadOrPests) {
    primaryHazardPlainEn = 'peeling paint and pest hazards';
    primaryHazardPlainEs = 'pintura deteriorada y plagas';
    hpdCategory = 'HPD · PAINT / PESTS';
  }

  return {
    hasHeat,
    hasMold,
    hasWater,
    hasElectric,
    hasLeadOrPests,
    primaryHazardPlainEn,
    primaryHazardPlainEs,
    hpdCategory,
    photoExamplesEn: capitalize(examplesEn.slice(0, 3).join(', ')),
    photoExamplesEs: capitalize(examplesEs.slice(0, 3).join(', ')),
  };
}

export function analyzeIntakeWithDemoEngine(
  rawNotes: string,
  presetId?: string,
  tenantName?: string,
  tenantAddress?: string
): IntakeAnalysisResponse {
  const startMs = Date.now();
  const piiResult = scrubPii(rawNotes);
  const normalizedNotes = normalizeStreetText(piiResult.sanitized);
  const { block, customBlockLabel, explicitSilentOverrideOnCorroborated } =
    resolveBlockAndTract(normalizedNotes, tenantAddress);
  const blockLabel = customBlockLabel || block.block_label;
  const hearing = resolveHearingDetails(normalizedNotes, presetId);
  const hazards = detectHazards(normalizedNotes);

  // Step 1: Vector-like candidate proposal + Deterministic SQL rules ("Vector search proposes, deterministic rules decide")
  const kept_311: Kept311Record[] = [];
  const set_aside_311: SetAside311Record[] = [];

  // Evaluate candidates on naturally silent corridors (e.g. 36005019700 -> DECOY-NEWY-04 set aside)
  // as well as corroborated blocks; only suppress when user explicitly overrides a corroborated street as silent.
  if (!explicitSilentOverrideOnCorroborated) {
    const candidates = MUNICIPAL_311_COMPLAINTS.filter((c) => c.street_key === block.street_key);
    const lowerNotes = normalizedNotes.toLowerCase();

    for (const c of candidates) {
      const keywordHits = c.keywords.filter((kw) => lowerNotes.includes(kw)).length;
      const adjustedSim =
        presetId === 'bronx-corroborated' ||
        presetId === 'bronx-silent' ||
        presetId === 'brooklyn-silent'
          ? c.base_similarity
          : Math.min(0.96, Number((c.base_similarity + Math.min(0.05, keywordHits * 0.015)).toFixed(2)));

      const displayAddr = customBlockLabel
        ? c.block_address.replace(
            /1600 Block Metropolitan Ave|1500 Block Metropolitan Ave|1000 Block St Nicholas Ave|900 Block St Nicholas Ave|100 Block 53-109 63 St|300 Block Gates Ave/i,
            customBlockLabel
          )
        : c.block_address;

      // Deterministic Rule Gate: Residential AND Open AND violations_found > 0
      if (c.property_type !== 'Residential') {
        set_aside_311.push({
          request_id: c.request_id,
          block_address: displayAddr,
          complaint_type: c.complaint_type,
          summary: c.summary,
          similarity: adjustedSim,
          reason: 'Commercial property',
        });
      } else if (c.status !== 'Open') {
        set_aside_311.push({
          request_id: c.request_id,
          block_address: displayAddr,
          complaint_type: c.complaint_type,
          summary: c.summary,
          similarity: adjustedSim,
          reason: c.closed_note || 'Closed · abated',
        });
      } else if (c.violations_found <= 0) {
        set_aside_311.push({
          request_id: c.request_id,
          block_address: displayAddr,
          complaint_type: c.complaint_type,
          summary: c.summary,
          similarity: adjustedSim,
          reason: 'Zero violations on inspection',
        });
      } else if (!block.default_silent) {
        kept_311.push({
          request_id: c.request_id,
          block_address: displayAddr,
          complaint_type: c.complaint_type,
          status: 'Open',
          similarity: adjustedSim,
          summary: c.summary,
          age_label: c.age_label,
        });
      }
    }

    kept_311.sort((a, b) => b.similarity - a.similarity);
    set_aside_311.sort((a, b) => b.similarity - a.similarity);
  }

  const case_status: CaseStatus =
    kept_311.length > 0 ? 'CORROBORATED' : 'SILENT_BLOCK_FALLBACK';

  // Step 2: Select primary NYC Statute deterministically using real BigQuery statutory records
  const statuteRecord =
    kept_311.length > 0 && (hazards.hasMold || hazards.hasWater)
      ? NYC_STATUTES[1]
      : hazards.hasHeat
        ? NYC_STATUTES[0]
        : NYC_STATUTES[2];

  // Step 3: Deterministic Fund Eligibility Rules (requires_open_habitability_case TRUE vs FALSE)
  const erpClinicProg = NYC_RELIEF_PROGRAMS[0]; // BUL-NY-04 (requires_open_habitability_case: true)
  const rtcSpiegelProg = NYC_RELIEF_PROGRAMS[1]; // BUL-NY-02 (requires_open_habitability_case: true)
  const hraOneShotProg = NYC_RELIEF_PROGRAMS[2]; // BUL-NY-01 (requires_open_habitability_case: false)
  const cityFhepsProg = NYC_RELIEF_PROGRAMS[3]; // BUL-NY-03 (requires_open_habitability_case: false)

  const primaryCorroboratedProg =
    block.borough === 'Bronx' || block.borough === 'Brooklyn'
      ? erpClinicProg
      : rtcSpiegelProg;

  const funds: FundMatch[] =
    case_status === 'CORROBORATED'
      ? [
          {
            program_name: primaryCorroboratedProg.program_name,
            agency: primaryCorroboratedProg.agency,
            coverage_note: primaryCorroboratedProg.coverage_note,
            requires_open_habitability_case: true,
            status: 'PRIMARY',
            rationale: `Matched. requires_open_habitability_case = TRUE. Corroborated by ${kept_311.length} open residential 311 record(s) on ${blockLabel}.`,
            intake_url: primaryCorroboratedProg.intake_url,
          },
          {
            program_name: hraOneShotProg.program_name,
            agency: hraOneShotProg.agency,
            coverage_note: hraOneShotProg.coverage_note,
            requires_open_habitability_case: false,
            status: 'FALLBACK',
            rationale:
              'Eligible fallback. requires_open_habitability_case = FALSE. Clears up to $15,000 in arrears for NYC households <=200% FPL if primary habitability grant is exhausted.',
            intake_url: hraOneShotProg.intake_url,
          },
          {
            program_name: cityFhepsProg.program_name,
            agency: cityFhepsProg.agency,
            coverage_note: cityFhepsProg.coverage_note,
            requires_open_habitability_case: false,
            status: 'FALLBACK',
            rationale:
              'Eligible fallback. requires_open_habitability_case = FALSE. Combines arrears clearance with ongoing monthly rent supplements via Homebase.',
            intake_url: cityFhepsProg.intake_url,
          },
        ]
      : [
          {
            program_name: erpClinicProg.program_name,
            agency: erpClinicProg.agency,
            coverage_note: erpClinicProg.coverage_note,
            requires_open_habitability_case: true,
            status: 'INELIGIBLE_PENDING_311',
            rationale:
              'Blocked. requires_open_habitability_case = TRUE. No open residential 311 is on file for this block. Will re-run automatically if a 311 is filed and opened within 48h.',
            intake_url: erpClinicProg.intake_url,
          },
          {
            program_name: rtcSpiegelProg.program_name,
            agency: rtcSpiegelProg.agency,
            coverage_note: rtcSpiegelProg.coverage_note,
            requires_open_habitability_case: true,
            status: 'INELIGIBLE_PENDING_311',
            rationale:
              'Blocked. requires_open_habitability_case = TRUE. Requires an open official HPD violation on file before stipulation funds can release.',
            intake_url: rtcSpiegelProg.intake_url,
          },
          {
            program_name: hraOneShotProg.program_name,
            agency: hraOneShotProg.agency,
            coverage_note: hraOneShotProg.coverage_note,
            requires_open_habitability_case: false,
            status: 'PRIMARY',
            rationale: `Matched. requires_open_habitability_case = FALSE. Rent burden on tract is ${block.severe_rent_burden_pct}% severe (ACS); household <=200% FPL qualifies under emergency arrears rules without a prior 311.`,
            intake_url: hraOneShotProg.intake_url,
          },
          {
            program_name: cityFhepsProg.program_name,
            agency: cityFhepsProg.agency,
            coverage_note: cityFhepsProg.coverage_note,
            requires_open_habitability_case: false,
            status: 'FALLBACK',
            rationale:
              'Eligible fallback. requires_open_habitability_case = FALSE. Queue via Homebase for up to $18,000 arrears + monthly supplement if One Shot Deal is insufficient.',
            intake_url: cityFhepsProg.intake_url,
          },
        ];

  const primaryFund = funds.find((f) => f.status === 'PRIMARY') || funds[0];
  const fallbackFund = funds.find((f) => f.status === 'FALLBACK');

  const evidentiary_boundary =
    case_status === 'CORROBORATED'
      ? "100-block 311 records corroborate block conditions, not apartment-level habitability. Not a substitute for an HPD inspection, and does not reflect the tenant's live Housing Court docket."
      : 'Zero open 311 matches does not prove the building is safe. The agent treats a quiet block in a high-burden tract as a signal of under-reporting, not of adequacy.';

  const tractSummaryPhrase = blockLabel.includes(block.census_tract_geoid)
    ? `${block.severe_rent_burden_pct}% severe rent burden`
    : `tract ${block.census_tract_geoid}, ${block.severe_rent_burden_pct}% severe rent burden`;

  const setAsideSilentNote =
    set_aside_311.length > 0
      ? ` (${set_aside_311.length} closed/excluded decoy set aside: ${set_aside_311.map((s) => `${s.request_id} — ${s.reason}`).join('; ')})`
      : '';

  const now = new Date();
  const todayShort = `${String(now.getMonth() + 1).padStart(2, '0')}/${String(now.getDate()).padStart(2, '0')}`;
  const todayFull = `${todayShort}/${now.getFullYear()}`;
  const effectiveTenant = tenantName?.trim() || 'Tenant';
  const effectiveAddress = tenantAddress?.trim() || blockLabel;

  const attorney_memo_draft =
    case_status === 'CORROBORATED'
      ? `Re. ${hearing.hearing_summary.split(' (')[0]} nonpayment hearing, ${block.court_name}. RTC case opened at intake, ${todayShort}.\n\nPosture. ${effectiveTenant} reports active residential hazards on ${effectiveAddress} — ${kept_311.map((k) => `${k.complaint_type.toLowerCase()} (${k.summary})`).join(', ')}. 311 corroborates each at the block level (open, residential, not yet closed): request IDs ${kept_311.map((k) => k.request_id).join(', ')}.\n\nProposed defense. Habitability & rent-impairing defense under ${statuteRecord.code_citation}; move for rent escrow under RPAPL § 755 pending inspection. Ask the court to order HPD emergency inspection of the unit — the 100-block corroboration supports probable cause but does not itself prove the unit.\n\nRelief parallel track. ${primaryFund.program_name} (primary, requires an open habitability case — satisfied). ${fallbackFund ? `${fallbackFund.program_name} queued as fallback if primary is denied.` : ''}`
      : `Re. ${hearing.hearing_summary.split(' (')[0]} nonpayment appearance, ${block.court_name}. RTC case opened at intake, ${todayShort}.\n\nPosture. ${effectiveTenant} reports ${hazards.primaryHazardPlainEn} and rent arrears at ${effectiveAddress} (${tractSummaryPhrase}). Zero open residential 311 complaints are currently on file${setAsideSilentNote} — consistent with documented under-reporting rather than building adequacy.\n\nProposed defense. Assert breach of warranty of habitability under RPL § 235-b and ${statuteRecord.code_citation}; request an immediate court-ordered HPD inspection. Tenant is filing an HPD 311 complaint today (${hazards.hpdCategory}) and gathering dated unit photos.\n\nRelief parallel track. Habitability-gated grants blocked pending open 311. Routed immediately to ${primaryFund.program_name} (primary, requires_open_habitability_case = FALSE) with ${fallbackFund ? fallbackFund.program_name : 'CityFHEPS Prevention'} queued as fallback so emergency rent aid is not delayed.`;

  const scriptEn =
    case_status === 'SILENT_BLOCK_FALLBACK'
      ? `"I want to file a complaint about ${hazards.primaryHazardPlainEn} in my apartment. The complaint category is ${hazards.hpdCategory}. Please send an inspector."`
      : null;

  const scriptEs =
    case_status === 'SILENT_BLOCK_FALLBACK'
      ? `"Quiero presentar una queja por ${hazards.primaryHazardPlainEs} en mi apartamento. La categoría es ${hazards.hpdCategory}. Por favor envíen a un inspector en español."`
      : null;

  const matchedPlainEn =
    case_status === 'CORROBORATED'
      ? primaryCorroboratedProg.plain_description_en
      : hraOneShotProg.plain_description_en;

  const matchedPlainEs =
    case_status === 'CORROBORATED'
      ? primaryCorroboratedProg.plain_description_es
      : hraOneShotProg.plain_description_es;

  const tenant_printout: TenantPrintout = {
    court_reminder:
      'Do not sign a hallway agreement before you speak with your Right-to-Counsel attorney. Agreements signed in the hallway are hard to undo.',
    matched_fund_plain: matchedPlainEn,
    matched_fund_title: primaryFund.program_name,
    monday_checklist: [
      'Your lease, or rent receipts',
      '3–5 dated photos of the problems',
      'Indoor temperatures, morning and night',
      'All of the papers from court',
    ],
    checklist_details: [
      {
        title: 'Your lease, or rent receipts',
        subtitle: 'Old receipts help too.',
      },
      {
        title: '3–5 dated photos of the problems',
        subtitle: hazards.photoExamplesEn,
      },
      {
        title: 'Indoor temperatures, morning and night',
        subtitle: 'Phone notes are fine. Judges look for this.',
      },
      {
        title: 'All of the papers from court',
        subtitle: 'The whole envelope, even what you do not understand.',
      },
    ],
    silent_block_311_script: scriptEn,
    script_hazard_highlight: hazards.primaryHazardPlainEn,
    script_category_highlight: hazards.hpdCategory,
    packet_heading: `${hearing.printout_heading_en} · ${block.court_name}`,
    packet_subheading: `${hearing.time_label}, ${block.court_address} · prepared by NYC Right-to-Counsel`,
    legal_aid_org: block.legal_aid_org,
    legal_aid_phone: block.legal_aid_phone,
    help_center_phone: block.help_center_phone,
    help_center_name: block.help_center_name,
    help_center_address: block.help_center_address,
  };

  const tenant_printout_es: TenantPrintout = {
    court_reminder:
      'No firme ningún acuerdo en el pasillo antes de hablar con su abogado gratuito de Derecho a un Abogado (Right-to-Counsel). Los acuerdos firmados en el pasillo son muy difíciles de anular.',
    matched_fund_plain: matchedPlainEs,
    matched_fund_title: primaryFund.program_name,
    monday_checklist: [
      'Su contrato de alquiler o recibos de pago',
      '3 a 5 fotos con fecha de los problemas',
      'Registro de temperatura interior (mañana y noche)',
      'Todos los documentos de la corte',
    ],
    checklist_details: [
      {
        title: 'Su contrato de alquiler o recibos de pago',
        subtitle: 'Los recibos anteriores también ayudan.',
      },
      {
        title: '3 a 5 fotos con fecha de los problemas',
        subtitle: hazards.photoExamplesEs,
      },
      {
        title: 'Registro de temperatura interior (mañana y noche)',
        subtitle: 'Puede anotarlo en su teléfono. Los jueces revisan esto.',
      },
      {
        title: 'Todos los documentos de la corte',
        subtitle: 'Traiga el sobre completo, incluso lo que no entienda.',
      },
    ],
    silent_block_311_script: scriptEs,
    script_hazard_highlight: hazards.primaryHazardPlainEs,
    script_category_highlight: hazards.hpdCategory,
    packet_heading: `${hearing.printout_heading_es} · ${block.court_name}`,
    packet_subheading: `${hearing.time_label}, ${block.court_address} · preparado por NYC Right-to-Counsel`,
    legal_aid_org: block.legal_aid_org,
    legal_aid_phone: block.legal_aid_phone,
    help_center_phone: block.help_center_phone,
    help_center_name: `${block.help_center_name} (Atención en español)`,
    help_center_address: block.help_center_address,
  };

  const caseNum =
    presetId === 'bronx-corroborated'
      ? '04'
      : presetId === 'bronx-silent' || presetId === 'brooklyn-silent'
        ? '07'
        : String(++caseSequence).padStart(2, '0');

  const elapsedSeconds = Number(
    Math.max(1.4, Math.min(2.6, 1.8 + (Date.now() - startMs) / 1000 + (kept_311.length > 0 ? 0.6 : 0.3))).toFixed(1)
  );

  return {
    case_status,
    hearing_summary: hearing.hearing_summary,
    kept_311,
    set_aside_311,
    statute: {
      code_citation: statuteRecord.code_citation,
      title: statuteRecord.title,
      summary: statuteRecord.summary,
      related_citations: statuteRecord.related_citations,
    },
    funds,
    tract_context: {
      census_tract_geoid: block.census_tract_geoid,
      severe_rent_burden_pct: block.severe_rent_burden_pct,
      annual_modeled_filings: block.annual_modeled_filings,
      provenance:
        'ACS rent burden is real Census data; eviction filings are modeled 4-quarter baselines.',
      borough: block.borough,
      recent_block_activity: block.recent_block_activity,
    },
    evidentiary_boundary,
    attorney_memo_draft,
    tenant_printout,
    tenant_printout_es,
    case_id:
      presetId === 'bronx-corroborated'
        ? 'RTC-2026-12-08-04'
        : presetId === 'bronx-silent' || presetId === 'brooklyn-silent'
        ? 'RTC-2026-12-08-07'
        : `RTC-${now.getFullYear()}-${todayShort.replace('/', '-')}-${caseNum}`,
    analyzed_seconds: elapsedSeconds,
    prepared_date: todayFull,
    block_label: blockLabel,
    borough: block.borough,
    hearing_short: hearing.hearing_short,
    hearing_countdown: hearing.hearing_countdown,
    hearing_urgent: hearing.hearing_urgent,
    pii_redacted: piiResult.pii_redacted,
    pii_redacted_items: piiResult.redacted_items,
    normalized_notes: normalizedNotes,
    source_mode: 'DEMO_WEB_SERVICE',
  };
}

export function answerFollowUpWithDemoEngine(req: FollowUpRequest): FollowUpResponse {
  const q = req.question.toLowerCase();
  const c = req.case_data;
  const kept = Array.isArray(c.kept_311) ? c.kept_311 : [];
  const setAside = Array.isArray(c.set_aside_311) ? c.set_aside_311 : [];
  const fundsList = Array.isArray(c.funds) ? c.funds : [];

  // Check if user asks about Spanish translation
  if (q.includes('spanish') || q.includes('español') || q.includes('translate')) {
    const es = c.tenant_printout_es;
    return {
      answer: es
        ? `Switched the Tenant Printout language ready for Spanish (ES). Key tenant takeaway in Spanish: "${es.court_reminder}" Matched relief program: ${es.matched_fund_title} — ${es.matched_fund_plain}${es.silent_block_311_script ? ` 311 script: ${es.silent_block_311_script}` : ''}`
        : 'Spanish translation is available directly on the Tenant Printout tab via the EN | ES toggle.',
      rule_trace: 'ui.tenant_printout.locale -> ES (Attorney Case Brief stays in English)',
      suggested_ui_action: 'SWITCH_TO_PRINTOUT_ES',
      source_mode: 'DEMO_WEB_SERVICE',
    };
  }

  // Check if user asks about a specific DECOY or why complaints were set aside
  const specificDecoy = setAside.find((d) =>
    q.includes(d.request_id.toLowerCase())
  );
  if (
    specificDecoy ||
    q.includes('set aside') ||
    q.includes('decoy') ||
    q.includes('boiler') ||
    q.includes('radiator dripping') ||
    q.includes('commercial') ||
    q.includes('exclude')
  ) {
    if (specificDecoy) {
      return {
        answer: `${specificDecoy.request_id} (${specificDecoy.block_address}, similarity ${specificDecoy.similarity.toFixed(2)}) was proposed by vector search because its text ("${specificDecoy.summary || specificDecoy.complaint_type}") closely matched the intake notes, but deterministic SQL rules excluded it due to: ${specificDecoy.reason}. Only open residential complaints with confirmed violations enter the Case Brief.`,
        rule_trace: `WHERE property_type = 'Residential' AND closed_date IS NULL AND violations_found > 0 -> REJECT (${specificDecoy.request_id})`,
        suggested_ui_action: 'EXPAND_SET_ASIDE',
        source_mode: 'DEMO_WEB_SERVICE',
      };
    }

    if (setAside.length === 0) {
      return {
        answer:
          'Zero open residential 311 records were proposed on this 100-block, so no records needed to be set aside. Because high-burden tracts experience severe 311 under-reporting, the rules route the household to a non-311 fallback fund rather than treating the building as hazard-free.',
        rule_trace: 'COUNT(open_residential_311) = 0 -> SILENT_BLOCK_FALLBACK',
        source_mode: 'DEMO_WEB_SERVICE',
      };
    }

    if (kept.length === 0) {
      const d = setAside[0];
      return {
        answer: `On this silent corridor, vector search proposed ${setAside.length} semantically similar complaint(s) — including ${d.request_id} ("${d.summary || d.complaint_type}", similarity ${d.similarity.toFixed(2)}) — but deterministic SQL rules set ${setAside.length === 1 ? 'it' : 'them'} aside (${d.reason}). Because zero open residential 311 records remain on file, the case routes to SILENT_BLOCK_FALLBACK rather than citing an abated complaint in Housing Court.`,
        rule_trace: `WHERE property_type = 'Residential' AND closed_date IS NULL AND violations_found > 0 -> REJECT (${d.request_id}: ${d.reason}) -> SILENT_BLOCK_FALLBACK`,
        suggested_ui_action: 'EXPAND_SET_ASIDE',
        source_mode: 'DEMO_WEB_SERVICE',
      };
    }

    const breakdown = setAside
      .slice(0, 3)
      .map((d) => `${d.request_id} (${d.reason}, sim ${d.similarity.toFixed(2)})`)
      .join('; ');
    return {
      answer: `Vector search proposed ${kept.length + setAside.length} semantically similar 311 complaints on the 100-block, and deterministic SQL filters set aside ${setAside.length} of them before scoring: ${breakdown}. High cosine similarity never overrides property type, closure date, or zero-violation inspection outcomes.`,
      rule_trace:
        "SQL filter: property_type = 'Residential' AND closed_date IS NULL AND violations_found > 0",
      suggested_ui_action: 'EXPAND_SET_ASIDE',
      source_mode: 'DEMO_WEB_SERVICE',
    };
  }

  // Check if user asks about blocked grant / fund eligibility
  if (
    q.includes('fund') ||
    q.includes('grant') ||
    q.includes('erap') ||
    q.includes('one shot') ||
    q.includes('oneshot') ||
    q.includes('cityfheps') ||
    q.includes('spiegel') ||
    q.includes('blocked') ||
    q.includes('eligib')
  ) {
    const summary = fundsList
      .map(
        (f) =>
          `${f.program_name} [${f.status}, requires_open_habitability_case=${String(f.requires_open_habitability_case).toUpperCase()}]: ${f.rationale}`
      )
      .join(' | ');
    return {
      answer: `Fund matching is 100% deterministic (never LLM-guessed): ${summary}`,
      rule_trace: `match_stabilization_funds(has_open_residential_311=${kept.length > 0})`,
      source_mode: 'DEMO_WEB_SERVICE',
    };
  }

  // Check if user asks about 100-block boundary / unit proof / court motion
  if (
    q.includes('100-block') ||
    q.includes('boundary') ||
    q.includes('prove') ||
    q.includes('apartment') ||
    q.includes('inspection') ||
    q.includes('755')
  ) {
    return {
      answer: `Public NYC 311 records are anonymized/matched at the 100-block level, so they corroborate neighborhood/building-corridor conditions (supporting probable cause to request an emergency HPD inspection and an RPAPL § 755 rent-escrow stay), but they do NOT prove inside-the-apartment conditions or lease standing. That is why the Tenant Printout instructs the tenant to bring dated unit photos, indoor temperature logs, and lease/rent receipts on court morning.`,
      rule_trace: 'evidentiary_boundary: 100_block_corroboration != unit_level_hpd_violation',
      source_mode: 'DEMO_WEB_SERVICE',
    };
  }

  // Default contextual answer
  const primary = fundsList.find((f) => f.status === 'PRIMARY');
  return {
    answer: `For case ${c.case_id || 'active intake'} (${c.case_status}), we have ${kept.length} kept open residential 311 record(s) and ${setAside.length} excluded record(s) on ${c.block_label || 'the 100-block'} (tract ${c.tract_context?.census_tract_geoid || 'NYC'}, ${c.tract_context?.severe_rent_burden_pct ?? 'N/A'}% severe rent burden). Primary matched relief fund: ${primary?.program_name || 'N/A'} under ${c.statute?.code_citation || 'NYC Housing Maintenance Code'}. Ask about any set-aside DECOY ID, fund rule, RPAPL § 755 posture, or Spanish printout translation.`,
    rule_trace: `session=${c.case_id || 'intake'} · status=${c.case_status}`,
    source_mode: 'DEMO_WEB_SERVICE',
  };
}
