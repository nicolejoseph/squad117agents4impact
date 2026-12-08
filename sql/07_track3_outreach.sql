-- 07_track3_outreach.sql
-- OPTIONAL. Track 3: "Next quarter outreach".
-- Question: which NYC neighborhoods should a tenant-protection team door-knock first,
-- before next quarter's eviction filings land?
--
-- Built on v_tract_context (02), so filings are already summed across 4 quarters (no 4x fan-out).
-- Ranking uses only structural need: severe rent burden (REAL, ACS) and filings per 1,000
-- renter households (MODELED). It does NOT use 311 counts to rank, so neighborhoods that never
-- call 311 are not pushed down the list. 311 is used only to choose the KIND of outreach.
-- No audit_* columns in the view. The audit query at the end is the only place they appear.
-- No asterisks in arithmetic, so this file survives copy/paste through Discord.
-- Run each statement separately.

-- ---------------------------------------------------------------------------
-- T1. The outreach view
-- ---------------------------------------------------------------------------
CREATE OR REPLACE VIEW `a4i_housing.v_outreach_priority` AS
WITH base AS (
  SELECT t.*,
    ROUND(SAFE_DIVIDE(t.annual_filings_total, t.renter_occupied_units / 1000), 1) AS filings_per_1k_renters
  FROM `a4i_housing.v_tract_context` AS t
),
scored AS (
  SELECT base.*,
    ROUND((PERCENT_RANK() OVER (ORDER BY severe_rent_burden_pct)
         + PERCENT_RANK() OVER (ORDER BY filings_per_1k_renters)) / 2, 3) AS priority_score
  FROM base
)
SELECT scored.*,
  RANK() OVER (ORDER BY priority_score DESC) AS priority_rank,
  IF(open_residential_311_count >= 1, 'Known hazards', 'Silent') AS outreach_type,
  IF(open_residential_311_count >= 1,
     'Enroll tenants in habitability-gated funds now. Open 311 proof exists on record.',
     'Help tenants document hazards and file 311 inspection requests. Enroll in arrears funds that do not need an open case.'
  ) AS outreach_action
FROM scored;

-- ---------------------------------------------------------------------------
-- T2. Check: must return 168
-- ---------------------------------------------------------------------------
SELECT COUNT(1) AS tracts FROM `a4i_housing.v_outreach_priority`;

-- ---------------------------------------------------------------------------
-- T3. Top 15 neighborhoods to door-knock next quarter
-- ---------------------------------------------------------------------------
SELECT priority_rank, census_tract_geoid, county_name,
  severe_rent_burden_pct, filings_per_1k_renters, open_residential_311_count,
  priority_score, outreach_type, outreach_action
FROM `a4i_housing.v_outreach_priority`
ORDER BY priority_rank
LIMIT 15;

-- ---------------------------------------------------------------------------
-- T4. Mix of outreach types in the top 20 (how many silent vs. known-hazard tracts)
-- ---------------------------------------------------------------------------
SELECT outreach_type, COUNT(1) AS tracts_in_top_20
FROM `a4i_housing.v_outreach_priority`
WHERE priority_rank <= 20
GROUP BY outreach_type;

-- ---------------------------------------------------------------------------
-- T5. Agent tool query: plan_outreach
--     @county STRING  'Bronx County', 'Kings County', 'New York County', 'Queens County', or NULL for all
--     @top_n  INT64   how many tracts to return
-- ---------------------------------------------------------------------------
SELECT census_tract_geoid, county_name, severe_rent_burden_pct, filings_per_1k_renters,
  open_residential_311_count, priority_score, outreach_type, outreach_action
FROM (
  SELECT p.*, ROW_NUMBER() OVER (ORDER BY priority_score DESC) AS rn
  FROM `a4i_housing.v_outreach_priority` AS p
  WHERE @county IS NULL OR county_name = @county
)
WHERE rn <= @top_n
ORDER BY rn;

-- ---------------------------------------------------------------------------
-- T6. Equity check for Track 3 (post-output audit, audit_* used ONLY here)
--     Compares the top 20 outreach tracts with the whole city.
-- ---------------------------------------------------------------------------
WITH g AS (
  SELECT census_tract_geoid, 'Top 20 outreach' AS grp
  FROM `a4i_housing.v_outreach_priority` WHERE priority_rank <= 20
  UNION ALL
  SELECT census_tract_geoid, 'Whole city' FROM `a4i_housing.v_outreach_priority`
)
SELECT g.grp, COUNT(1) AS tracts,
  ROUND(AVG(p.severe_rent_burden_pct), 1) AS severe_burden_pct,
  ROUND(AVG(p.filings_per_1k_renters), 1) AS filings_per_1k,
  COUNTIF(p.outreach_type = 'Silent') AS silent_tracts,
  ROUND(AVG(a.no_vehicle_rate) / 0.01, 1) AS no_vehicle_pct,
  ROUND(AVG(a.audit_black_share) / 0.01, 1) AS black_pct,
  ROUND(AVG(a.audit_hispanic_share) / 0.01, 1) AS hispanic_pct,
  ROUND(AVG(a.audit_asian_share) / 0.01, 1) AS asian_pct,
  ROUND(AVG(a.audit_white_share) / 0.01, 1) AS white_pct
FROM g
JOIN `a4i_housing.v_outreach_priority` AS p USING (census_tract_geoid)
JOIN `a4i_housing.acs_tract_housing_tenure` AS a USING (census_tract_geoid)
GROUP BY g.grp
ORDER BY g.grp DESC;
