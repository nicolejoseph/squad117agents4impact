-- 01_embeddings.sql
-- Builds the three embedded tables used by semantic search.
-- Run once, after the five starter tables are loaded and the us.a4i-vertex connection exists.
-- Re-running is safe (CREATE OR REPLACE). Expected row counts: 174, 4, 3.

-- 311 complaints: keep only the columns the agent needs, plus the embedding.
CREATE OR REPLACE TABLE `a4i_housing.complaints_embedded` AS
SELECT
  request_id, state_code, metro_area, census_tract_geoid, block_address,
  property_type, raw_complaint_type, inspection_status, closed_date, complaint_narrative,
  embedded.result AS embedding
FROM (
  SELECT *,
    AI.EMBED(complaint_narrative,
      connection_id => 'us.a4i-vertex',
      endpoint => 'gemini-embedding-2') AS embedded
  FROM `a4i_housing.municipal_311_housing_complaints`
)
WHERE embedded.status = '';  -- AI.EMBED returns STRUCT<result, status>, drop any failed rows

-- Relief funds
CREATE OR REPLACE TABLE `a4i_housing.bulletins_embedded` AS
SELECT * EXCEPT(embedded), embedded.result AS embedding
FROM (
  SELECT *,
    AI.EMBED(raw_bulletin_text,
      connection_id => 'us.a4i-vertex',
      endpoint => 'gemini-embedding-2') AS embedded
  FROM `a4i_housing.rental_relief_program_bulletins`
)
WHERE embedded.status = '';

-- Housing statutes
CREATE OR REPLACE TABLE `a4i_housing.statutes_embedded` AS
SELECT * EXCEPT(embedded), embedded.result AS embedding
FROM (
  SELECT *,
    AI.EMBED(raw_statute_text,
      connection_id => 'us.a4i-vertex',
      endpoint => 'gemini-embedding-2') AS embedded
  FROM `a4i_housing.municipal_housing_ordinance_statutes`
)
WHERE embedded.status = '';

-- Row-count check: expect 174 | 4 | 3
SELECT
  (SELECT COUNT(1) FROM `a4i_housing.complaints_embedded`) AS complaints,
  (SELECT COUNT(1) FROM `a4i_housing.bulletins_embedded`)  AS funds,
  (SELECT COUNT(1) FROM `a4i_housing.statutes_embedded`)   AS laws;
