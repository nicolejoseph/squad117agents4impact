-- 03_agent_tool_queries.sql
-- Parameterized queries for the agent's custom tools. Run each one separately.
-- Parameters use BigQuery named parameters (@name). See data/DATA_LANE_GUIDE.md for a Python example.
-- Each query starts with a '-- name:' line so code can load it by name, not by position.

-- ---------------------------------------------------------------------------
-- A) corroborate_intake_311: complaint search with exclusion reasons
--    @intake_text STRING   tenant's words
--    @tract_geoid STRING   11-character tract ID, or NULL for citywide search
--    Only eligibility = 'ELIGIBLE' rows are evidence. EXCLUDED rows explain what was set aside.
-- ---------------------------------------------------------------------------
-- name: complaint_search
SELECT
  base.request_id, base.block_address, base.census_tract_geoid,
  base.property_type, base.raw_complaint_type, base.inspection_status,
  ROUND(distance, 4) AS cosine_distance,
  CASE
    WHEN base.property_type != 'Residential' THEN 'EXCLUDED: not residential'
    WHEN base.closed_date IS NOT NULL THEN CONCAT('EXCLUDED: ', base.inspection_status)
    ELSE 'ELIGIBLE'
  END AS eligibility,
  base.complaint_narrative
FROM VECTOR_SEARCH(
  (SELECT * FROM `a4i_housing.complaints_embedded`
   WHERE @tract_geoid IS NULL OR census_tract_geoid = @tract_geoid),
  'embedding',
  (SELECT AI.EMBED(@intake_text,
     connection_id => 'us.a4i-vertex', endpoint => 'gemini-embedding-2').result AS query_vec),
  query_column_to_search => 'query_vec',
  top_k => 20,                              -- top_k runs BEFORE the eligibility filter
  options => '{"use_brute_force":true}'     -- exact search, tables are too small for an index
)
ORDER BY distance;

-- ---------------------------------------------------------------------------
-- B) match_stabilization_funds: fund search with the open-case rule
--    @intake_text   STRING
--    @has_open_case BOOL   TRUE if query A returned at least one ELIGIBLE row
-- ---------------------------------------------------------------------------
-- name: fund_match
SELECT
  base.bulletin_id, base.program_name, base.administering_agency,
  base.requires_open_habitability_case, base.residential_tenants_only,
  IF(base.requires_open_habitability_case AND NOT @has_open_case,
     'NOT YET: needs an open habitability case', 'CANDIDATE') AS fund_status,
  ROUND(distance, 4) AS cosine_distance,
  base.intake_url, base.raw_bulletin_text
FROM VECTOR_SEARCH(
  TABLE `a4i_housing.bulletins_embedded`, 'embedding',
  (SELECT AI.EMBED(@intake_text,
     connection_id => 'us.a4i-vertex', endpoint => 'gemini-embedding-2').result AS query_vec),
  query_column_to_search => 'query_vec',
  top_k => 4,
  options => '{"use_brute_force":true}'
)
ORDER BY distance;

-- ---------------------------------------------------------------------------
-- C) Statute search
--    @intake_text STRING
-- ---------------------------------------------------------------------------
-- name: statute_search
SELECT
  base.statute_section_id, base.code_citation, base.ordinance_title,
  ROUND(distance, 4) AS cosine_distance, base.raw_statute_text
FROM VECTOR_SEARCH(
  TABLE `a4i_housing.statutes_embedded`, 'embedding',
  (SELECT AI.EMBED(@intake_text,
     connection_id => 'us.a4i-vertex', endpoint => 'gemini-embedding-2').result AS query_vec),
  query_column_to_search => 'query_vec',
  top_k => 3,
  options => '{"use_brute_force":true}'
)
ORDER BY distance;

-- ---------------------------------------------------------------------------
-- D) Tract context
--    @tract_geoid STRING
-- ---------------------------------------------------------------------------
-- name: tract_context
SELECT *
FROM `a4i_housing.v_tract_context`
WHERE census_tract_geoid = @tract_geoid;
