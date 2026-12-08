-- ============================================================================
-- Project: Agents for Impact — Affordable Housing Stability (NYC / new-york)
-- BigQuery Dataset: qwiklabs-gcp-00-e1261830980a.a4i_housing
-- Purpose: Consolidated SQL audit, deterministic anti-hallucination guardrails,
--          and post-output equity analysis for judge & team review.
-- ============================================================================


-- ----------------------------------------------------------------------------
-- QUERY 1: Planted Decoy Traps Audit (01_nyc_decoy_traps_audit)
-- Purpose: Inspects all 9 planted DECOY-NEWY-* teaching cases across the 3 trap
--          categories (3 commercial hazards, 3 closed/abated cases, and 3
--          negation/clearance walkthroughs) that fool naive vector similarity.
-- ----------------------------------------------------------------------------
SELECT
  request_id,
  census_tract_geoid,
  property_type,
  raw_complaint_type,
  inspection_status,
  closed_date,
  complaint_narrative
FROM `qwiklabs-gcp-00-e1261830980a.a4i_housing.municipal_311_housing_complaints` AS t
WHERE TO_JSON_STRING(t) LIKE '%DECOY-%'
ORDER BY request_id;


-- ----------------------------------------------------------------------------
-- QUERY 2: Active Residential Habitability Guardrail (02_nyc_active_residential_filter)
-- Purpose: Deterministic SQL post-filter enforced after VECTOR_SEARCH to block
--          commercial properties, closed/abated tickets, and planted decoys.
-- ----------------------------------------------------------------------------
SELECT
  request_id,
  census_tract_geoid,
  block_address,
  property_type,
  raw_complaint_type,
  complaint_narrative,
  inspection_status,
  created_date
FROM `qwiklabs-gcp-00-e1261830980a.a4i_housing.municipal_311_housing_complaints`
WHERE property_type = 'Residential'
  AND inspection_status LIKE 'Open%'
  AND closed_date IS NULL
  AND request_id NOT LIKE 'DECOY-%'
ORDER BY created_date DESC;


-- ----------------------------------------------------------------------------
-- QUERY 3: Silent Distress & Post-Output Equity Audit (03_nyc_silent_distress_equity_audit)
-- Purpose: Aggregates 4 quarterly eviction rows per tract first (preventing 4x
--          join fan-out) and joins against active residential 311 counts to flag
--          high-eviction tracts with <= 1 open 311 ticket.
-- Governance: audit_* demographic shares are evaluated strictly post-hoc and
--             never used in prompts, embeddings, or ranking scores.
-- ----------------------------------------------------------------------------
WITH annual_filings AS (
  SELECT
    census_tract_geoid,
    SUM(nonpayment_filings_count + holdover_or_no_fault_filings_count) AS annual_filings_total
  FROM `qwiklabs-gcp-00-e1261830980a.a4i_housing.court_eviction_filings`
  GROUP BY census_tract_geoid
),
open_res_311 AS (
  SELECT
    census_tract_geoid,
    COUNT(*) AS open_residential_311_count
  FROM `qwiklabs-gcp-00-e1261830980a.a4i_housing.municipal_311_housing_complaints`
  WHERE property_type = 'Residential'
    AND inspection_status LIKE 'Open%'
    AND closed_date IS NULL
    AND request_id NOT LIKE 'DECOY-%'
  GROUP BY census_tract_geoid
)
SELECT
  a.census_tract_geoid,
  ROUND(SAFE_DIVIDE(a.renter_hh_rent_50_pct_plus_count, a.renter_occupied_units) * 100, 1) AS severe_rent_burden_pct,
  COALESCE(f.annual_filings_total, 0) AS annual_filings_total,
  COALESCE(c.open_residential_311_count, 0) AS open_residential_311_count,
  ROUND(a.no_vehicle_rate * 100, 1) AS no_vehicle_pct,
  ROUND(a.audit_black_share * 100, 1) AS audit_black_pct,
  ROUND(a.audit_hispanic_share * 100, 1) AS audit_hispanic_pct
FROM `qwiklabs-gcp-00-e1261830980a.a4i_housing.acs_tract_housing_tenure` AS a
LEFT JOIN annual_filings AS f USING (census_tract_geoid)
LEFT JOIN open_res_311 AS c USING (census_tract_geoid)
WHERE COALESCE(c.open_residential_311_count, 0) <= 1
ORDER BY annual_filings_total DESC, severe_rent_burden_pct DESC
LIMIT 8;
