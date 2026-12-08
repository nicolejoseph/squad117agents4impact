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
