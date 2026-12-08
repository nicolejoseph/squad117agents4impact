-- 04_verification.sql
-- Proof that the eligibility filter removes every planted decoy and keeps every real open complaint.
-- Run each query separately.

-- V1. Filter outcome across all 174 complaints.
-- Expected:
--   ELIGIBLE                         | decoys 0 | real 165
--   EXCLUDED: Closed - Abated        | decoys 3 | real 0
--   EXCLUDED: Closed - No Violation  | decoys 3 | real 0
--   EXCLUDED: not residential        | decoys 3 | real 0
SELECT
  eligibility,
  COUNTIF(request_id LIKE 'DECOY-%')     AS decoys,
  COUNTIF(request_id NOT LIKE 'DECOY-%') AS real_complaints
FROM (
  SELECT request_id,
    CASE
      WHEN property_type != 'Residential' THEN 'EXCLUDED: not residential'
      WHEN closed_date IS NOT NULL THEN CONCAT('EXCLUDED: ', inspection_status)
      ELSE 'ELIGIBLE'
    END AS eligibility
  FROM `a4i_housing.complaints_embedded`
)
GROUP BY eligibility
ORDER BY eligibility;

-- V2. Decoys that survive the filter. Expected: 0
SELECT COUNT(1) AS decoys_after_filter
FROM `a4i_housing.complaints_embedded`
WHERE request_id LIKE 'DECOY-%'
  AND property_type = 'Residential' AND closed_date IS NULL;

-- V3. Citywide semantic search on the team's Story 1 script, every row labeled.
-- Expected: DECOY-* rows rank near the top (they sound relevant) and every one is EXCLUDED.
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
  TABLE `a4i_housing.complaints_embedded`, 'embedding',
  (SELECT AI.EMBED('radiators stone cold for two weeks, ceiling leaking onto the kitchen fuse box',
     connection_id => 'us.a4i-vertex', endpoint => 'gemini-embedding-2').result AS query_vec),
  query_column_to_search => 'query_vec', top_k => 20,
  options => '{"use_brute_force":true}')
ORDER BY distance;

-- V4. Fan-out check. Expected: 168 tracts, 168 distinct (one row per tract).
SELECT COUNT(1) AS rows_in_view, COUNT(DISTINCT census_tract_geoid) AS distinct_tracts
FROM `a4i_housing.v_tract_context`;

-- V5. GEOID integrity. Expected: 0
SELECT COUNTIF(LENGTH(census_tract_geoid) != 11) AS bad_geoids
FROM `a4i_housing.v_tract_context`;

-- V6. Keyword search vs. search by meaning (scoreboard).
-- Verified result:
--   Keyword search (no filter)  | returned 14 | decoys 6 | usable 8
--   Vector search, raw          | returned 20 | decoys 5 | usable 15
--   Vector search + our filter  | returned 15 | decoys 0 | usable 15
WITH kw AS (
  SELECT request_id, property_type, closed_date
  FROM `a4i_housing.municipal_311_housing_complaints`
  WHERE LOWER(complaint_narrative) LIKE '%no heat%' OR LOWER(complaint_narrative) LIKE '%mold%'
),
vs AS (
  SELECT base.request_id, base.property_type, base.closed_date
  FROM VECTOR_SEARCH(
    TABLE `a4i_housing.complaints_embedded`, 'embedding',
    (SELECT AI.EMBED('radiators stone cold for two weeks, ceiling leaking onto the kitchen fuse box',
       connection_id => 'us.a4i-vertex', endpoint => 'gemini-embedding-2').result AS query_vec),
    query_column_to_search => 'query_vec', top_k => 20,
    options => '{"use_brute_force":true}')
)
SELECT 'Keyword search (no filter)' AS method, COUNT(1) AS returned,
  COUNTIF(request_id LIKE 'DECOY-%') AS decoys_in_results,
  COUNTIF(property_type = 'Residential' AND closed_date IS NULL) AS usable_evidence
FROM kw
UNION ALL
SELECT 'Vector search, raw', COUNT(1),
  COUNTIF(request_id LIKE 'DECOY-%'),
  COUNTIF(property_type = 'Residential' AND closed_date IS NULL)
FROM vs
UNION ALL
SELECT 'Vector search + our filter', COUNTIF(property_type = 'Residential' AND closed_date IS NULL),
  COUNTIF(request_id LIKE 'DECOY-%' AND property_type = 'Residential' AND closed_date IS NULL),
  COUNTIF(property_type = 'Residential' AND closed_date IS NULL)
FROM vs;

-- V7. Spanish-language intake, Story 1 tract.
-- Verified result: same top-7 ranking as the English intake. NYC-19350355 (mold) first,
-- DECOY-NEWY-03 and DECOY-NEWY-06 still EXCLUDED.
SELECT base.request_id, base.property_type, base.inspection_status,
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
  (SELECT AI.EMBED('el agua gotea del techo del cuarto y hay moho negro en todo el baño',
     connection_id => 'us.a4i-vertex', endpoint => 'gemini-embedding-2').result AS query_vec),
  query_column_to_search => 'query_vec', top_k => 20,
  options => '{"use_brute_force":true}')
ORDER BY distance;

-- V8. Same words, same number of results: keyword vs. vector on "no heat" / "mold".
-- Removes the wording difference in V6. Both methods get the same terms and return 14 rows.
-- Record the result here after running.
WITH kw AS (
  SELECT request_id, property_type, closed_date
  FROM `a4i_housing.municipal_311_housing_complaints`
  WHERE LOWER(complaint_narrative) LIKE '%no heat%' OR LOWER(complaint_narrative) LIKE '%mold%'
),
vs AS (
  SELECT base.request_id, base.property_type, base.closed_date
  FROM VECTOR_SEARCH(
    TABLE `a4i_housing.complaints_embedded`, 'embedding',
    (SELECT AI.EMBED('no heat, mold',
       connection_id => 'us.a4i-vertex', endpoint => 'gemini-embedding-2').result AS query_vec),
    query_column_to_search => 'query_vec', top_k => 14,
    options => '{"use_brute_force":true}')
)
SELECT 'Keyword: no heat / mold' AS method, COUNT(1) AS returned,
  COUNTIF(request_id LIKE 'DECOY-%') AS decoys_in_results,
  COUNTIF(property_type = 'Residential' AND closed_date IS NULL) AS usable_evidence
FROM kw
UNION ALL
SELECT 'Vector: same words, raw', COUNT(1),
  COUNTIF(request_id LIKE 'DECOY-%'),
  COUNTIF(property_type = 'Residential' AND closed_date IS NULL)
FROM vs
UNION ALL
SELECT 'Vector: same words + our filter', COUNTIF(property_type = 'Residential' AND closed_date IS NULL),
  COUNTIF(request_id LIKE 'DECOY-%' AND property_type = 'Residential' AND closed_date IS NULL),
  COUNTIF(property_type = 'Residential' AND closed_date IS NULL)
FROM vs;
