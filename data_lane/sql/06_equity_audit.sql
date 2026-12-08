-- 06_equity_audit.sql
-- Post-output Equity Audit. audit_* columns appear ONLY in this file.
-- They are never used in search, filtering, fund matching, ranking or prompts.
-- Run each query separately.

-- E1. Tract groups: open-311 qualified vs. silent high-burden vs. whole city.
-- Silent high-burden = zero open residential 311 AND severe rent burden >= city median.
-- Averages are per tract (not population-weighted).
WITH city AS (
  SELECT APPROX_QUANTILES(severe_rent_burden_pct, 2)[OFFSET(1)] AS med
  FROM `a4i_housing.v_tract_context`
),
g AS (
  SELECT t.census_tract_geoid,
    CASE WHEN t.open_residential_311_count >= 1 THEN 'Open-311 qualified'
         WHEN t.severe_rent_burden_pct >= city.med THEN 'Silent high-burden'
         ELSE 'Other' END AS grp
  FROM `a4i_housing.v_tract_context` AS t CROSS JOIN city
  UNION ALL
  SELECT census_tract_geoid, 'Whole city' FROM `a4i_housing.v_tract_context`
)
SELECT g.grp, COUNT(1) AS tracts,
  ROUND(AVG(t.severe_rent_burden_pct), 1) AS severe_burden_pct,
  ROUND(AVG(SAFE_DIVIDE(t.annual_filings_total, t.renter_occupied_units / 1000)), 1) AS filings_per_1k,
  ROUND(AVG(a.no_vehicle_rate) / 0.01, 1) AS no_vehicle_pct,
  ROUND(AVG(a.audit_black_share) / 0.01, 1) AS black_pct,
  ROUND(AVG(a.audit_hispanic_share) / 0.01, 1) AS hispanic_pct,
  ROUND(AVG(a.audit_asian_share) / 0.01, 1) AS asian_pct,
  ROUND(AVG(a.audit_indigenous_share) / 0.01, 1) AS indigenous_pct,
  ROUND(AVG(a.audit_white_share) / 0.01, 1) AS white_pct
FROM g
JOIN `a4i_housing.v_tract_context` AS t USING (census_tract_geoid)
JOIN `a4i_housing.acs_tract_housing_tenure` AS a USING (census_tract_geoid)
GROUP BY g.grp
ORDER BY g.grp;

-- E2. Household-level reach by borough.
-- "in_311_tracts" = severely burdened renter households living in a tract with at least one
-- open residential 311 complaint. This is an upper bound on who a 311-only rule could reach,
-- because proof is checked at the 100-block level, not the tract.
SELECT
  a.county_name,
  COUNT(1) AS tracts,
  SUM(a.renter_hh_rent_50_pct_plus_count) AS severe_households,
  SUM(IF(t.open_residential_311_count >= 1, a.renter_hh_rent_50_pct_plus_count, 0)) AS in_311_tracts
FROM `a4i_housing.acs_tract_housing_tenure` AS a
JOIN `a4i_housing.v_tract_context` AS t USING (census_tract_geoid)
GROUP BY ROLLUP(a.county_name)
ORDER BY a.county_name;
