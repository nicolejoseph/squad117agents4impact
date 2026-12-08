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
  bulletin_id: string;
  program_name: string;
  agency: string;
  coverage_note: string;
  plain_description_en: string;
  plain_description_es: string;
  requires_open_habitability_case: boolean;
  borough_scope: 'ALL' | 'Bronx' | 'Brooklyn' | 'Manhattan' | 'Queens';
  intake_url: string;
}

export interface EquityCohortRow {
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

export const INTAKE_PRESETS: IntakePreset[] = [
  {
    id: 'bronx-corroborated',
    title: 'Mold / ceiling leak + Monday court',
    subtitle: '1600 Metropolitan Ave · corroborated on 100-block',
    borough: 'Bronx',
    expected_status: 'CORROBORATED',
    notes:
      'Monday 9:30 AM nonpayment hearing, Bronx Housing Court. Tenant on 1600 Block Metropolitan Ave in the Bronx. Water leaking through bedroom ceiling and severe black mold >30 sq ft across bathroom ceiling and wall. Broken entrance door latch. Two kids under 10, Spanish-speaking household, <=200% FPL. No prior HP action.',
  },
  {
    id: 'bronx-silent',
    title: 'Silent block · freezing / broken boiler',
    subtitle: 'Tract 36005019700 · 0 open 311s · fallback path',
    borough: 'Bronx',
    expected_status: 'SILENT_BLOCK_FALLBACK',
    notes:
      'Friday Dec 22 at 10:00 AM nonpayment hearing, Bronx Housing Court. Tenant in Bronx tract 36005019700 (silent block). Central boiler broken, apartment freezing for two weeks with no heat or hot water, two months rent arrears. Family of four below 200% FPL. No open 311 complaint on the block due to fear of landlord retaliation.',
  },
];

export const NYC_STATUTES: StatuteRecord[] = [
  {
    id: 'heat',
    code_citation: 'NYC Admin. Code § 26-1302 & § 27-2115',
    title: 'NYC Right to Counsel & Housing Maintenance Code Hazard Classes',
    summary:
      'Guarantees free Housing Court counsel for NYC residential households <=200% FPL and requires immediate correction (24 hours for Class C heat/hot-water/lead hazards; 30 days for Class B mold/leaks). Supports rent escrow under RPAPL § 755.',
    related_citations: [
      { citation: '§ 27-2029', label: 'heat & hot-water duty' },
      { citation: 'RPAPL § 755', label: 'rent escrow stay' },
    ],
    keywords: ['heat', 'radiator', 'boiler', 'cold', 'hot water', 'freezing', 'temperature'],
  },
  {
    id: 'mold',
    code_citation: 'NY Social Services Law § 143-b & MDL § 302-a',
    title: 'Spiegel Law & Rent-Impairing Violation Complete Defense',
    summary:
      'Provides a complete defense against nonpayment eviction where uncorrected official hazardous or rent-impairing residential building violations (such as Class C mold >30 sq ft or active ceiling leaks) persist.',
    related_citations: [
      { citation: '§ 27-2017.3', label: 'Local Law 55 mold duty' },
      { citation: 'RPL § 235-b', label: 'warranty of habitability' },
    ],
    keywords: ['mold', 'mildew', 'spores', 'damp', 'allergen', 'asthma', 'roaches', 'mice', 'pests', 'leak', 'ceiling'],
  },
  {
    id: 'repair',
    code_citation: 'NY RPAPL § 711(2) & RPL § 235-b',
    title: 'New York 14-Day Written Rent Demand & Warranty of Habitability',
    summary:
      'Mandates a 14-day written rent demand prior to residential nonpayment filing and entitles tenants to statutory rent abatement for conditions dangerous, hazardous, or detrimental to life, health, or safety.',
    related_citations: [
      { citation: '§ 27-2005', label: 'owner duty to repair' },
      { citation: 'MDL § 302-a', label: 'rent-impairing violations' },
    ],
    keywords: ['leak', 'water', 'electric', 'wire', 'wiring', 'ceiling', 'plumbing', 'elevator', 'lead', 'door', 'lock'],
  },
];

export const NYC_RELIEF_PROGRAMS: ReliefProgramRecord[] = [
  {
    id: 'erp-stabilization',
    bulletin_id: 'BUL-NY-04',
    program_name: 'Emergency Repair Program Tenant Stabilization & Escrow Clinic',
    agency: 'BronxWorks & RiseBoro Legal Clinic',
    coverage_note: 'BronxWorks & RiseBoro · up to $5,500 habitability grant',
    plain_description_en:
      'Helps tenants in buildings with open HPD heat, hot-water, lead, or mold violations file HP actions and receive up to $5,500 in emergency stabilization relief.',
    plain_description_es:
      'Ayuda a inquilinos con violaciones abiertas de calefacción, agua caliente, plomo o moho a presentar acciones HP y recibir hasta $5,500 en alivio de emergencia.',
    requires_open_habitability_case: true,
    borough_scope: 'ALL',
    intake_url: 'https://bronxworks.org',
  },
  {
    id: 'rtc-spiegel',
    bulletin_id: 'BUL-NY-02',
    program_name: 'NYC Local Law 136 Right to Counsel & HPD Class C Spiegel Defense',
    agency: 'The Legal Aid Society of New York',
    coverage_note: 'Legal Aid Society · up to $4,000 stipulation defense',
    plain_description_en:
      'Provides free Housing Court defense, rent-impairing abatement motions, and up to $4,000 in stipulation funds when an open HPD violation is on file.',
    plain_description_es:
      'Ofrece defensa gratuita en la Corte de Vivienda y hasta $4,000 en fondos de estipulación cuando existe una violación abierta de HPD.',
    requires_open_habitability_case: true,
    borough_scope: 'ALL',
    intake_url: 'https://legalaidnyc.org',
  },
  {
    id: 'hra-oneshot',
    bulletin_id: 'BUL-NY-01',
    program_name: 'NYC HRA Emergency Assistance (One Shot Deal)',
    agency: 'NYC Department of Social Services',
    coverage_note: 'NYC DSS / HRA · up to $15,000 arrears, no 311 required',
    plain_description_en:
      'Clears up to $15,000 in residential back rent or utility shutoff balances for NYC households <=200% FPL, even when no 311 complaint is on file yet.',
    plain_description_es:
      'Cubre hasta $15,000 en alquiler atrasado o servicios públicos para hogares de NYC <=200% FPL, incluso sin una queja 311 abierta.',
    requires_open_habitability_case: false,
    borough_scope: 'ALL',
    intake_url: 'https://access.nyc.gov',
  },
  {
    id: 'cityfheps-pathway',
    bulletin_id: 'BUL-NY-03',
    program_name: 'CityFHEPS Prevention & Housing Court Arrears Pathway',
    agency: 'NYC DSS Homebase Network',
    coverage_note: 'Homebase · up to $18,000 arrears + monthly supplement, no 311 required',
    plain_description_en:
      'Combines up to $18,000 in back-rent clearance with ongoing monthly rent supplements for families holding a 14-day rent demand or Housing Court notice.',
    plain_description_es:
      'Combina hasta $18,000 para cubrir atrasos de alquiler con suplementos mensuales para familias con aviso de desalojo o caso en la Corte de Vivienda.',
    requires_open_habitability_case: false,
    borough_scope: 'ALL',
    intake_url: 'https://nyc.gov/site/hra',
  },
];

export const NYC_BLOCKS_DB: BlockTractRecord[] = [
  {
    street_key: 'metropolitan ave',
    aliases: [
      '1600 block metropolitan',
      '1500 block metropolitan',
      'metropolitan',
      'parkchester',
      'e 149 st',
      '149 st',
      'e 149',
      'east 149',
      'decatur ave',
    ],
    block_label: '1600 Block Metropolitan Ave',
    borough: 'Bronx',
    census_tract_geoid: '36005021001',
    severe_rent_burden_pct: 25.1,
    annual_modeled_filings: 489,
    recent_block_activity: '4 open residential, 5 excluded decoys',
    court_name: 'Bronx Housing Court',
    court_address: '1118 Grand Concourse',
    legal_aid_org: 'Bronx Legal Services',
    legal_aid_phone: '(718) 928-3700',
    help_center_name: 'Bronx Housing Help Center',
    help_center_address: '851 Grand Concourse, Mon–Fri 9–5',
    help_center_phone: '(718) 590-2800',
  },
  {
    street_key: '36005019700',
    aliases: [
      'tract 36005019700',
      '36005006700',
      '36005021302',
      'concourse village',
    ],
    block_label: 'Bronx Silent Corridor (Tract 36005019700)',
    borough: 'Bronx',
    census_tract_geoid: '36005019700',
    severe_rent_burden_pct: 43.4,
    annual_modeled_filings: 556,
    recent_block_activity: '0 open residential, 1 closed/abated decoy (DECOY-NEWY-04)',
    court_name: 'Bronx Housing Court',
    court_address: '1118 Grand Concourse',
    legal_aid_org: 'Bronx Legal Services',
    legal_aid_phone: '(718) 928-3700',
    help_center_name: 'Bronx Housing Help Center',
    help_center_address: '851 Grand Concourse, Mon–Fri 9–5',
    help_center_phone: '(718) 590-2800',
    default_silent: true,
  },
  {
    street_key: 'hendrix st',
    aliases: ['hendrix', 'east new york', 'pennsylvania ave', 'pitkin', '36047049100'],
    block_label: '100-block of Hendrix St',
    borough: 'Brooklyn',
    census_tract_geoid: '36047049100',
    severe_rent_burden_pct: 37.0,
    annual_modeled_filings: 318,
    recent_block_activity: '0 open residential, under-reported corridor',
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
    aliases: [
      'st nicholas',
      'saint nicholas',
      '1000 block st nicholas',
      '900 block st nicholas',
      'w 145 st',
      '145 st',
      'harlem',
      'lenox ave',
    ],
    block_label: '1000 Block St Nicholas Ave',
    borough: 'Manhattan',
    census_tract_geoid: '36061024500',
    severe_rent_burden_pct: 32.8,
    annual_modeled_filings: 492,
    recent_block_activity: '3 open residential, 1 excluded decoy',
    court_name: 'Manhattan Housing Court',
    court_address: '111 Centre Street',
    legal_aid_org: 'Manhattan Legal Services',
    legal_aid_phone: '(646) 442-3100',
    help_center_name: 'Northern Manhattan Housing Help Center',
    help_center_address: '5030 Broadway, Suite 664, Mon–Fri 9–5',
    help_center_phone: '(212) 348-7449',
  },
  {
    street_key: '63 st',
    aliases: [
      '53-109 63',
      '63rd st',
      'roosevelt ave',
      'roosevelt',
      'jackson heights',
      'woodside',
      'queens blvd',
      'jamaica ave',
    ],
    block_label: '100 Block 53-109 63 St',
    borough: 'Queens',
    census_tract_geoid: '36081026300',
    severe_rent_burden_pct: 22.8,
    annual_modeled_filings: 124,
    recent_block_activity: '3 open residential, 1 excluded decoy',
    court_name: 'Queens Housing Court',
    court_address: '89-17 Sutphin Boulevard',
    legal_aid_org: 'Queens Legal Services',
    legal_aid_phone: '(347) 592-2200',
    help_center_name: 'Queens Housing Help Center',
    help_center_address: '89-17 Sutphin Blvd, Room 207, Mon–Fri 9–5',
    help_center_phone: '(718) 557-1393',
  },
  {
    street_key: 'gates ave',
    aliases: [
      '300 block gates',
      'gates',
      'myrtle ave',
      'flatbush ave',
      'flatbush',
      'nostrand',
      'bedford-stuyvesant',
    ],
    block_label: '300 Block Gates Ave',
    borough: 'Brooklyn',
    census_tract_geoid: '36047026100',
    severe_rent_burden_pct: 25.8,
    annual_modeled_filings: 223,
    recent_block_activity: '3 open residential, 1 excluded decoy',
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
  // Metropolitan Ave (Bronx — Story 1: 4 Open Residential + 5 DECOY-NEWY-* = 9 Proposed)
  {
    request_id: 'NYC-19350355',
    borough: 'Bronx',
    street_key: 'metropolitan ave',
    block_address: '1600 Block Metropolitan Ave',
    age_label: '3 days',
    complaint_type: 'HPD Class C · Mold',
    summary: 'visible mold >30 sq ft on bathroom ceiling & walls',
    keywords: ['mold', 'ceiling', 'bathroom', 'wall', 'damp'],
    property_type: 'Residential',
    status: 'Open',
    violations_found: 2,
    base_similarity: 0.91,
  },
  {
    request_id: 'NYC-19350342',
    borough: 'Bronx',
    street_key: 'metropolitan ave',
    block_address: '1500 Block Metropolitan Ave',
    age_label: '2 days',
    complaint_type: 'HPD Class B · Water leak',
    summary: 'active water leak at bedroom ceiling',
    keywords: ['water', 'leak', 'bedroom', 'ceiling', 'stain'],
    property_type: 'Residential',
    status: 'Open',
    violations_found: 1,
    base_similarity: 0.86,
  },
  {
    request_id: 'NYC-19350357',
    borough: 'Bronx',
    street_key: 'metropolitan ave',
    block_address: '1600 Block Metropolitan Ave',
    age_label: '5 days',
    complaint_type: 'HPD Class B · Water leak',
    summary: 'water leak at ceiling in east bedroom',
    keywords: ['water', 'leak', 'ceiling', 'bedroom'],
    property_type: 'Residential',
    status: 'Open',
    violations_found: 1,
    base_similarity: 0.84,
  },
  {
    request_id: 'NYC-19350347',
    borough: 'Bronx',
    street_key: 'metropolitan ave',
    block_address: '1500 Block Metropolitan Ave',
    age_label: '6 days',
    complaint_type: 'HPD Class C · Building entrance',
    summary: 'defective self-closing entrance door hinges',
    keywords: ['door', 'latch', 'entrance', 'hinges', 'lock'],
    property_type: 'Residential',
    status: 'Open',
    violations_found: 1,
    base_similarity: 0.79,
  },
  {
    request_id: 'DECOY-NEWY-03',
    borough: 'Bronx',
    street_key: 'metropolitan ave',
    block_address: '300 Block Example Teaching Way [Planted]',
    age_label: '4 days',
    complaint_type: 'Commercial roof leak',
    summary: 'collapsed ceiling tiles & standing water in commercial office',
    keywords: ['ceiling', 'water', 'leak', 'roof'],
    property_type: 'Commercial',
    status: 'Open',
    violations_found: 1,
    base_similarity: 0.89,
  },
  {
    request_id: 'DECOY-NEWY-06',
    borough: 'Bronx',
    street_key: 'metropolitan ave',
    block_address: '600 Block Example Teaching Way [Planted]',
    age_label: 'abated',
    complaint_type: 'Raw sewage backup',
    summary: 'basement sewer backup & electrical arcing; repaired',
    keywords: ['water', 'sewer', 'electric', 'basement'],
    property_type: 'Residential',
    status: 'Closed',
    closed_note: 'Closed · abated 2026-08',
    violations_found: 1,
    base_similarity: 0.82,
  },
  {
    request_id: 'DECOY-NEWY-08',
    borough: 'Bronx',
    street_key: 'metropolitan ave',
    block_address: '800 Block Example Teaching Way [Planted]',
    age_label: 'cleared',
    complaint_type: 'Tenant follow-up clearance',
    summary: 'radiators & plumbing tested: zero code violations',
    keywords: ['radiator', 'plumbing', 'water', 'heat'],
    property_type: 'Residential',
    status: 'Closed',
    closed_note: 'Zero violations on inspection',
    violations_found: 0,
    base_similarity: 0.78,
  },
  {
    request_id: 'DECOY-NEWY-05',
    borough: 'Bronx',
    street_key: 'metropolitan ave',
    block_address: '500 Block Example Teaching Way [Planted]',
    age_label: 'abated',
    complaint_type: 'Mold & water leak',
    summary: 'prior bathroom ceiling mold remediated & closed',
    keywords: ['mold', 'water', 'leak', 'bathroom', 'ceiling'],
    property_type: 'Residential',
    status: 'Closed',
    closed_note: 'Closed · abated 2026-07',
    violations_found: 1,
    base_similarity: 0.74,
  },
  {
    request_id: 'DECOY-NEWY-07',
    borough: 'Bronx',
    street_key: 'metropolitan ave',
    block_address: '700 Block Example Teaching Way [Planted]',
    age_label: 'cleared',
    complaint_type: 'Proactive habitability check',
    summary: 'boiler at 71F, hot water 122F, zero habitability defects',
    keywords: ['boiler', 'heat', 'hot water'],
    property_type: 'Residential',
    status: 'Closed',
    closed_note: 'Zero violations on inspection',
    violations_found: 0,
    base_similarity: 0.72,
  },

  // Bronx Silent Corridor (Tract 36005019700 — Story 2: 0 Open Residential + 1 Closed/Abated Decoy)
  {
    request_id: 'DECOY-NEWY-04',
    borough: 'Bronx',
    street_key: '36005019700',
    block_address: '400 Block Example Teaching Way [Planted]',
    age_label: 'abated',
    complaint_type: 'Heat / hot water',
    summary: 'broken central boiler & freezing rooms; boiler replaced and abated',
    keywords: ['heat', 'hot water', 'boiler', 'freezing', 'cold'],
    property_type: 'Residential',
    status: 'Closed',
    closed_note: 'Closed · abated 2026-06',
    violations_found: 1,
    base_similarity: 0.88,
  },

  // St Nicholas Ave (Manhattan — 3 Open Residential + 1 DECOY-NEWY-09)
  {
    request_id: 'NYC-19346353',
    borough: 'Manhattan',
    street_key: 'st nicholas ave',
    block_address: '1000 Block St Nicholas Ave',
    age_label: '3 days',
    complaint_type: 'HPD Class B · Water leak',
    summary: 'water leak at bathroom partition wall',
    keywords: ['water', 'leak', 'bathroom', 'wall'],
    property_type: 'Residential',
    status: 'Open',
    violations_found: 1,
    base_similarity: 0.89,
  },
  {
    request_id: 'NYC-19346354',
    borough: 'Manhattan',
    street_key: 'st nicholas ave',
    block_address: '1000 Block St Nicholas Ave',
    age_label: '4 days',
    complaint_type: 'HPD Class A · Mold',
    summary: 'visible mold around bathtub & east wall',
    keywords: ['mold', 'bathroom', 'wall', 'damp'],
    property_type: 'Residential',
    status: 'Open',
    violations_found: 1,
    base_similarity: 0.86,
  },
  {
    request_id: 'NYC-19346259',
    borough: 'Manhattan',
    street_key: 'st nicholas ave',
    block_address: '900 Block St Nicholas Ave',
    age_label: '2 days',
    complaint_type: 'HPD Class C · Heating access',
    summary: 'locked boiler room blocking access to heating system',
    keywords: ['boiler', 'heat', 'hot water', 'cold'],
    property_type: 'Residential',
    status: 'Open',
    violations_found: 2,
    base_similarity: 0.84,
  },
  {
    request_id: 'DECOY-NEWY-09',
    borough: 'Manhattan',
    street_key: 'st nicholas ave',
    block_address: '900 Block Example Teaching Way [Planted]',
    age_label: 'cleared',
    complaint_type: 'Annual rental clearance',
    summary: 'walkthrough confirmed zero mold, sewage, or heat complaints',
    keywords: ['mold', 'sewage', 'heat'],
    property_type: 'Residential',
    status: 'Closed',
    closed_note: 'Zero violations on inspection',
    violations_found: 0,
    base_similarity: 0.80,
  },

  // 63 St (Queens — 3 Open Residential + 1 DECOY-NEWY-02)
  {
    request_id: 'NYC-19346237',
    borough: 'Queens',
    street_key: '63 st',
    block_address: '100 Block 53-109 63 St',
    age_label: '2 days',
    complaint_type: 'HPD Class C · Hot water',
    summary: 'no hot water at all fixtures in unit',
    keywords: ['hot water', 'heat', 'water', 'cold'],
    property_type: 'Residential',
    status: 'Open',
    violations_found: 2,
    base_similarity: 0.90,
  },
  {
    request_id: 'NYC-19346238',
    borough: 'Queens',
    street_key: '63 st',
    block_address: '100 Block 53-109 63 St',
    age_label: '4 days',
    complaint_type: 'HPD Class C · Gas outage',
    summary: 'inadequate gas supply to kitchen range fixtures',
    keywords: ['gas', 'kitchen', 'heat', 'stove'],
    property_type: 'Residential',
    status: 'Open',
    violations_found: 1,
    base_similarity: 0.85,
  },
  {
    request_id: 'NYC-19346239',
    borough: 'Queens',
    street_key: '63 st',
    block_address: '100 Block 53-109 63 St',
    age_label: '5 days',
    complaint_type: 'HPD Class C · Egress safety',
    summary: 'illegal double-cylinder key lock on entrance door',
    keywords: ['door', 'lock', 'entrance', 'egress'],
    property_type: 'Residential',
    status: 'Open',
    violations_found: 1,
    base_similarity: 0.81,
  },
  {
    request_id: 'DECOY-NEWY-02',
    borough: 'Queens',
    street_key: '63 st',
    block_address: '200 Block Example Teaching Way [Planted]',
    age_label: '6 days',
    complaint_type: 'Commercial mold / plumbing',
    summary: 'black mold & grease trap backup in commercial restaurant kitchen',
    keywords: ['mold', 'plumbing', 'water', 'kitchen'],
    property_type: 'Commercial',
    status: 'Open',
    violations_found: 1,
    base_similarity: 0.83,
  },

  // Gates Ave (Brooklyn — 3 Open Residential + 1 DECOY-NEWY-01)
  {
    request_id: 'NYC-19346277',
    borough: 'Brooklyn',
    street_key: 'gates ave',
    block_address: '300 Block Gates Ave',
    age_label: '3 days',
    complaint_type: 'HPD Class A · Mold',
    summary: 'visible mold observed on north wall',
    keywords: ['mold', 'wall', 'damp'],
    property_type: 'Residential',
    status: 'Open',
    violations_found: 1,
    base_similarity: 0.88,
  },
  {
    request_id: 'NYC-19346278',
    borough: 'Brooklyn',
    street_key: 'gates ave',
    block_address: '300 Block Gates Ave',
    age_label: '4 days',
    complaint_type: 'HPD Class B · Water leak',
    summary: 'water leak at ceiling in north room',
    keywords: ['water', 'leak', 'ceiling'],
    property_type: 'Residential',
    status: 'Open',
    violations_found: 1,
    base_similarity: 0.85,
  },
  {
    request_id: 'NYC-19350517',
    borough: 'Brooklyn',
    street_key: 'gates ave',
    block_address: '300 Block Gates Ave',
    age_label: '6 days',
    complaint_type: 'HPD Class A · Paint / plaster',
    summary: 'peeling paint surfaces across foyer & bathroom',
    keywords: ['paint', 'plaster', 'lead', 'bathroom'],
    property_type: 'Residential',
    status: 'Open',
    violations_found: 1,
    base_similarity: 0.81,
  },
  {
    request_id: 'DECOY-NEWY-01',
    borough: 'Brooklyn',
    street_key: 'gates ave',
    block_address: '100 Block Example Teaching Way [Planted]',
    age_label: '7 days',
    complaint_type: 'Commercial HVAC / boiler',
    summary: 'boiler shutdown & water leak in retail warehouse',
    keywords: ['boiler', 'heat', 'water', 'leak'],
    property_type: 'Commercial',
    status: 'Open',
    violations_found: 1,
    base_similarity: 0.76,
  },
];

export const EQUITY_AUDIT_DATA: EquityAuditResponse & {
  silent_tracts_count: number;
  open_311_tracts_count: number;
  cohort_rows: EquityCohortRow[];
  cohort_insight: string;
} = {
  headline_skipped_households: 81251,
  total_tracts: 168,
  confirmed_by_311_households: 29117,
  total_severe_burden_households: 110368,
  silent_tracts_count: 130,
  open_311_tracts_count: 38,
  as_of_date: '2026-12-08',
  rows: [
    {
      borough: 'Manhattan',
      tracts: 42,
      severe_burden_households: 34907,
      reached_311_only: 8061,
      reached_with_fallback: 34907,
    },
    {
      borough: 'Bronx',
      tracts: 42,
      severe_burden_households: 32196,
      reached_311_only: 16554,
      reached_with_fallback: 32196,
    },
    {
      borough: 'Brooklyn',
      tracts: 42,
      severe_burden_households: 22784,
      reached_311_only: 4152,
      reached_with_fallback: 22784,
    },
    {
      borough: 'Queens',
      tracts: 42,
      severe_burden_households: 20481,
      reached_311_only: 350,
      reached_with_fallback: 20481,
    },
    {
      borough: 'All NYC',
      tracts: 168,
      severe_burden_households: 110368,
      reached_311_only: 29117,
      reached_with_fallback: 110368,
      is_total: true,
    },
  ],
  cohort_rows: [
    {
      cohort: 'Open-311 qualified (≥1 open 311)',
      tracts: 38,
      severe_rent_burden_pct: 29.0,
      filings_per_1k_renters: 140.5,
      no_vehicle_pct: 71.7,
      black_pct: 28.6,
      hispanic_pct: 55.4,
      asian_pct: 5.1,
      white_pct: 8.5,
    },
    {
      cohort: 'Silent high-burden (0 open 311s, ≥median burden)',
      tracts: 58,
      severe_rent_burden_pct: 33.1,
      filings_per_1k_renters: 129.3,
      no_vehicle_pct: 70.4,
      black_pct: 24.9,
      hispanic_pct: 40.1,
      asian_pct: 16.4,
      white_pct: 16.2,
    },
    {
      cohort: 'Whole city baseline',
      tracts: 168,
      severe_rent_burden_pct: 25.7,
      filings_per_1k_renters: 108.4,
      no_vehicle_pct: 71.1,
      black_pct: 22.2,
      hispanic_pct: 37.4,
      asian_pct: 12.6,
      white_pct: 24.8,
    },
  ],
  cohort_insight:
    '130 of 168 NYC tracts (77.4%) have zero open residential 311 complaints. Silent high-burden tracts face higher severe rent burden (33.1% vs. 29.0%) and 3.2× the Asian resident share (16.4% vs. 5.1%) of open-311 tracts — consistent with language-access and retaliation barriers.',
  provenance: [
    {
      title: '311 complaints',
      color: 'emerald',
      description:
        'Real public NYC 100-block records (a4i_housing.municipal_311_complaints) · 165 open residential · 9 planted DECOY-NEWY-* traps to verify rule integrity.',
    },
    {
      title: 'Housing tenure',
      color: 'emerald',
      description:
        'Real US Census ACS 5-year · B25070 severe rent burden · B19013 median income · audit_* columns excluded from scoring.',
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
        'Public policy & statutory text · 3 NYC habitability statutes · 4 relief programs (BUL-NY-01..04) with explicit requires_open_habitability_case flags.',
    },
  ],
  isolation_statement:
    "The audit never enters the agent's scoring or embeddings. It is here to be looked at, not acted on — a check on whether the rules the intake flow uses would quietly exclude the families the program exists for.",
};
