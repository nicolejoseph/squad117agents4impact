import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '..');
const SERVER_ENTRY = path.join(PROJECT_ROOT, 'dist-server', 'server', 'index.js');

const TEST_PORT = 18123;
const BASE_URL = `http://127.0.0.1:${TEST_PORT}`;

let serverProcess = null;
let serverLogs = '';

async function waitForServerReady(timeoutMs = 10_000) {
  const deadline = Date.now() + timeoutMs;
  let lastError = null;
  while (Date.now() < deadline) {
    if (serverProcess && serverProcess.exitCode !== null) {
      throw new Error(
        `Server exited prematurely with code ${serverProcess.exitCode}.\nLogs:\n${serverLogs}`
      );
    }
    try {
      const res = await fetch(`${BASE_URL}/api/health`);
      if (res.ok) return;
      lastError = new Error(`HTTP ${res.status}`);
    } catch (err) {
      lastError = err;
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(
    `Timed out waiting for server at ${BASE_URL}/api/health (${lastError?.message}).\nLogs:\n${serverLogs}`
  );
}

async function apiJson(pathname, options = {}) {
  const headers = { ...(options.headers || {}) };
  if (options.body !== undefined && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
  const res = await fetch(`${BASE_URL}${pathname}`, {
    ...options,
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  return { res, status: res.status, headers: res.headers, json, text };
}

/**
 * Strict validator for Product Brief Section 6 Shared JSON Contract (all 10 required fields)
 * plus core domain invariants: zero DECOY-* leakage and deterministic fund gating.
 */
function assertSharedJsonContract(payload, expectedStatus) {
  assert.ok(payload && typeof payload === 'object', 'Payload must be an object');

  const requiredTopLevelFields = [
    'case_status',
    'hearing_summary',
    'kept_311',
    'set_aside_311',
    'statute',
    'funds',
    'tract_context',
    'evidentiary_boundary',
    'attorney_memo_draft',
    'tenant_printout',
  ];
  for (const field of requiredTopLevelFields) {
    assert.ok(
      Object.prototype.hasOwnProperty.call(payload, field),
      `Missing required Section 6 contract field: "${field}"`
    );
  }

  // 1. case_status
  assert.ok(
    payload.case_status === 'CORROBORATED' || payload.case_status === 'SILENT_BLOCK_FALLBACK',
    `Invalid case_status: ${payload.case_status}`
  );
  if (expectedStatus) {
    assert.equal(payload.case_status, expectedStatus);
  }

  // 2. hearing_summary
  assert.equal(typeof payload.hearing_summary, 'string');
  assert.ok(payload.hearing_summary.trim().length > 0, 'hearing_summary must be non-empty');

  // 3. kept_311
  assert.ok(Array.isArray(payload.kept_311), 'kept_311 must be an array');
  for (let i = 0; i < payload.kept_311.length; i += 1) {
    const rec = payload.kept_311[i];
    assert.equal(typeof rec.request_id, 'string');
    assert.ok(rec.request_id.trim().length > 0);
    assert.ok(
      !rec.request_id.startsWith('DECOY-'),
      `DECOY leakage detected in kept_311: ${rec.request_id}`
    );
    assert.equal(typeof rec.block_address, 'string');
    assert.ok(rec.block_address.trim().length > 0);
    assert.equal(typeof rec.complaint_type, 'string');
    assert.ok(rec.complaint_type.trim().length > 0);
    assert.equal(rec.status, 'Open', `kept_311 record ${rec.request_id} must have status "Open"`);
    assert.equal(typeof rec.similarity, 'number');
    assert.ok(
      Number.isFinite(rec.similarity) && rec.similarity > 0 && rec.similarity <= 1,
      `Invalid similarity on kept_311[${i}]: ${rec.similarity}`
    );
    assert.equal(typeof rec.summary, 'string');
    assert.ok(rec.summary.trim().length > 0);
    if (i > 0) {
      assert.ok(
        payload.kept_311[i - 1].similarity >= rec.similarity,
        'kept_311 must be sorted descending by similarity'
      );
    }
  }

  // 4. set_aside_311
  assert.ok(Array.isArray(payload.set_aside_311), 'set_aside_311 must be an array');
  for (let i = 0; i < payload.set_aside_311.length; i += 1) {
    const rec = payload.set_aside_311[i];
    assert.equal(typeof rec.request_id, 'string');
    assert.ok(rec.request_id.trim().length > 0);
    assert.equal(typeof rec.block_address, 'string');
    assert.ok(rec.block_address.trim().length > 0);
    assert.equal(typeof rec.similarity, 'number');
    assert.ok(
      Number.isFinite(rec.similarity) && rec.similarity > 0 && rec.similarity <= 1,
      `Invalid similarity on set_aside_311[${i}]: ${rec.similarity}`
    );
    assert.equal(typeof rec.reason, 'string');
    assert.ok(rec.reason.trim().length > 0);
    if (i > 0) {
      assert.ok(
        payload.set_aside_311[i - 1].similarity >= rec.similarity,
        'set_aside_311 must be sorted descending by similarity'
      );
    }
  }

  // Consistency between case_status and kept_311 count
  if (payload.case_status === 'CORROBORATED') {
    assert.ok(payload.kept_311.length > 0, 'CORROBORATED case must have kept_311.length > 0');
  } else {
    assert.equal(payload.kept_311.length, 0, 'SILENT_BLOCK_FALLBACK must have kept_311.length === 0');
  }

  // 5. statute
  assert.ok(payload.statute && typeof payload.statute === 'object');
  assert.equal(typeof payload.statute.code_citation, 'string');
  assert.ok(payload.statute.code_citation.trim().length > 0);
  assert.equal(typeof payload.statute.title, 'string');
  assert.ok(payload.statute.title.trim().length > 0);
  assert.equal(typeof payload.statute.summary, 'string');
  assert.ok(payload.statute.summary.trim().length > 0);

  // 6. funds + deterministic gating invariant
  assert.ok(Array.isArray(payload.funds) && payload.funds.length >= 2, 'funds must have >= 2 items');
  const validFundStatuses = new Set(['PRIMARY', 'FALLBACK', 'INELIGIBLE_PENDING_311']);
  for (const fund of payload.funds) {
    assert.equal(typeof fund.program_name, 'string');
    assert.ok(fund.program_name.trim().length > 0);
    assert.equal(typeof fund.agency, 'string');
    assert.ok(fund.agency.trim().length > 0);
    assert.equal(typeof fund.requires_open_habitability_case, 'boolean');
    assert.ok(validFundStatuses.has(fund.status), `Invalid fund status: ${fund.status}`);
    assert.equal(typeof fund.rationale, 'string');
    assert.ok(fund.rationale.trim().length > 0);
    assert.equal(typeof fund.intake_url, 'string');
    assert.match(fund.intake_url, /^https:\/\/.+/);

    if (fund.requires_open_habitability_case) {
      if (payload.kept_311.length > 0) {
        assert.equal(
          fund.status,
          'PRIMARY',
          `Habitability-gated fund "${fund.program_name}" must be PRIMARY when kept_311.length > 0`
        );
      } else {
        assert.equal(
          fund.status,
          'INELIGIBLE_PENDING_311',
          `Habitability-gated fund "${fund.program_name}" must be INELIGIBLE_PENDING_311 when kept_311.length === 0`
        );
      }
    }
  }
  const primaryFunds = payload.funds.filter((f) => f.status === 'PRIMARY');
  assert.equal(primaryFunds.length, 1, 'Exactly one fund must have status PRIMARY');
  if (payload.kept_311.length === 0) {
    assert.equal(
      primaryFunds[0].requires_open_habitability_case,
      false,
      'Silent block PRIMARY fund must have requires_open_habitability_case === false'
    );
  }

  // 7. tract_context
  assert.ok(payload.tract_context && typeof payload.tract_context === 'object');
  assert.equal(typeof payload.tract_context.census_tract_geoid, 'string');
  assert.match(
    payload.tract_context.census_tract_geoid,
    /^36\d{9}$/,
    `census_tract_geoid must be an 11-char NYC FIPS-36 string, got: ${payload.tract_context.census_tract_geoid}`
  );
  assert.equal(typeof payload.tract_context.severe_rent_burden_pct, 'number');
  assert.ok(
    payload.tract_context.severe_rent_burden_pct > 0 &&
      payload.tract_context.severe_rent_burden_pct < 100
  );
  assert.equal(typeof payload.tract_context.annual_modeled_filings, 'number');
  assert.ok(
    Number.isInteger(payload.tract_context.annual_modeled_filings) &&
      payload.tract_context.annual_modeled_filings > 0
  );
  assert.equal(typeof payload.tract_context.provenance, 'string');
  assert.ok(payload.tract_context.provenance.trim().length > 0);

  // 8. evidentiary_boundary
  assert.equal(typeof payload.evidentiary_boundary, 'string');
  assert.ok(payload.evidentiary_boundary.trim().length > 0);

  // 9. attorney_memo_draft
  assert.equal(typeof payload.attorney_memo_draft, 'string');
  assert.ok(payload.attorney_memo_draft.trim().length > 0);

  // 10. tenant_printout
  assert.ok(payload.tenant_printout && typeof payload.tenant_printout === 'object');
  assert.equal(typeof payload.tenant_printout.court_reminder, 'string');
  assert.ok(payload.tenant_printout.court_reminder.trim().length > 0);
  assert.equal(typeof payload.tenant_printout.matched_fund_plain, 'string');
  assert.ok(payload.tenant_printout.matched_fund_plain.trim().length > 0);
  assert.ok(
    Array.isArray(payload.tenant_printout.monday_checklist) &&
      payload.tenant_printout.monday_checklist.length === 4,
    'tenant_printout.monday_checklist must be an array of 4 items'
  );
  for (const item of payload.tenant_printout.monday_checklist) {
    assert.equal(typeof item, 'string');
    assert.ok(item.trim().length > 0);
  }
  if (payload.case_status === 'CORROBORATED') {
    assert.equal(
      payload.tenant_printout.silent_block_311_script,
      null,
      'silent_block_311_script must be null when CORROBORATED'
    );
  } else {
    assert.equal(typeof payload.tenant_printout.silent_block_311_script, 'string');
    assert.ok(
      payload.tenant_printout.silent_block_311_script.trim().length > 0,
      'silent_block_311_script must be non-empty when SILENT_BLOCK_FALLBACK'
    );
  }
}

before(async () => {
  assert.ok(
    fs.existsSync(SERVER_ENTRY),
    `Compiled server not found at ${SERVER_ENTRY}. Run "npm run build" first.`
  );

  serverProcess = spawn(process.execPath, [SERVER_ENTRY], {
    cwd: PROJECT_ROOT,
    env: {
      ...process.env,
      PORT: String(TEST_PORT),
      AGENT_BACKEND_URL: '',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  serverProcess.stdout.on('data', (chunk) => {
    serverLogs += chunk.toString();
  });
  serverProcess.stderr.on('data', (chunk) => {
    serverLogs += chunk.toString();
  });

  await waitForServerReady();
});

after(async () => {
  if (!serverProcess || serverProcess.exitCode !== null) return;
  const exited = new Promise((resolve) => serverProcess.once('exit', resolve));
  serverProcess.kill('SIGTERM');
  const timeout = setTimeout(() => {
    if (serverProcess && serverProcess.exitCode === null) {
      serverProcess.kill('SIGKILL');
    }
  }, 3000);
  await exited;
  clearTimeout(timeout);
});

describe('1. Health, Contract Metadata, CORS & SPA Fallback', () => {
  it('GET /api/health returns service status, NYC metadata, mode, and dataset counts', async () => {
    const { status, json } = await apiJson('/api/health');
    assert.equal(status, 200);
    assert.equal(json.status, 'ok');
    assert.equal(json.service, 'rtc-stabilization-navigator');
    assert.equal(json.metro, 'new-york');
    assert.equal(json.fips, '36');
    assert.equal(json.mode, 'DEMO_WEB_SERVICE');
    assert.equal(json.agent_backend_url, null);
    assert.deepEqual(json.dataset_counts, {
      nyc_tracts: 168,
      demo_blocks_indexed: 5,
      demo_311_records: 19,
      statutes: 3,
      relief_programs: 4,
    });
  });

  it('GET /api/contract returns Section 6 contract metadata and live endpoint URLs', async () => {
    const { status, json } = await apiJson('/api/contract');
    assert.equal(status, 200);
    assert.equal(json.contract_version, 'product-brief-sec-6');
    assert.match(json.invariant, /Vector search proposes, deterministic rules decide/i);
    assert.ok(json.how_to_connect_live_adk_agent.option_1_cloud_run_env_var.includes('AGENT_BACKEND_URL'));
    assert.ok(json.how_to_connect_live_adk_agent.option_2_runtime_ui_override.includes('API & Agent Link'));

    const expectedEndpoints = [
      'health',
      'presets',
      'analyze',
      'followup',
      'equity_audit',
      'raw_311',
      'funds',
      'statutes',
    ];
    for (const key of expectedEndpoints) {
      assert.equal(typeof json.endpoints[key], 'string', `Missing endpoint "${key}" in /api/contract`);
      assert.ok(json.endpoints[key].includes(`127.0.0.1:${TEST_PORT}/api/`));
    }
  });

  it('CORS headers (access-control-allow-origin) are present on GET, POST, and OPTIONS preflight', async () => {
    const getRes = await fetch(`${BASE_URL}/api/health`, {
      headers: { Origin: 'https://example.org' },
    });
    assert.equal(getRes.status, 200);
    assert.equal(getRes.headers.get('access-control-allow-origin'), '*');

    const postRes = await fetch(`${BASE_URL}/api/intake/analyze`, {
      method: 'POST',
      headers: {
        Origin: 'https://example.org',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ notes: 'Monday 9:30 AM hearing on E 149 St. Radiators cold.' }),
    });
    assert.equal(postRes.status, 200);
    assert.equal(postRes.headers.get('access-control-allow-origin'), '*');

    const preflightRes = await fetch(`${BASE_URL}/api/intake/analyze`, {
      method: 'OPTIONS',
      headers: {
        Origin: 'https://example.org',
        'Access-Control-Request-Method': 'POST',
        'Access-Control-Request-Headers': 'Content-Type',
      },
    });
    assert.equal(preflightRes.status, 204);
    assert.equal(preflightRes.headers.get('access-control-allow-origin'), '*');
    assert.match(preflightRes.headers.get('access-control-allow-methods') || '', /POST/);
  });

  it('GET / serves the compiled React SPA HTML and unknown client routes fall back to index.html', async () => {
    const rootRes = await fetch(`${BASE_URL}/`);
    assert.equal(rootRes.status, 200);
    assert.match(rootRes.headers.get('content-type') || '', /text\/html/i);
    const rootHtml = await rootRes.text();
    assert.match(rootHtml, /<!doctype html>/i);
    assert.match(rootHtml, /id="root"/i);

    const spaRouteRes = await fetch(`${BASE_URL}/case/preview`);
    assert.equal(spaRouteRes.status, 200);
    assert.match(spaRouteRes.headers.get('content-type') || '', /text\/html/i);
    const spaHtml = await spaRouteRes.text();
    assert.match(spaHtml, /id="root"/i);

    const missingApiRes = await fetch(`${BASE_URL}/api/does-not-exist`);
    assert.equal(missingApiRes.status, 404);
  });
});

describe('2. Reference Data, Presets & Isolated Equity Audit Endpoints', () => {
  it('GET /api/presets returns both Bronx corroborated and Brooklyn silent presets', async () => {
    const { status, json } = await apiJson('/api/presets');
    assert.equal(status, 200);
    assert.ok(Array.isArray(json.presets));
    assert.equal(json.presets.length, 2);

    const bronx = json.presets.find((p) => p.id === 'bronx-corroborated');
    const brooklyn = json.presets.find((p) => p.id === 'brooklyn-silent');
    assert.ok(bronx, 'Missing bronx-corroborated preset');
    assert.equal(bronx.expected_status, 'CORROBORATED');
    assert.equal(bronx.borough, 'Bronx');
    assert.ok(bronx.notes.length > 40);

    assert.ok(brooklyn, 'Missing brooklyn-silent preset');
    assert.equal(brooklyn.expected_status, 'SILENT_BLOCK_FALLBACK');
    assert.equal(brooklyn.borough, 'Brooklyn');
    assert.ok(brooklyn.notes.length > 40);
  });

  it('GET /api/data/311 returns all demo complaints and supports ?borough and ?street filters', async () => {
    const all = await apiJson('/api/data/311');
    assert.equal(all.status, 200);
    assert.equal(all.json.count, 19);
    assert.equal(all.json.records.length, 19);

    const bronx = await apiJson('/api/data/311?borough=Bronx');
    assert.equal(bronx.status, 200);
    assert.equal(bronx.json.count, 9);
    assert.ok(bronx.json.records.every((r) => r.borough === 'Bronx'));

    const manhattanStreet = await apiJson('/api/data/311?borough=manhattan&street=nicholas');
    assert.equal(manhattanStreet.status, 200);
    assert.equal(manhattanStreet.json.count, 4);
    assert.ok(manhattanStreet.json.records.every((r) => r.street_key === 'st nicholas ave'));

    const none = await apiJson('/api/data/311?borough=Bronx&street=nonexistent-ave');
    assert.equal(none.status, 200);
    assert.equal(none.json.count, 0);
    assert.deepEqual(none.json.records, []);
  });

  it('GET /api/data/funds returns all 4 NYC relief programs with explicit habitability flags', async () => {
    const { status, json } = await apiJson('/api/data/funds');
    assert.equal(status, 200);
    assert.ok(Array.isArray(json.programs));
    assert.equal(json.programs.length, 4);

    const gated = json.programs.filter((p) => p.requires_open_habitability_case === true);
    const nonGated = json.programs.filter((p) => p.requires_open_habitability_case === false);
    assert.equal(gated.length, 1);
    assert.equal(nonGated.length, 3);
    for (const p of json.programs) {
      assert.match(p.intake_url, /^https:\/\/.+/);
      assert.ok(p.plain_description_en.length > 10);
      assert.ok(p.plain_description_es.length > 10);
    }
  });

  it('GET /api/data/statutes returns all 3 NYC housing maintenance statutes', async () => {
    const { status, json } = await apiJson('/api/data/statutes');
    assert.equal(status, 200);
    assert.ok(Array.isArray(json.statutes));
    assert.equal(json.statutes.length, 3);
    const citations = json.statutes.map((s) => s.code_citation);
    assert.ok(citations.includes('NYC Admin Code § 27-2029'));
    assert.ok(citations.includes('NYC Admin Code § 27-2017.3'));
    assert.ok(citations.includes('NYC Admin Code § 27-2005'));
  });

  it('GET /api/equity-audit returns internally consistent post-output NYC audit numbers', async () => {
    const { status, json } = await apiJson('/api/equity-audit');
    assert.equal(status, 200);
    assert.equal(json.total_tracts, 168);
    assert.equal(json.total_severe_burden_households, 49630);
    assert.equal(json.confirmed_by_311_households, 11210);
    assert.equal(
      json.headline_skipped_households,
      json.total_severe_burden_households - json.confirmed_by_311_households
    );
    assert.equal(json.headline_skipped_households, 38420);

    const boroughRows = json.rows.filter((r) => !r.is_total);
    const totalRow = json.rows.find((r) => r.is_total);
    assert.equal(boroughRows.length, 4);
    assert.ok(totalRow);

    assert.equal(
      boroughRows.reduce((acc, r) => acc + r.tracts, 0),
      totalRow.tracts
    );
    assert.equal(
      boroughRows.reduce((acc, r) => acc + r.severe_burden_households, 0),
      totalRow.severe_burden_households
    );
    assert.equal(
      boroughRows.reduce((acc, r) => acc + r.reached_311_only, 0),
      totalRow.reached_311_only
    );
    assert.equal(
      boroughRows.reduce((acc, r) => acc + r.reached_with_fallback, 0),
      totalRow.reached_with_fallback
    );

    assert.equal(json.provenance.length, 4);
    assert.match(json.isolation_statement, /never enters.*scoring/i);
  });
});

describe('3. Section 6 Shared JSON Contract, DECOY Isolation & Fund Gating', () => {
  it('Bronx Corroborated preset conforms strictly to Section 6 Contract with 3 kept and 6 DECOY-* set aside', async () => {
    const presetsRes = await apiJson('/api/presets');
    const bronxPreset = presetsRes.json.presets.find((p) => p.id === 'bronx-corroborated');

    const { status, json } = await apiJson('/api/intake/analyze', {
      method: 'POST',
      body: { notes: bronxPreset.notes, preset_id: bronxPreset.id },
    });

    assert.equal(status, 200);
    assertSharedJsonContract(json, 'CORROBORATED');
    assert.equal(json.source_mode, 'DEMO_WEB_SERVICE');
    assert.equal(json.case_id, 'RTC-2026-12-08-04');
    assert.equal(json.kept_311.length, 3);
    assert.equal(json.set_aside_311.length, 6);
    assert.ok(json.set_aside_311.every((d) => d.request_id.startsWith('DECOY-')));
    assert.equal(json.statute.code_citation, 'NYC Admin Code § 27-2029');
    assert.equal(json.tract_context.census_tract_geoid, '36005006000');
    assert.equal(json.pii_redacted, false);

    // Bilingual tenant printout parity
    assert.ok(json.tenant_printout_es);
    assert.equal(json.tenant_printout_es.silent_block_311_script, null);
    assert.equal(json.tenant_printout_es.monday_checklist.length, 4);
  });

  it('Brooklyn Silent Block preset conforms strictly to Section 6 Contract and gates habitability funds', async () => {
    const presetsRes = await apiJson('/api/presets');
    const brooklynPreset = presetsRes.json.presets.find((p) => p.id === 'brooklyn-silent');

    const { status, json } = await apiJson('/api/intake/analyze', {
      method: 'POST',
      body: { notes: brooklynPreset.notes, preset_id: brooklynPreset.id },
    });

    assert.equal(status, 200);
    assertSharedJsonContract(json, 'SILENT_BLOCK_FALLBACK');
    assert.equal(json.case_id, 'RTC-2026-12-08-07');
    assert.equal(json.kept_311.length, 0);
    assert.equal(json.set_aside_311.length, 0);
    assert.equal(json.statute.code_citation, 'NYC Admin Code § 27-2017.3');
    assert.equal(json.tract_context.census_tract_geoid, '36047115401');
    assert.equal(json.pii_redacted, false);

    const blocked = json.funds.filter((f) => f.requires_open_habitability_case);
    assert.equal(blocked.length, 1);
    assert.equal(blocked[0].status, 'INELIGIBLE_PENDING_311');

    const primary = json.funds.find((f) => f.status === 'PRIMARY');
    assert.equal(primary.program_name, 'City-wide ERAP Bridge');
    assert.equal(primary.requires_open_habitability_case, false);

    const fallback = json.funds.find((f) => f.status === 'FALLBACK');
    assert.equal(fallback.program_name, 'Brooklyn Family Stabilization Fund');
    assert.equal(fallback.requires_open_habitability_case, false);

    assert.match(json.tenant_printout.silent_block_311_script, /HPD · MOLD/);
    assert.ok(json.tenant_printout_es.silent_block_311_script);
    assert.match(json.tenant_printout_es.silent_block_311_script, /HPD · MOLD/);
  });

  it('Zero DECOY-* leakage invariant holds across EVERY indexed NYC block and raw dataset record', async () => {
    const raw311 = await apiJson('/api/data/311');
    const allRecords = raw311.json.records;
    const allDecoys = allRecords.filter((r) => r.request_id.startsWith('DECOY-'));
    assert.ok(allDecoys.length >= 9, `Expected >= 9 DECOY-* records, found ${allDecoys.length}`);

    // Verify every DECOY-* violates deterministic rules in source data
    for (const d of allDecoys) {
      const violatesRule =
        d.property_type !== 'Residential' || d.status !== 'Open' || d.violations_found <= 0;
      assert.ok(violatesRule, `DECOY record ${d.request_id} unexpectedly satisfies open residential rules`);
    }

    const streetsToProbe = [
      { streetKey: 'e 149 st', notes: 'Monday hearing, Bronx. Tenant on E 149 St. Cold radiators and hallway exposed wires.' },
      { streetKey: 'st nicholas ave', notes: 'Tuesday hearing, Manhattan. Tenant on St Nicholas Ave. Peeling lead paint and boiler outage.' },
      { streetKey: 'roosevelt ave', notes: 'Wednesday hearing, Queens. Tenant on Roosevelt Ave. Severe bathroom mold and no hot water.' },
      { streetKey: 'flatbush ave', notes: 'Thursday hearing, Brooklyn. Tenant on Flatbush Ave. Cold steam riser and ceiling leak with mold.' },
    ];

    for (const probe of streetsToProbe) {
      const { status, json } = await apiJson('/api/intake/analyze', {
        method: 'POST',
        body: { notes: probe.notes },
      });
      assert.equal(status, 200);
      assertSharedJsonContract(json, 'CORROBORATED');

      const expectedStreetRecords = allRecords.filter((r) => r.street_key === probe.streetKey);
      const expectedDecoyIds = new Set(
        expectedStreetRecords
          .filter((r) => r.request_id.startsWith('DECOY-'))
          .map((r) => r.request_id)
      );
      const expectedKeptIds = new Set(
        expectedStreetRecords
          .filter((r) => !r.request_id.startsWith('DECOY-'))
          .map((r) => r.request_id)
      );

      const actualKeptIds = new Set(json.kept_311.map((r) => r.request_id));
      const actualSetAsideIds = new Set(json.set_aside_311.map((r) => r.request_id));

      for (const decoyId of expectedDecoyIds) {
        assert.ok(
          !actualKeptIds.has(decoyId),
          `LEAK: ${decoyId} appeared in kept_311 for ${probe.streetKey}`
        );
        assert.ok(
          actualSetAsideIds.has(decoyId),
          `MISSING: ${decoyId} did not appear in set_aside_311 for ${probe.streetKey}`
        );
      }
      for (const keptId of expectedKeptIds) {
        assert.ok(
          actualKeptIds.has(keptId),
          `Expected open residential record ${keptId} in kept_311 for ${probe.streetKey}`
        );
        assert.ok(
          !actualSetAsideIds.has(keptId),
          `Open residential record ${keptId} should not be in set_aside_311 for ${probe.streetKey}`
        );
      }
    }
  });
});

describe('4. All 4 NYC Boroughs, Silent Override & Custom Street Handling', () => {
  it('Bronx (E 149 St) corroborates with Bronx tract & court context', async () => {
    const { status, json } = await apiJson('/api/intake/analyze', {
      method: 'POST',
      body: {
        notes: 'Monday 9:30 AM hearing, Bronx Housing Court. Tenant on E 149 St. Radiators cold, bedroom ceiling leak.',
      },
    });
    assert.equal(status, 200);
    assertSharedJsonContract(json, 'CORROBORATED');
    assert.equal(json.borough, 'Bronx');
    assert.equal(json.block_label, '100-block of E 149 St');
    assert.equal(json.tract_context.census_tract_geoid, '36005006000');
    assert.equal(json.funds.find((f) => f.status === 'PRIMARY').program_name, 'Bronx Emergency Habitability Grant');
  });

  it('Brooklyn Silent (Hendrix St) & Brooklyn Corroborated (Flatbush Ave) both resolve cleanly', async () => {
    const silent = await apiJson('/api/intake/analyze', {
      method: 'POST',
      body: {
        notes: 'Friday 10:00 AM hearing, Brooklyn Housing Court. Tenant on Hendrix St. Severe mold in bathroom and rent arrears.',
      },
    });
    assert.equal(silent.status, 200);
    assertSharedJsonContract(silent.json, 'SILENT_BLOCK_FALLBACK');
    assert.equal(silent.json.borough, 'Brooklyn');
    assert.equal(silent.json.block_label, '100-block of Hendrix St');
    assert.equal(silent.json.tract_context.census_tract_geoid, '36047115401');

    const corroborated = await apiJson('/api/intake/analyze', {
      method: 'POST',
      body: {
        notes: 'Tuesday 9:30 AM hearing, Brooklyn Housing Court. Tenant on Flatbush Ave. Cold radiators and ceiling water leak.',
      },
    });
    assert.equal(corroborated.status, 200);
    assertSharedJsonContract(corroborated.json, 'CORROBORATED');
    assert.equal(corroborated.json.borough, 'Brooklyn');
    assert.equal(corroborated.json.block_label, '100-block of Flatbush Ave');
    assert.equal(corroborated.json.tract_context.census_tract_geoid, '36047079802');
    assert.equal(corroborated.json.kept_311.length, 2);
    assert.equal(corroborated.json.set_aside_311.length, 1);
    assert.equal(corroborated.json.set_aside_311[0].request_id, 'DECOY-C-1940');
    assert.equal(
      corroborated.json.funds.find((f) => f.status === 'PRIMARY').program_name,
      'Brooklyn Emergency Habitability Grant'
    );
  });

  it('Manhattan (St Nicholas Ave) resolves with Manhattan tract, court, and decoys filtered', async () => {
    const { status, json } = await apiJson('/api/intake/analyze', {
      method: 'POST',
      body: {
        notes: 'Thursday 9:30 AM hearing, Manhattan Housing Court. Tenant on St Nicholas Ave. Boiler outage and peeling lead paint.',
      },
    });
    assert.equal(status, 200);
    assertSharedJsonContract(json, 'CORROBORATED');
    assert.equal(json.borough, 'Manhattan');
    assert.equal(json.block_label, '100-block of St Nicholas Ave');
    assert.equal(json.tract_context.census_tract_geoid, '36061022900');
    assert.equal(json.kept_311.length, 2);
    assert.equal(json.set_aside_311.length, 2);
    assert.equal(
      json.funds.find((f) => f.status === 'PRIMARY').program_name,
      'Manhattan Emergency Habitability Grant'
    );
  });

  it('Queens (Roosevelt Ave) resolves with Queens tract, mold statute, and zero-violation decoy filtered', async () => {
    const { status, json } = await apiJson('/api/intake/analyze', {
      method: 'POST',
      body: {
        notes: 'Wednesday 11:00 AM hearing, Queens Housing Court. Tenant on Roosevelt Ave. Black mold in bathroom and damp walls.',
      },
    });
    assert.equal(status, 200);
    assertSharedJsonContract(json, 'CORROBORATED');
    assert.equal(json.borough, 'Queens');
    assert.equal(json.block_label, '100-block of Roosevelt Ave');
    assert.equal(json.tract_context.census_tract_geoid, '36081028300');
    assert.equal(json.statute.code_citation, 'NYC Admin Code § 27-2017.3');
    assert.equal(json.kept_311.length, 2);
    assert.equal(json.set_aside_311.length, 1);
    assert.equal(json.set_aside_311[0].request_id, 'DECOY-Z-9104');
    assert.match(json.set_aside_311[0].reason, /Zero violations/i);
    assert.equal(
      json.funds.find((f) => f.status === 'PRIMARY').program_name,
      'Queens Emergency Habitability Grant'
    );
  });

  it('Arbitrary custom street input extracts custom 100-block label, infers borough, and satisfies contract', async () => {
    const { status, json } = await apiJson('/api/intake/analyze', {
      method: 'POST',
      body: {
        notes: 'Wednesday 10:30 AM nonpayment hearing, Queens Housing Court. Tenant on Steinway Street in Queens. Ceiling water leak and exposed electrical wires.',
      },
    });
    assert.equal(status, 200);
    assertSharedJsonContract(json, 'CORROBORATED');
    assert.equal(json.borough, 'Queens');
    assert.equal(json.block_label, '100-block of Steinway St');
    assert.ok(json.kept_311.every((k) => k.block_address.includes('Steinway St')));
    assert.equal(json.statute.code_citation, 'NYC Admin Code § 27-2005');
    assert.match(json.hearing_summary, /Wednesday at 10:30 AM/);
  });

  it('Explicit silent-block cue overrides a corroborated corridor into SILENT_BLOCK_FALLBACK', async () => {
    const { status, json } = await apiJson('/api/intake/analyze', {
      method: 'POST',
      body: {
        notes: 'Monday 9:30 AM hearing, Bronx Housing Court. Tenant on E 149 St. Severe mold, no prior 311 filed due to fear of retaliation.',
      },
    });
    assert.equal(status, 200);
    assertSharedJsonContract(json, 'SILENT_BLOCK_FALLBACK');
    assert.equal(json.borough, 'Bronx');
    assert.equal(json.kept_311.length, 0);
    assert.equal(
      json.funds.find((f) => f.requires_open_habitability_case).status,
      'INELIGIBLE_PENDING_311'
    );
    assert.equal(
      json.funds.find((f) => f.status === 'FALLBACK').program_name,
      'NYC HRA Emergency Arrears Grant (One-Shot Deal)'
    );
  });
});

describe('5. Street Name Normalization', () => {
  it('Normalizes "Saint Nicholas Avenue" -> "St Nicholas Ave" and matches Manhattan corridor', async () => {
    const { status, json } = await apiJson('/api/intake/analyze', {
      method: 'POST',
      body: {
        notes: 'Tomorrow 9:30 AM hearing, Manhattan Housing Court. Tenant on Saint Nicholas Avenue. Overnight boiler outage and cold radiators.',
      },
    });
    assert.equal(status, 200);
    assertSharedJsonContract(json, 'CORROBORATED');
    assert.ok(
      json.normalized_notes.includes('St Nicholas Ave'),
      `Expected "St Nicholas Ave" in normalized_notes, got: ${json.normalized_notes}`
    );
    assert.ok(!json.normalized_notes.includes('Saint Nicholas Avenue'));
    assert.equal(json.block_label, '100-block of St Nicholas Ave');
    assert.equal(json.borough, 'Manhattan');
  });

  it('Normalizes "East 149 Street" -> "E 149 St" and matches Bronx corridor', async () => {
    const { status, json } = await apiJson('/api/intake/analyze', {
      method: 'POST',
      body: {
        notes: 'Monday 9:30 AM hearing, Bronx Housing Court. Tenant on East 149 Street. Radiators cold and exposed electrical wiring.',
      },
    });
    assert.equal(status, 200);
    assertSharedJsonContract(json, 'CORROBORATED');
    assert.ok(
      json.normalized_notes.includes('E 149 St'),
      `Expected "E 149 St" in normalized_notes, got: ${json.normalized_notes}`
    );
    assert.ok(!json.normalized_notes.includes('East 149 Street'));
    assert.equal(json.block_label, '100-block of E 149 St');
    assert.equal(json.borough, 'Bronx');
  });

  it('Normalizes Boulevard, Road, and directional tokens (West/North/South)', async () => {
    const { status, json } = await apiJson('/api/intake/analyze', {
      method: 'POST',
      body: {
        notes: 'Tuesday 9:30 AM hearing, Queens Housing Court. Tenant near Queens Boulevard and West 145 Street by North Road.',
      },
    });
    assert.equal(status, 200);
    assertSharedJsonContract(json, 'CORROBORATED');
    assert.ok(json.normalized_notes.includes('Queens Blvd'));
    assert.ok(json.normalized_notes.includes('W 145 St'));
    assert.ok(json.normalized_notes.includes('N Rd'));
  });
});

describe('6. PII Scrubbing & Non-Name Protection', () => {
  it('Redacts Tenant Maria Lopez, Ms. Carmen Rivera, Apt 4B, Unit 12C, and #3A before analysis', async () => {
    const rawNotes =
      'Monday 9:30 AM hearing, Manhattan Housing Court. Tenant Maria Lopez lives at Saint Nicholas Avenue Apt 4B; household member Ms. Carmen Rivera previously in Unit 12C and #3A. No heat or hot water since Friday.';

    const { status, json } = await apiJson('/api/intake/analyze', {
      method: 'POST',
      body: { notes: rawNotes },
    });

    assert.equal(status, 200);
    assertSharedJsonContract(json, 'CORROBORATED');
    assert.equal(json.pii_redacted, true);
    assert.ok(Array.isArray(json.pii_redacted_items));
    assert.deepEqual(json.pii_redacted_items, ['2 tenant names', '3 unit numbers']);

    const fullSerialized = JSON.stringify(json);
    for (const rawPii of ['Maria Lopez', 'Carmen Rivera', 'Apt 4B', 'Unit 12C', '#3A']) {
      assert.ok(
        !fullSerialized.includes(rawPii),
        `Raw PII "${rawPii}" must never appear anywhere in the API response`
      );
    }

    assert.ok(json.normalized_notes.includes('[NAME-REDACTED]'));
    assert.ok(json.normalized_notes.includes('[UNIT-REDACTED]'));
    assert.equal(json.block_label, '100-block of St Nicholas Ave');
  });

  it('Redacts combined role+honorific ("Tenant Ms. Carmen Rivera") and avoids false positives on "unit has" / "apartment is"', async () => {
    const { status, json } = await apiJson('/api/intake/analyze', {
      method: 'POST',
      body: {
        notes:
          'Monday 9:30 AM hearing, Brooklyn Housing Court. Tenant Ms. Carmen Rivera in East New York. The unit has severe mold and the apartment is cold.',
      },
    });

    assert.equal(status, 200);
    assert.equal(json.pii_redacted, true);
    assert.deepEqual(json.pii_redacted_items, ['tenant name']);
    assert.ok(!JSON.stringify(json).includes('Carmen Rivera'));
    assert.ok(json.normalized_notes.includes('The unit has severe mold'));
    assert.ok(json.normalized_notes.includes('apartment is cold'));
    assert.equal(json.case_status, 'SILENT_BLOCK_FALLBACK');
    assert.equal(json.block_label, '100-block of Hendrix St');
  });

  it('Rejects malformed case_data objects and disallowed metadata SSRF URLs with 400', async () => {
    const malformed = await apiJson('/api/intake/followup', {
      method: 'POST',
      body: { question: 'Why was DECOY-C-4412 set aside?', case_data: {} },
    });
    assert.equal(malformed.status, 400);

    const ssrf = await apiJson('/api/intake/analyze', {
      method: 'POST',
      body: {
        notes: 'Monday hearing, Bronx E 149 St',
        agent_url_override: 'http://169.254.169.254/computeMetadata/v1/',
      },
    });
    assert.equal(ssrf.status, 400);
  });

  it('Does NOT mistakenly redact non-name words like "Bronx Housing" or borough/court phrases', async () => {
    const notes =
      'Monday 9:30 AM nonpayment hearing. Tenant Bronx Housing Court referral on East 149 Street. Client Brooklyn Court transfer note ignored. Cold radiators since Thursday.';

    const { status, json } = await apiJson('/api/intake/analyze', {
      method: 'POST',
      body: { notes },
    });

    assert.equal(status, 200);
    assertSharedJsonContract(json, 'CORROBORATED');
    assert.equal(json.pii_redacted, false);
    assert.deepEqual(json.pii_redacted_items, []);
    assert.ok(json.normalized_notes.includes('Bronx Housing'));
    assert.ok(json.normalized_notes.includes('Brooklyn Court'));
    assert.ok(!json.normalized_notes.includes('[NAME-REDACTED]'));
    assert.ok(!json.normalized_notes.includes('[UNIT-REDACTED]'));
  });
});

describe('7. Multi-Turn Follow-Up Q&A (/api/intake/followup)', () => {
  let bronxCase;
  let silentCase;

  before(async () => {
    const presetsRes = await apiJson('/api/presets');
    const bronxPreset = presetsRes.json.presets.find((p) => p.id === 'bronx-corroborated');
    const silentPreset = presetsRes.json.presets.find((p) => p.id === 'brooklyn-silent');

    bronxCase = (
      await apiJson('/api/intake/analyze', {
        method: 'POST',
        body: { notes: bronxPreset.notes, preset_id: bronxPreset.id },
      })
    ).json;

    silentCase = (
      await apiJson('/api/intake/analyze', {
        method: 'POST',
        body: { notes: silentPreset.notes, preset_id: silentPreset.id },
      })
    ).json;
  });

  it('Explains why specific DECOY-C-4412 was excluded and triggers EXPAND_SET_ASIDE', async () => {
    const { status, json } = await apiJson('/api/intake/followup', {
      method: 'POST',
      body: {
        case_id: bronxCase.case_id,
        question: 'Why did you set aside DECOY-C-4412?',
        case_data: bronxCase,
      },
    });
    assert.equal(status, 200);
    assert.equal(json.source_mode, 'DEMO_WEB_SERVICE');
    assert.match(json.answer, /DECOY-C-4412/);
    assert.match(json.answer, /Commercial property/i);
    assert.match(json.rule_trace, /REJECT \(DECOY-C-4412\)/);
    assert.equal(json.suggested_ui_action, 'EXPAND_SET_ASIDE');
  });

  it('Explains why the habitability grant is blocked on a Silent Block case', async () => {
    const { status, json } = await apiJson('/api/intake/followup', {
      method: 'POST',
      body: {
        case_id: silentCase.case_id,
        question: 'Why is the habitability grant blocked for this tenant?',
        case_data: silentCase,
      },
    });
    assert.equal(status, 200);
    assert.equal(json.source_mode, 'DEMO_WEB_SERVICE');
    assert.match(json.answer, /INELIGIBLE_PENDING_311/);
    assert.match(json.answer, /requires_open_habitability_case=TRUE/);
    assert.match(json.answer, /City-wide ERAP Bridge/);
    assert.match(json.rule_trace, /match_stabilization_funds\(has_open_residential_311=false\)/);
  });

  it('Explains RPAPL 755 rent-escrow motion and the 100-block evidentiary boundary', async () => {
    const { status, json } = await apiJson('/api/intake/followup', {
      method: 'POST',
      body: {
        case_id: bronxCase.case_id,
        question: 'Can the attorney move for rent escrow under RPAPL 755 based on these 311 records?',
        case_data: bronxCase,
        history: [
          {
            role: 'user',
            content: 'Why did you set aside DECOY-C-4412?',
            timestamp: '2026-12-08T14:00:00Z',
          },
          {
            role: 'assistant',
            content: 'DECOY-C-4412 was excluded as a Commercial property.',
            timestamp: '2026-12-08T14:00:01Z',
          },
        ],
      },
    });
    assert.equal(status, 200);
    assert.equal(json.source_mode, 'DEMO_WEB_SERVICE');
    assert.match(json.answer, /RPAPL § 755/);
    assert.match(json.answer, /100-block/i);
    assert.match(json.answer, /do NOT prove/i);
    assert.match(json.rule_trace, /evidentiary_boundary/);
  });

  it('Triggers Spanish translation action (SWITCH_TO_PRINTOUT_ES) when requested', async () => {
    const { status, json } = await apiJson('/api/intake/followup', {
      method: 'POST',
      body: {
        case_id: bronxCase.case_id,
        question: 'Translate the Tenant Printout to Spanish please.',
        case_data: bronxCase,
      },
    });
    assert.equal(status, 200);
    assert.equal(json.source_mode, 'DEMO_WEB_SERVICE');
    assert.equal(json.suggested_ui_action, 'SWITCH_TO_PRINTOUT_ES');
    assert.match(json.answer, /Spanish/i);
    assert.match(json.answer, /No firme/i);
    assert.match(json.rule_trace, /locale -> ES/);
  });

  it('Returns contextual case summary for general follow-up questions', async () => {
    const { status, json } = await apiJson('/api/intake/followup', {
      method: 'POST',
      body: {
        case_id: bronxCase.case_id,
        question: 'Summarize the key numbers for my supervisor.',
        case_data: bronxCase,
      },
    });
    assert.equal(status, 200);
    assert.match(json.answer, /RTC-2026-12-08-04/);
    assert.match(json.answer, /CORROBORATED/);
    assert.match(json.answer, /36005006000/);
  });
});

describe('8. Error Handling & Upstream Proxy Resilience', () => {
  it('POST /api/intake/analyze returns 400 on missing, empty, whitespace, or non-string notes', async () => {
    const invalidBodies = [{}, { notes: '' }, { notes: '   \n\t  ' }, { notes: 42 }, { notes: null }];
    for (const body of invalidBodies) {
      const { status, json } = await apiJson('/api/intake/analyze', {
        method: 'POST',
        body,
      });
      assert.equal(status, 400, `Expected 400 for body ${JSON.stringify(body)}, got ${status}`);
      assert.equal(typeof json.error, 'string');
      assert.match(json.error, /notes/i);
    }
  });

  it('POST /api/intake/followup returns 400 on missing/empty question or missing/non-object case_data', async () => {
    const dummyCase = {
      case_status: 'SILENT_BLOCK_FALLBACK',
      kept_311: [],
      set_aside_311: [],
      funds: [],
      statute: { code_citation: 'NYC Admin Code § 27-2005', title: 'Repair', summary: 'Duty' },
      tract_context: { census_tract_geoid: '36005006000', severe_rent_burden_pct: 31.4 },
    };

    const missingQuestionCases = [
      { case_data: dummyCase },
      { question: '', case_data: dummyCase },
      { question: '   ', case_data: dummyCase },
      { question: 123, case_data: dummyCase },
    ];
    for (const body of missingQuestionCases) {
      const { status, json } = await apiJson('/api/intake/followup', {
        method: 'POST',
        body,
      });
      assert.equal(status, 400);
      assert.match(json.error, /question/i);
    }

    const missingCaseDataCases = [
      { question: 'Why was it blocked?' },
      { question: 'Why was it blocked?', case_data: null },
      { question: 'Why was it blocked?', case_data: 'not-an-object' },
    ];
    for (const body of missingCaseDataCases) {
      const { status, json } = await apiJson('/api/intake/followup', {
        method: 'POST',
        body,
      });
      assert.equal(status, 400);
      assert.match(json.error, /case_data/i);
    }
  });

  it('POST /api/intake/analyze and /followup return 502 when agent_url_override is unreachable', async () => {
    const analyzeRes = await apiJson('/api/intake/analyze', {
      method: 'POST',
      body: {
        notes: 'Monday 9:30 AM hearing on E 149 St. Cold radiators.',
        agent_url_override: 'http://127.0.0.1:1',
      },
    });
    assert.equal(analyzeRes.status, 502);
    assert.match(analyzeRes.json.error, /Failed to reach configured ADK Agent endpoint/i);

    const followupRes = await apiJson('/api/intake/followup', {
      method: 'POST',
      body: {
        question: 'Why was it blocked?',
        case_data: { kept_311: [], set_aside_311: [], funds: [] },
        agent_url_override: 'http://127.0.0.1:1',
      },
    });
    assert.equal(followupRes.status, 502);
    assert.match(followupRes.json.error, /Failed to reach configured ADK Agent endpoint/i);
  });
});
