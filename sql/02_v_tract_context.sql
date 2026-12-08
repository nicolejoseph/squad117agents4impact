-- 02_v_tract_context.sql
-- One row per census tract (168 for New York) with the neighborhood context used in every brief.
-- Fan-out safe: court_eviction_filings has 4 rows per tract (one per quarter), so filings are
-- summed per tract BEFORE the join. A direct join would count every row 4 times (174 -> 696).
-- No audit_* columns: this view feeds the agent, and demographic columns never enter the agent.

CREATE OR REPLACE VIEW `a4i_housing.v_tract_context` AS
WITH annual_filings AS (
  SELECT census_tract_geoid,
    SUM(nonpayment_filings_count + holdover_or_no_fault_filings_count) AS annual_filings_total,
    SUM(default_judgments_count) AS annual_defaults_total,
    ROUND(AVG(median_claimed_arrears_usd), 0) AS avg_claimed_arrears_usd
  FROM `a4i_housing.court_eviction_filings`
  GROUP BY census_tract_geoid
),
open_res_311 AS (
  SELECT census_tract_geoid, COUNT(1) AS open_residential_311_count
  FROM `a4i_housing.municipal_311_housing_complaints`
  WHERE property_type = 'Residential' AND closed_date IS NULL
  GROUP BY census_tract_geoid
)
SELECT
  a.census_tract_geoid, a.county_name, a.renter_occupied_units,
  ROUND(SAFE_DIVIDE(a.renter_hh_rent_50_pct_plus_count, a.renter_occupied_units / 100), 1) AS severe_rent_burden_pct,
  a.median_gross_rent, a.median_household_income, a.poverty_rate, a.no_vehicle_rate,
  COALESCE(f.annual_filings_total, 0)  AS annual_filings_total,   -- MODELED
  COALESCE(f.annual_defaults_total, 0) AS annual_defaults_total,  -- MODELED
  f.avg_claimed_arrears_usd,                                      -- MODELED
  COALESCE(c.open_residential_311_count, 0) AS open_residential_311_count
FROM `a4i_housing.acs_tract_housing_tenure` AS a
LEFT JOIN annual_filings AS f USING (census_tract_geoid)
LEFT JOIN open_res_311 AS c USING (census_tract_geoid);

-- Check: must return 168 (not 672)
SELECT COUNT(1) AS tracts FROM `a4i_housing.v_tract_context`;
