-- 08_fund_rules.sql
-- Turns the income limit and maximum award inside each fund's free text into structured columns,
-- so income eligibility is a deterministic rule, not an LLM reading of raw_bulletin_text.
-- This is a VIEW over the starter table: the source table and its schema are not changed.
-- Run each statement separately.

-- R1. Structured fund rules
CREATE OR REPLACE VIEW `a4i_housing.v_fund_rules` AS
SELECT
  bulletin_id, program_name, administering_agency,
  requires_open_habitability_case, residential_tenants_only,
  SAFE_CAST(REGEXP_EXTRACT(raw_bulletin_text, r'<=\s{0,3}(\d+)\s{0,3}%') AS INT64) AS income_limit_pct,
  CASE
    WHEN REGEXP_CONTAINS(raw_bulletin_text, r'FPL|Federal Poverty') THEN 'FPL'
    WHEN REGEXP_CONTAINS(raw_bulletin_text, r'AMI|Area Median') THEN 'AMI'
  END AS income_limit_basis,
  SAFE_CAST(REPLACE(REGEXP_EXTRACT(raw_bulletin_text, r'up to \$([\d,]+)'), ',', '') AS INT64) AS max_award_usd,
  intake_url,
  raw_bulletin_text
FROM `a4i_housing.rental_relief_program_bulletins`;

-- R2. Check. Expected for New York:
--   BUL-NY-01 One Shot Deal                  | 200 | FPL  | 15000
--   BUL-NY-02 Right to Counsel & Spiegel     | 200 | FPL  |  4000
--   BUL-NY-03 CityFHEPS                      | 200 | FPL  | 18000
--   BUL-NY-04 Emergency Repair Program       | NULL| NULL |  5500  (no income limit stated)
SELECT bulletin_id, program_name, requires_open_habitability_case,
  income_limit_pct, income_limit_basis, max_award_usd
FROM `a4i_housing.v_fund_rules`
ORDER BY bulletin_id;

-- R3. Agent tool query: fully deterministic fund eligibility
--     @has_open_case        BOOL    from corroborate_intake_311
--     @household_income_pct INT64   household income as % of the stated basis (e.g. % of FPL),
--                                   from intake, or NULL if not yet known
-- name: fund_eligibility
SELECT
  bulletin_id, program_name, administering_agency,
  requires_open_habitability_case, income_limit_pct, income_limit_basis, max_award_usd, intake_url,
  CASE
    WHEN requires_open_habitability_case AND NOT @has_open_case
      THEN 'NOT YET: needs an open habitability case'
    WHEN income_limit_pct IS NOT NULL AND @household_income_pct IS NULL
      THEN 'CHECK INCOME: limit is ' || CAST(income_limit_pct AS STRING) || '% ' || income_limit_basis
    WHEN income_limit_pct IS NOT NULL AND @household_income_pct > income_limit_pct
      THEN 'NOT ELIGIBLE: income above ' || CAST(income_limit_pct AS STRING) || '% ' || income_limit_basis
    ELSE 'CANDIDATE'
  END AS fund_status
FROM `a4i_housing.v_fund_rules`
ORDER BY requires_open_habitability_case DESC, max_award_usd DESC;
