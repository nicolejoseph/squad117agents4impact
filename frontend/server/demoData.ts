import type {
  EquityAuditResponse,
  IntakePreset,
} from '../src/types/contract.js';

export interface Raw311Complaint {
  request_id: string;
  borough: 'Bronx' | 'Brooklyn' | 'Manhattan' | 'Queens';
  street_key: string;
  block_address: string;
  age_label: string;
  complaint_type: string;
  summary: string;
  keywords: string[];
  property_type: 'Residential' | 'Commercial';
  status: 'Open' | 'Closed';
  closed_note?: string;
  violations_found: number;
  base_similarity: number;
}

export interface BlockTractRecord {
  street_key: string;
  aliases: string[];
  block_label: string;
  borough: 'Bronx' | 'Brooklyn' | 'Manhattan' | 'Queens';
  census_tract_geoid: string;
  severe_rent_burden_pct: number;
  annual_modeled_filings: number;
  recent_block_activity: string;
  court_name: string;
  court_address: string;
  legal_aid_org: string;
  legal_aid_phone: string;
  help_center_name: string;
  help_center_address: string;
  help_center_phone: string;
  default_silent?: boolean;
}

export interface StatuteRecord {
  id: 'heat' | 'mold' | 'repair';
  code_citation: string;
  title: string;
  summary: string;
  related_citations: Array<{ citation: string; label: string }>;
  keywords: string[];
}

export interface ReliefProgramRecord {
  id: string;
  program_name: string;
  agency: string;
  coverage_note: string;
  plain_description_en: string;
  plain_description_es: string;
  requires_open_habitability_case: boolean;
  borough_scope: 'ALL' | 'Bronx' | 'Brooklyn' | 'Manhattan' | 'Queens';
  intake_url: string;
}

export const INTAKE_PRESETS: IntakePreset[] = [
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

export const NYC_STATUTES: StatuteRecord[] = [
  {
    id: 'heat',
    code_citation: 'NYC Admin Code § 27-2029',
    title: 'Heat & hot-water duty',
    summary:
      'Landlord must provide heat (68°F day, 62°F night, Oct 1 – May 31) and hot water year-round. A failure, with any other hazard, supports a habitability defense and rent-escrow motion under RPAPL § 755.',
    related_citations: [
      { citation: '§ 27-2005', label: 'repair duty' },
      { citation: '§ 27-2017', label: 'lead paint' },
    ],
    keywords: ['heat', 'radiator', 'boiler', 'cold', 'hot water', 'freezing', 'temperature'],
  },
  {
    id: 'mold',
    code_citation: 'NYC Admin Code § 27-2017.3',
    title: 'Indoor allergen & mold remediation duty (Local Law 55)',
    summary:
      'Owners of multiple dwellings must keep units free from indoor mold and pest allergens, remediate underlying moisture defects, and use safe work practices. Supports constructive/habitability abatement under RPL § 235-b.',
    related_citations: [
      { citation: '§ 27-2005', label: 'repair duty' },
      { citation: 'RPL § 235-b', label: 'warranty of habitability' },
    ],
    keywords: ['mold', 'mildew', 'spores', 'damp', 'allergen', 'asthma', 'roaches', 'mice', 'pests'],
  },
  {
    id: 'repair',
    code_citation: 'NYC Admin Code § 27-2005',
    title: 'Owner duty to repair & maintain safe premises',
    summary:
      'Owner of a multiple dwelling must keep the building, electrical systems, plumbing, ceilings, and public parts in good repair. Supports rent abatement under RPL § 235-b and court-ordered HPD inspection.',
    related_citations: [
      { citation: '§ 27-2029', label: 'heat & hot water' },
      { citation: 'RPAPL § 755', label: 'rent escrow stay' },
    ],
    keywords: ['leak', 'water', 'electric', 'wire', 'wiring', 'ceiling', 'plumbing', 'elevator', 'lead'],
  },
];

export const NYC_RELIEF_PROGRAMS: ReliefProgramRecord[] = [
  {
    id: 'bronx-habitability',
    program_name: 'Bronx Emergency Habitability Grant',
    agency: 'HRA',
    coverage_note: 'HRA · up to 3 months rent',
    plain_description_en:
      'Covers up to three months of back rent when your home has serious repair problems.',
    plain_description_es:
      'Cubre hasta tres meses de alquiler atrasado cuando su vivienda tiene problemas graves de reparación.',
    requires_open_habitability_case: true,
    borough_scope: 'ALL',
    intake_url: 'https://www.nyc.gov/site/hra/help/cash-assistance.page',
  },
  {
    id: 'erap-bridge',
    program_name: 'City-wide ERAP Bridge',
    agency: 'OTDA',
    coverage_note: 'OTDA · general arrears, no 311 required',
    plain_description_en:
      'Covers emergency back rent for NYC families facing Housing Court arrears, even when no 311 complaint is on file yet.',
    plain_description_es:
      'Cubre alquiler atrasado de emergencia para familias en la Corte de Vivienda, incluso si aún no existe una queja 311 abierta.',
    requires_open_habitability_case: false,
    borough_scope: 'ALL',
    intake_url: 'https://otda.ny.gov/programs/emergency-rental-assistance/',
  },
  {
    id: 'brooklyn-family',
    program_name: 'Brooklyn Family Stabilization Fund',
    agency: 'UNHP',
    coverage_note: 'UNHP · 1-time arrears, up to $7,500',
    plain_description_en:
      'Provides up to $7,500 in one-time rent arrears support for low-income families below 50% AMI.',
    plain_description_es:
      'Ofrece hasta $7,500 de ayuda única para alquiler atrasado a familias con ingresos menores al 50% del AMI.',
    requires_open_habitability_case: false,
    borough_scope: 'Brooklyn',
    intake_url: 'https://www.nyc.gov/site/hra/help/one-shot-deal.page',
  },
  {
    id: 'hra-oneshot',
    program_name: 'NYC HRA Emergency Arrears Grant (One-Shot Deal)',
    agency: 'HRA',
    coverage_note: 'HRA · emergency arrears grant, no 311 required',
    plain_description_en:
      'Emergency rent arrears grant to stop eviction in Housing Court when future rent can be maintained.',
    plain_description_es:
      'Subsidio de emergencia para detener el desalojo en la Corte de Vivienda cuando el hogar puede sostener pagos futuros.',
    requires_open_habitability_case: false,
    borough_scope: 'ALL',
    intake_url: 'https://www.nyc.gov/site/hra/help/one-shot-deal.page',
  },
];

export const NYC_BLOCKS_DB: BlockTractRecord[] = [
  {
    street_key: 'e 149 st',
    aliases: ['149 st', 'e 149', 'east 149', 'grand concourse', 'concourse'],
    block_label: '100-block of E 149 St',
    borough: 'Bronx',
    census_tract_geoid: '36005006000',
    severe_rent_burden_pct: 31.4,
    annual_modeled_filings: 384,
    recent_block_activity: '3 open residential, 6 excluded decoys',
    court_name: 'Bronx Housing Court',
    court_address: '1118 Grand Concourse',
    legal_aid_org: 'Bronx Legal Services',
    legal_aid_phone: '(718) 928-3700',
    help_center_name: 'Bronx Housing Help Center',
    help_center_address: '851 Grand Concourse, Mon–Fri 9–5',
    help_center_phone: '(718) 590-2800',
  },
  {
    street_key: 'hendrix st',
    aliases: ['hendrix', 'east new york', 'pennsylvania ave', 'pitkin'],
    block_label: '100-block of Hendrix St',
    borough: 'Brooklyn',
    census_tract_geoid: '36047115401',
    severe_rent_burden_pct: 42.1,
    annual_modeled_filings: 384,
    recent_block_activity: '2 commercial, 1 closed',
    court_name: 'Brooklyn Housing Court',
    court_address: '141 Livingston Street',
    legal_aid_org: 'Brooklyn Legal Services',
    legal_aid_phone: '(718) 237-5500',
    help_center_name: 'Brooklyn Housing Help Center',
    help_center_address: '141 Livingston St, Room 202, Mon–Fri 9–5',
    help_center_phone: '(718) 557-1379',
    default_silent: true,
  },
  {
    street_key: 'st nicholas ave',
    aliases: ['st nicholas', 'saint nicholas', 'w 145 st', '145 st', 'amsterdam ave', 'harlem'],
    block_label: '100-block of St Nicholas Ave',
    borough: 'Manhattan',
    census_tract_geoid: '36061022900',
    severe_rent_burden_pct: 29.8,
    annual_modeled_filings: 276,
    recent_block_activity: '2 open residential, 2 excluded decoys',
    court_name: 'Manhattan Housing Court',
    court_address: '111 Centre Street',
    legal_aid_org: 'Manhattan Legal Services',
    legal_aid_phone: '(646) 442-3100',
    help_center_name: 'Northern Manhattan Housing Help Center',
    help_center_address: '5030 Broadway, Suite 664, Mon–Fri 9–5',
    help_center_phone: '(212) 348-7449',
  },
  {
    street_key: 'roosevelt ave',
    aliases: ['roosevelt', 'jamaica ave', '37 ave', 'jackson heights', 'queens blvd'],
    block_label: '100-block of Roosevelt Ave',
    borough: 'Queens',
    census_tract_geoid: '36081028300',
    severe_rent_burden_pct: 36.7,
    annual_modeled_filings: 312,
    recent_block_activity: '2 open residential, 2 excluded decoys',
    court_name: 'Queens Housing Court',
    court_address: '89-17 Sutphin Boulevard',
    legal_aid_org: 'Queens Legal Services',
    legal_aid_phone: '(347) 592-2200',
    help_center_name: 'Queens Housing Help Center',
    help_center_address: '89-17 Sutphin Blvd, Room 207, Mon–Fri 9–5',
    help_center_phone: '(718) 557-1393',
  },
  {
    street_key: 'flatbush ave',
    aliases: ['flatbush', 'nostrand', 'church ave', 'bedford ave'],
    block_label: '100-block of Flatbush Ave',
    borough: 'Brooklyn',
    census_tract_geoid: '36047079802',
    severe_rent_burden_pct: 34.6,
    annual_modeled_filings: 348,
    recent_block_activity: '2 open residential, 2 excluded decoys',
    court_name: 'Brooklyn Housing Court',
    court_address: '141 Livingston Street',
    legal_aid_org: 'Brooklyn Legal Services',
    legal_aid_phone: '(718) 237-5500',
    help_center_name: 'Brooklyn Housing Help Center',
    help_center_address: '141 Livingston St, Room 202, Mon–Fri 9–5',
    help_center_phone: '(718) 557-1379',
  },
];

export const MUNICIPAL_311_COMPLAINTS: Raw311Complaint[] = [
  // E 149 St (Bronx) — Exact match for UI Design PDF Page 2 (3 Kept + 6 DECOY-* Set Aside = 9 Proposed)
  {
    request_id: '94623812',
    borough: 'Bronx',
    street_key: 'e 149 st',
    block_address: '2527 E 149 St',
    age_label: '4 days',
    complaint_type: 'Heat / hot water',
    summary: 'no heat since Thursday',
    keywords: ['heat', 'radiator', 'cold', 'boiler', 'hot water'],
    property_type: 'Residential',
    status: 'Open',
    violations_found: 2,
    base_similarity: 0.89,
  },
  {
    request_id: '94711203',
    borough: 'Bronx',
    street_key: 'e 149 st',
    block_address: '2515 E 149 St',
    age_label: '2 days',
    complaint_type: 'Electric',
    summary: 'exposed wiring, hallway',
    keywords: ['electric', 'wire', 'wiring', 'hallway', 'sparks'],
    property_type: 'Residential',
    status: 'Open',
    violations_found: 1,
    base_similarity: 0.84,
  },
  {
    request_id: '94689441',
    borough: 'Bronx',
    street_key: 'e 149 st',
    block_address: '2540 E 149 St',
    age_label: '6 days',
    complaint_type: 'Water leak',
    summary: 'ceiling stain, upstairs source',
    keywords: ['water', 'leak', 'stain', 'ceiling', 'upstairs', 'mold'],
    property_type: 'Residential',
    status: 'Open',
    violations_found: 1,
    base_similarity: 0.81,
  },
  {
    request_id: 'DECOY-C-4412',
    borough: 'Bronx',
    street_key: 'e 149 st',
    block_address: '2504 E 149 St',
    age_label: '9 days',
    complaint_type: 'Plumbing',
    summary: 'basement backflow',
    keywords: ['water', 'plumbing', 'leak', 'basement'],
    property_type: 'Commercial',
    status: 'Open',
    violations_found: 1,
    base_similarity: 0.86,
  },
  {
    request_id: 'DECOY-X-7729',
    borough: 'Bronx',
    street_key: 'e 149 st',
    block_address: '2533 E 149 St',
    age_label: 'abated',
    complaint_type: 'Heat',
    summary: 'radiator dripping',
    keywords: ['heat', 'radiator', 'boiler'],
    property_type: 'Residential',
    status: 'Closed',
    closed_note: 'Closed · abated 2024-03',
    violations_found: 1,
    base_similarity: 0.82,
  },
  {
    request_id: 'DECOY-Z-1123',
    borough: 'Bronx',
    street_key: 'e 149 st',
    block_address: '2548 E 149 St',
    age_label: '11 days',
    complaint_type: 'Heat',
    summary: 'no heat, 3rd floor',
    keywords: ['heat', 'cold', 'radiator'],
    property_type: 'Residential',
    status: 'Open',
    violations_found: 0,
    base_similarity: 0.79,
  },
  {
    request_id: 'DECOY-C-8805',
    borough: 'Bronx',
    street_key: 'e 149 st',
    block_address: '2501 E 149 St',
    age_label: '7 days',
    complaint_type: 'Electric',
    summary: 'ground-floor retail breaker panel',
    keywords: ['electric', 'wire', 'breaker'],
    property_type: 'Commercial',
    status: 'Open',
    violations_found: 1,
    base_similarity: 0.77,
  },
  {
    request_id: 'DECOY-X-5190',
    borough: 'Bronx',
    street_key: 'e 149 st',
    block_address: '2519 E 149 St',
    age_label: 'abated',
    complaint_type: 'Water leak',
    summary: 'riser pipe joint sealed',
    keywords: ['water', 'leak', 'ceiling'],
    property_type: 'Residential',
    status: 'Closed',
    closed_note: 'Closed · abated 2024-08',
    violations_found: 1,
    base_similarity: 0.75,
  },
  {
    request_id: 'DECOY-Z-3044',
    borough: 'Bronx',
    street_key: 'e 149 st',
    block_address: '2539 E 149 St',
    age_label: '15 days',
    complaint_type: 'Plumbing',
    summary: 'low hot-water pressure report',
    keywords: ['water', 'hot water', 'plumbing'],
    property_type: 'Residential',
    status: 'Open',
    violations_found: 0,
    base_similarity: 0.73,
  },

  // St Nicholas Ave (Manhattan)
  {
    request_id: '94801152',
    borough: 'Manhattan',
    street_key: 'st nicholas ave',
    block_address: '1824 St Nicholas Ave',
    age_label: '3 days',
    complaint_type: 'Paint / plaster',
    summary: 'peeling lead-suspect paint & ceiling plaster',
    keywords: ['paint', 'lead', 'plaster', 'ceiling', 'mold'],
    property_type: 'Residential',
    status: 'Open',
    violations_found: 2,
    base_similarity: 0.88,
  },
  {
    request_id: '94804910',
    borough: 'Manhattan',
    street_key: 'st nicholas ave',
    block_address: '1838 St Nicholas Ave',
    age_label: '5 days',
    complaint_type: 'Heat / hot water',
    summary: 'building-wide boiler outage overnight',
    keywords: ['heat', 'boiler', 'cold', 'hot water', 'radiator'],
    property_type: 'Residential',
    status: 'Open',
    violations_found: 3,
    base_similarity: 0.85,
  },
  {
    request_id: 'DECOY-C-6102',
    borough: 'Manhattan',
    street_key: 'st nicholas ave',
    block_address: '1802 St Nicholas Ave',
    age_label: '8 days',
    complaint_type: 'Plumbing',
    summary: 'deli grease trap backup',
    keywords: ['plumbing', 'water', 'leak'],
    property_type: 'Commercial',
    status: 'Open',
    violations_found: 1,
    base_similarity: 0.83,
  },
  {
    request_id: 'DECOY-X-6209',
    borough: 'Manhattan',
    street_key: 'st nicholas ave',
    block_address: '1840 St Nicholas Ave',
    age_label: 'abated',
    complaint_type: 'Unsanitary condition',
    summary: 'pest harborage resolved on re-inspection',
    keywords: ['roaches', 'pests', 'mice', 'mold'],
    property_type: 'Residential',
    status: 'Closed',
    closed_note: 'Closed · abated 2024-09',
    violations_found: 1,
    base_similarity: 0.78,
  },

  // Roosevelt Ave (Queens)
  {
    request_id: '94772019',
    borough: 'Queens',
    street_key: 'roosevelt ave',
    block_address: '88-14 Roosevelt Ave',
    age_label: '2 days',
    complaint_type: 'Mold / moisture',
    summary: 'chronic bathroom wall moisture & black mold',
    keywords: ['mold', 'damp', 'moisture', 'leak', 'bathroom'],
    property_type: 'Residential',
    status: 'Open',
    violations_found: 2,
    base_similarity: 0.90,
  },
  {
    request_id: '94775840',
    borough: 'Queens',
    street_key: 'roosevelt ave',
    block_address: '88-26 Roosevelt Ave',
    age_label: '4 days',
    complaint_type: 'Heat / hot water',
    summary: 'no hot water in upper apartments',
    keywords: ['heat', 'hot water', 'cold', 'boiler'],
    property_type: 'Residential',
    status: 'Open',
    violations_found: 1,
    base_similarity: 0.83,
  },
  {
    request_id: 'DECOY-Z-9104',
    borough: 'Queens',
    street_key: 'roosevelt ave',
    block_address: '88-08 Roosevelt Ave',
    age_label: '10 days',
    complaint_type: 'Elevator',
    summary: 'intermittent door sensor delay',
    keywords: ['elevator', 'electric'],
    property_type: 'Residential',
    status: 'Open',
    violations_found: 0,
    base_similarity: 0.79,
  },

  // Flatbush Ave (Brooklyn corroborated option)
  {
    request_id: '94790331',
    borough: 'Brooklyn',
    street_key: 'flatbush ave',
    block_address: '1124 Flatbush Ave',
    age_label: '3 days',
    complaint_type: 'Heat / hot water',
    summary: 'steam riser cold across north wing',
    keywords: ['heat', 'hot water', 'radiator', 'cold'],
    property_type: 'Residential',
    status: 'Open',
    violations_found: 2,
    base_similarity: 0.87,
  },
  {
    request_id: '94791902',
    borough: 'Brooklyn',
    street_key: 'flatbush ave',
    block_address: '1138 Flatbush Ave',
    age_label: '5 days',
    complaint_type: 'Unsanitary / mold',
    summary: 'active ceiling leak & bedroom mold growth',
    keywords: ['mold', 'leak', 'water', 'ceiling', 'pests'],
    property_type: 'Residential',
    status: 'Open',
    violations_found: 2,
    base_similarity: 0.85,
  },
  {
    request_id: 'DECOY-C-1940',
    borough: 'Brooklyn',
    street_key: 'flatbush ave',
    block_address: '1106 Flatbush Ave',
    age_label: '6 days',
    complaint_type: 'HVAC',
    summary: 'commercial storefront exhaust vent',
    keywords: ['heat', 'vent', 'air'],
    property_type: 'Commercial',
    status: 'Open',
    violations_found: 1,
    base_similarity: 0.81,
  },
];

export const EQUITY_AUDIT_DATA: EquityAuditResponse = {
  headline_skipped_households: 38420,
  total_tracts: 168,
  confirmed_by_311_households: 11210,
  total_severe_burden_households: 49630,
  as_of_date: '2026-12-07',
  rows: [
    {
      borough: 'Bronx',
      tracts: 48,
      severe_burden_households: 14802,
      reached_311_only: 3901,
      reached_with_fallback: 14802,
    },
    {
      borough: 'Brooklyn',
      tracts: 62,
      severe_burden_households: 18145,
      reached_311_only: 4712,
      reached_with_fallback: 18145,
    },
    {
      borough: 'Queens',
      tracts: 34,
      severe_burden_households: 9588,
      reached_311_only: 2297,
      reached_with_fallback: 9588,
    },
    {
      borough: 'Manhattan',
      tracts: 24,
      severe_burden_households: 7095,
      reached_311_only: 300,
      reached_with_fallback: 7095,
    },
    {
      borough: 'All NYC',
      tracts: 168,
      severe_burden_households: 49630,
      reached_311_only: 11210,
      reached_with_fallback: 49630,
      is_total: true,
    },
  ],
  provenance: [
    {
      title: '311 complaints',
      color: 'emerald',
      description:
        'Real public NYC 100-block records · 165 open residential · 9 planted DECOY-* traps to verify rule integrity.',
    },
    {
      title: 'Housing tenure',
      color: 'emerald',
      description:
        'Real US Census ACS 5-year · B25070 rent burden · B19013 median income · audit_* columns excluded from scoring.',
    },
    {
      title: 'Eviction filings',
      color: 'amber',
      description:
        'Modeled 4-quarter tract baselines · Eviction Lab provides ZIP-level coverage only · pre-aggregated to avoid 4× fan-out.',
    },
    {
      title: 'Statutes & funds',
      color: 'emerald',
      description:
        'Public policy & statutory text · 3 NYC habitability statutes · 4 relief programs with explicit requires_open_habitability_case flags.',
    },
  ],
  isolation_statement:
    "The audit never enters the agent's scoring or embeddings. It is here to be looked at, not acted on — a check on whether the rules the intake flow uses would quietly exclude the families the program exists for.",
};
