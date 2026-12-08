-- 05_demo_cases.sql
-- Reproduces the two verified demo cases. Run each query separately.

-- Story 1: proof found. 1600 Block Metropolitan Avenue, Bronx (tract 36005021001).
-- Expected: 8 ELIGIBLE rows, DECOY-NEWY-03 at rank 2 (EXCLUDED: not residential),
--           DECOY-NEWY-06 at rank 7 (EXCLUDED: Closed - Abated).
SELECT
  base.request_id, base.block_address, base.property_type, base.inspection_status,
  ROUND(distance, 4) AS cosine_distance,
  CASE
    WHEN base.property_type != 'Residential' THEN 'EXCLUDED: not residential'
    WHEN base.closed_date IS NOT NULL THEN CONCAT('EXCLUDED: ', base.inspection_status)
    ELSE 'ELIGIBLE'
  END AS eligibility,
  base.complaint_narrative
FROM VECTOR_SEARCH(
  (SELECT * FROM `a4i_housing.complaints_embedded` WHERE census_tract_geoid = '36005021001'),
  'embedding',
  (SELECT AI.EMBED('water leaking through bedroom ceiling, black mold all over the bathroom',
     connection_id => 'us.a4i-vertex', endpoint => 'gemini-embedding-2').result AS query_vec),
  query_column_to_search => 'query_vec', top_k => 20,
  options => '{"use_brute_force":true}')
ORDER BY distance;

-- Story 2: silent block. Bronx tract 36005019700 (no 311 block address on record).
-- Expected: one row, DECOY-NEWY-04, EXCLUDED: Closed - Abated. Zero eligible evidence.
SELECT
  base.request_id, base.block_address, base.property_type, base.inspection_status,
  ROUND(distance, 4) AS cosine_distance,
  CASE
    WHEN base.property_type != 'Residential' THEN 'EXCLUDED: not residential'
    WHEN base.closed_date IS NOT NULL THEN CONCAT('EXCLUDED: ', base.inspection_status)
    ELSE 'ELIGIBLE'
  END AS eligibility,
  base.complaint_narrative
FROM VECTOR_SEARCH(
  (SELECT * FROM `a4i_housing.complaints_embedded` WHERE census_tract_geoid = '36005019700'),
  'embedding',
  (SELECT AI.EMBED('boiler broken, apartment freezing for two weeks, no heat',
     connection_id => 'us.a4i-vertex', endpoint => 'gemini-embedding-2').result AS query_vec),
  query_column_to_search => 'query_vec', top_k => 20,
  options => '{"use_brute_force":true}')
ORDER BY distance;

-- Story 2 funds (no open case). Expected: the two habitability funds are NOT YET,
-- One Shot Deal and CityFHEPS are CANDIDATE.
SELECT
  base.program_name, base.administering_agency, base.requires_open_habitability_case,
  IF(base.requires_open_habitability_case, 'NOT YET: needs an open habitability case', 'CANDIDATE') AS fund_status,
  ROUND(distance, 4) AS cosine_distance, base.intake_url
FROM VECTOR_SEARCH(
  TABLE `a4i_housing.bulletins_embedded`, 'embedding',
  (SELECT AI.EMBED('family behind on rent, boiler broken and no heat, never called 311, eviction hearing Monday',
     connection_id => 'us.a4i-vertex', endpoint => 'gemini-embedding-2').result AS query_vec),
  query_column_to_search => 'query_vec', top_k => 4,
  options => '{"use_brute_force":true}')
ORDER BY distance;

-- Context for both demo tracts.
-- Expected: 36005021001 = 25.1% severe burden, 489 filings, 8 open 311
--           36005019700 = 43.4% severe burden, 556 filings, 0 open 311
SELECT census_tract_geoid, county_name, severe_rent_burden_pct, annual_filings_total, open_residential_311_count
FROM `a4i_housing.v_tract_context`
WHERE census_tract_geoid IN ('36005021001', '36005019700');
