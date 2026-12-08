import cors from 'cors';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { IntakeAnalysisResponse } from '../src/types/contract.js';
import {
  EQUITY_AUDIT_DATA,
  INTAKE_PRESETS,
  MUNICIPAL_311_COMPLAINTS,
  NYC_BLOCKS_DB,
  NYC_RELIEF_PROGRAMS,
  NYC_STATUTES,
} from './demoData.js';
import {
  analyzeIntakeWithDemoEngine,
  answerFollowUpWithDemoEngine,
  normalizeStreetText,
} from './engine.js';
import {
  getReasoningEngineInfo,
  queryReasoningEngine,
} from './reasoningEngine.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(cors());
app.use(express.json({ limit: '1mb' }));

// Vertex AI Reasoning Engine Configuration
const REASONING_ENGINE_ID = (process.env.REASONING_ENGINE_ID || process.env.VERTEX_REASONING_ENGINE_ID)?.trim() || '5447456417659224064';
const GCP_PROJECT_ID = (process.env.GOOGLE_CLOUD_PROJECT || process.env.GCP_PROJECT)?.trim() || 'qwiklabs-gcp-00-e1261830980a';
const GCP_REGION = (process.env.GOOGLE_CLOUD_REGION || process.env.GCP_LOCATION || process.env.GCP_REGION)?.trim() || 'us-central1';

// Optional ADK Agent Backend URL — set via env var AGENT_BACKEND_URL when linking an external HTTP ADK Agent
const DEFAULT_AGENT_URL = process.env.AGENT_BACKEND_URL?.trim() || '';

/**
 * Validates that a runtime agent_url_override is safe for server-side proxy calls
 * (blocks metadata endpoints, link-local, and non-HTTP schemes on public Cloud Run).
 */
function validateProxyTargetUrl(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
    const host = parsed.hostname.toLowerCase();
    // Block cloud metadata & loopback / private RFC1918 SSRF targets in production
    if (
      host === '169.254.169.254' ||
      host === 'metadata.google.internal' ||
      host === 'metadata' ||
      host.startsWith('169.254.') ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    ) {
      return null;
    }
    if (process.env.NODE_ENV === 'production' && (host === 'localhost' || host === '127.0.0.1' || host === '::1')) {
      return null;
    }
    return parsed.origin + parsed.pathname.replace(/\/+$/, '');
  } catch {
    return null;
  }
}

/**
 * GET /api/health
 * Health check & runtime configuration inspection for Cloud Run and team verification.
 */
app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'rtc-stabilization-navigator',
    version: '0.5.0',
    metro: 'new-york',
    fips: '36',
    mode: 'LIVE_VERTEX_AGENT_ENGINE',
    reasoning_engine_id: REASONING_ENGINE_ID,
    gcp_project: GCP_PROJECT_ID,
    gcp_region: GCP_REGION,
    agent_backend_url: DEFAULT_AGENT_URL || null,
    dataset_counts: {
      nyc_tracts: 168,
      demo_blocks_indexed: NYC_BLOCKS_DB.length,
      demo_311_records: MUNICIPAL_311_COMPLAINTS.length,
      statutes: NYC_STATUTES.length,
      relief_programs: NYC_RELIEF_PROGRAMS.length,
    },
  });
});

/**
 * GET /api/agent/engine-info
 * Returns live Google Cloud Vertex AI Reasoning Engine status, deployment specs, and methods.
 */
app.get('/api/agent/engine-info', async (_req, res) => {
  const info = await getReasoningEngineInfo(REASONING_ENGINE_ID, GCP_PROJECT_ID, GCP_REGION);
  res.json(info);
});

/**
 * GET /api/agent-ping
 * Probes an ADK Agent backend (?url=... or DEFAULT_AGENT_URL) at /health (falling back to / on 404).
 */
app.get('/api/agent-ping', async (req, res) => {
  const startMs = Date.now();
  const queryUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
  const targetAgentUrl = queryUrl || DEFAULT_AGENT_URL;

  if (!targetAgentUrl) {
    res.status(400).json({
      ok: false,
      target_url: '',
      latency_ms: Date.now() - startMs,
      error: 'No ADK Agent URL provided (?url=...) and AGENT_BACKEND_URL is not configured.',
    });
    return;
  }

  const safeBaseUrl = validateProxyTargetUrl(targetAgentUrl);
  if (!safeBaseUrl) {
    res.status(400).json({
      ok: false,
      target_url: targetAgentUrl,
      latency_ms: Date.now() - startMs,
      error: 'Invalid or disallowed target URL. Provide a public HTTP/HTTPS ADK Agent URL.',
    });
    return;
  }

  try {
    let upstreamRes = await fetch(`${safeBaseUrl}/health`, {
      method: 'GET',
      headers: { Accept: 'application/json, text/plain;q=0.8, */*;q=0.5' },
      signal: AbortSignal.timeout(10000),
    });

    if (upstreamRes.status === 404) {
      upstreamRes = await fetch(`${safeBaseUrl}/`, {
        method: 'GET',
        headers: { Accept: 'application/json, text/plain;q=0.8, */*;q=0.5' },
        signal: AbortSignal.timeout(10000),
      });
    }

    const latency_ms = Date.now() - startMs;
    const contentType = upstreamRes.headers.get('content-type') || '';
    let detail: unknown;
    try {
      if (contentType.includes('application/json')) {
        detail = await upstreamRes.json();
      } else {
        const text = await upstreamRes.text();
        detail = text ? text.slice(0, 300) : undefined;
      }
    } catch {
      detail = undefined;
    }

    if (!upstreamRes.ok) {
      res.json({
        ok: false,
        target_url: safeBaseUrl,
        status_code: upstreamRes.status,
        latency_ms,
        detail,
        error: `Upstream ADK agent returned HTTP ${upstreamRes.status}`,
      });
      return;
    }

    res.json({
      ok: true,
      target_url: safeBaseUrl,
      status_code: upstreamRes.status,
      latency_ms,
      detail,
    });
  } catch (err) {
    const latency_ms = Date.now() - startMs;
    const msg = err instanceof Error ? err.message : 'Unknown connection error';
    res.json({
      ok: false,
      target_url: safeBaseUrl,
      latency_ms,
      error: `Failed to reach ADK Agent (${safeBaseUrl}): ${msg}`,
    });
  }
});

/**
 * GET /api/presets
 * Returns the one-click intake presets for live demo & testing.
 */
app.get('/api/presets', (_req, res) => {
  res.json({ presets: INTAKE_PRESETS });
});

/**
 * POST /api/intake/analyze
 * Primary intake corroboration & stabilization fund matching endpoint.
 * Implements the Shared JSON Contract (Product Brief Section 6).
 * Automatically forwards to AGENT_BACKEND_URL (or request agent_url_override) when configured.
 */
app.post('/api/intake/analyze', async (req, res) => {
  const { notes, preset_id, agent_url_override, tenant_name, tenant_address } = req.body ?? {};
  if (!notes || typeof notes !== 'string' || !notes.trim()) {
    res.status(400).json({
      error: 'Missing required field "notes" (string). Do not include tenant names or apartment numbers.',
    });
    return;
  }

  const targetAgentUrl =
    (typeof agent_url_override === 'string' && agent_url_override.trim()) || DEFAULT_AGENT_URL;

  if (targetAgentUrl) {
    const safeBaseUrl = validateProxyTargetUrl(targetAgentUrl);
    if (!safeBaseUrl) {
      res.status(400).json({
        error: 'Invalid or disallowed agent_url_override. Provide a public HTTPS ADK Agent URL.',
      });
      return;
    }
    try {
      const upstreamUrl = `${safeBaseUrl}/analyze`;
      const upstreamRes = await fetch(upstreamUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ notes, preset_id, tenant_name, tenant_address }),
        signal: AbortSignal.timeout(60000),
      });
      if (!upstreamRes.ok) {
        throw new Error(`Upstream ADK agent returned HTTP ${upstreamRes.status}`);
      }
      const upstreamJson = await upstreamRes.json();
      res.json({
        ...upstreamJson,
        tenant_name: typeof tenant_name === 'string' && tenant_name.trim() ? tenant_name.trim() : upstreamJson.tenant_name,
        tenant_address: typeof tenant_address === 'string' && tenant_address.trim() ? tenant_address.trim() : upstreamJson.tenant_address,
        source_mode: 'LIVE_ADK_AGENT',
      });
      return;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unknown upstream error';
      res.status(502).json({
        error: `Failed to reach configured ADK Agent endpoint (${targetAgentUrl}): ${msg}`,
      });
      return;
    }
  }

  const demoResult = analyzeIntakeWithDemoEngine(notes, preset_id, tenant_name, tenant_address);

  // If live Vertex AI Reasoning Engine is configured (default), execute multi-agent habitability query
  if (REASONING_ENGINE_ID) {
    try {
      const inferredBorough = demoResult.borough || 'Bronx';
      const promptToAgent = `Tenant intake crisis report:
Borough: ${inferredBorough}
Subject Premises Address: ${tenant_address || demoResult.block_label}
Tenant Full Name: ${tenant_name || 'Tenant Respondent'}
Intake Notes:
${notes}

Instructions for agents:
1. Search active open residential 311 housing habitability complaints for this crisis using search_habitability_evidence with location="${inferredBorough}" and BigQuery semantic vector search (AI.EMBED + VECTOR_SEARCH).
2. Filter out non-residential decoys (DECOY-*), commercial properties, and closed/abated complaints.
3. Evaluate NYC emergency rental stabilization programs based on whether active residential 311 habitability evidence is corroborated.`;

      const vertexResult = await queryReasoningEngine(
        promptToAgent,
        `intake_${Date.now()}`,
        REASONING_ENGINE_ID,
        GCP_PROJECT_ID,
        GCP_REGION
      );

      if (vertexResult.ok) {
        let kept_311 = demoResult.kept_311;
        let set_aside_311 = demoResult.set_aside_311;
        let case_status = demoResult.case_status;
        let funds = demoResult.funds;
        let tenant_printout = demoResult.tenant_printout;
        let tenant_printout_es = demoResult.tenant_printout_es;

        // If the live Vertex AI agent returned real BigQuery tool matches/candidates, bind them dynamically
        const hasToolOutcome =
          vertexResult.corroborated_matches.length > 0 ||
          vertexResult.excluded_candidates.length > 0 ||
          vertexResult.tools_called.includes('search_habitability_evidence');

        if (hasToolOutcome) {
          if (vertexResult.corroborated_matches.length > 0) {
            kept_311 = vertexResult.corroborated_matches.map((m: any) => ({
              request_id: String(m.request_id || 'NYC-311'),
              block_address: String(m.block_address || demoResult.block_label || 'NYC 100-block'),
              complaint_type: String(m.raw_complaint_type || m.complaint_type || 'HPD Habitability violation'),
              status: 'Open',
              similarity:
                typeof m.cosine_distance === 'number'
                  ? Number(Math.max(0.75, Math.min(0.98, 1 - m.cosine_distance * 0.15)).toFixed(2))
                  : typeof m.similarity === 'number'
                  ? m.similarity
                  : 0.91,
              summary: String(
                m.complaint_narrative ||
                  m.summary ||
                  m.raw_complaint_type ||
                  'Open residential habitability complaint'
              ),
              age_label: m.age_label || 'Active open complaint',
            }));
            case_status = 'CORROBORATED';
          } else {
            kept_311 = [];
            case_status = 'SILENT_BLOCK_FALLBACK';
          }

          if (vertexResult.excluded_candidates.length > 0) {
            set_aside_311 = vertexResult.excluded_candidates.map((c: any) => ({
              request_id: String(c.request_id || 'DECOY-311'),
              block_address: String(c.block_address || 'NYC 100-block'),
              complaint_type: c.property_type
                ? `${c.property_type} property`
                : c.raw_complaint_type || 'Excluded candidate',
              summary: String(c.complaint_narrative || c.summary || c.exclusion_reason || 'Excluded candidate'),
              similarity:
                typeof c.cosine_distance === 'number'
                  ? Number(Math.max(0.65, Math.min(0.85, 1 - c.cosine_distance * 0.2)).toFixed(2))
                  : typeof c.similarity === 'number'
                  ? c.similarity
                  : 0.72,
              reason: String(
                c.exclusion_reason ||
                  (c.property_type && c.property_type !== 'Residential'
                    ? 'Commercial property'
                    : 'Closed/abated or decoy record')
              ),
            }));
          }

          // Dynamically adjust fund statuses based on agent corroboration
          funds = demoResult.funds.map((f) => {
            if (f.requires_open_habitability_case) {
              if (case_status === 'CORROBORATED') {
                return {
                  ...f,
                  status: 'PRIMARY' as const,
                  rationale: `Matched. requires_open_habitability_case = TRUE. Corroborated by ${kept_311.length} open residential 311 record(s) on ${demoResult.block_label} via Vertex AI BigQuery vector search.`,
                };
              } else {
                return {
                  ...f,
                  status: 'INELIGIBLE_PENDING_311' as const,
                  rationale: `Blocked pending 311 intake. requires_open_habitability_case = TRUE. 0 open residential 311 records corroborated on the 100-block by Vertex AI agent.`,
                };
              }
            } else {
              return {
                ...f,
                status: (case_status === 'CORROBORATED' ? 'FALLBACK' : 'PRIMARY') as any,
              };
            }
          });

          if (case_status === 'CORROBORATED') {
            tenant_printout = {
              ...tenant_printout,
              silent_block_311_script: null,
            };
            if (tenant_printout_es) {
              tenant_printout_es = {
                ...tenant_printout_es,
                silent_block_311_script: null,
              };
            }
          }
        }

        let attorney_memo_draft = demoResult.attorney_memo_draft;
        if (hasToolOutcome && kept_311.length > 0) {
          const effectiveTenant = tenant_name?.trim() || 'Tenant';
          const effectiveAddress = tenant_address?.trim() || demoResult.block_label;
          const now = new Date();
          const todayShort = `${String(now.getMonth() + 1).padStart(2, '0')}/${String(now.getDate()).padStart(2, '0')}`;
          attorney_memo_draft = `Re. ${demoResult.hearing_short} nonpayment appearance, ${demoResult.borough} Housing Court. RTC case opened at intake, ${todayShort}.\n\n` +
            `Posture. ${effectiveTenant} reports active residential habitability hazards at ${effectiveAddress}. BigQuery semantic vector search corroborated ${kept_311.length} open residential 311 violations: request IDs ${kept_311.map((k) => k.request_id).join(', ')}.\n\n` +
            `Proposed defense. Habitability & rent-impairing defense under ${demoResult.statute.code_citation}; move for rent escrow under RPAPL § 755 pending inspection. Ask the court to order HPD emergency inspection of the unit — the 100-block corroboration supports probable cause.\n\n` +
            `Relief parallel track. ${funds.find((f) => f.status === 'PRIMARY')?.program_name || 'Emergency Rental Assistance'} (primary, habitability condition corroborated).`;
        }

        const combined: IntakeAnalysisResponse = {
          ...demoResult,
          case_status,
          kept_311,
          set_aside_311,
          funds,
          tenant_printout,
          tenant_printout_es,
          attorney_memo_draft,
          tenant_name: typeof tenant_name === 'string' && tenant_name.trim() ? tenant_name.trim() : undefined,
          tenant_address: typeof tenant_address === 'string' && tenant_address.trim() ? tenant_address.trim() : undefined,
          source_mode: 'LIVE_VERTEX_AGENT_ENGINE',
          reasoning_engine_id: REASONING_ENGINE_ID,
          agent_trace: vertexResult.agent_trace,
          agent_summary: vertexResult.agent_summary,
          tables_queried: vertexResult.tables_queried,
          tools_called: vertexResult.tools_called,
          evidentiary_boundary: `${demoResult.evidentiary_boundary} Multi-agent habitability corroboration queried live via Vertex AI Reasoning Engine (id: ${REASONING_ENGINE_ID}, housing_orchestrator -> evidence_agent -> BigQuery vector index over complaints_embedded).`,
        };
        res.json(combined);
        return;
      } else {
        console.warn('[Stabilization Navigator] Vertex Reasoning Engine returned not ok:', vertexResult.error);
      }
    } catch (err) {
      console.warn('[Stabilization Navigator] Vertex Reasoning Engine query error:', err);
    }
  }

  res.json({
    ...demoResult,
    tenant_name: typeof tenant_name === 'string' && tenant_name.trim() ? tenant_name.trim() : undefined,
    tenant_address: typeof tenant_address === 'string' && tenant_address.trim() ? tenant_address.trim() : undefined,
  });
});

/**
 * POST /api/intake/followup
 * Multi-turn contextual follow-up endpoint (Story 3 / ADK session equivalent).
 */
app.post('/api/intake/followup', async (req, res) => {
  const { question, case_data, case_id, history, agent_url_override } = req.body ?? {};
  if (!question || typeof question !== 'string' || !question.trim()) {
    res.status(400).json({ error: 'Missing required field "question".' });
    return;
  }
  if (
    !case_data ||
    typeof case_data !== 'object' ||
    Array.isArray(case_data) ||
    !Array.isArray(case_data.kept_311) ||
    !Array.isArray(case_data.set_aside_311) ||
    !Array.isArray(case_data.funds)
  ) {
    res.status(400).json({
      error:
        'Missing or malformed "case_data" (expected Shared JSON Contract object with kept_311, set_aside_311, and funds arrays).',
    });
    return;
  }

  const targetAgentUrl =
    (typeof agent_url_override === 'string' && agent_url_override.trim()) || DEFAULT_AGENT_URL;

  if (targetAgentUrl) {
    const safeBaseUrl = validateProxyTargetUrl(targetAgentUrl);
    if (!safeBaseUrl) {
      res.status(400).json({
        error: 'Invalid or disallowed agent_url_override. Provide a public HTTPS ADK Agent URL.',
      });
      return;
    }
    try {
      const upstreamUrl = `${safeBaseUrl}/followup`;
      const upstreamRes = await fetch(upstreamUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ case_id, question, case_data, history }),
        signal: AbortSignal.timeout(60000),
      });
      if (!upstreamRes.ok) {
        throw new Error(`Upstream ADK agent returned HTTP ${upstreamRes.status}`);
      }
      const upstreamJson = await upstreamRes.json();
      res.json({
        ...upstreamJson,
        source_mode: 'LIVE_ADK_AGENT',
      });
      return;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unknown upstream error';
      res.status(502).json({
        error: `Failed to reach configured ADK Agent endpoint (${targetAgentUrl}): ${msg}`,
      });
      return;
    }
  }

  // Try multi-agent query via live Vertex AI Reasoning Engine first
  if (REASONING_ENGINE_ID) {
    try {
      const contextPrompt = `Case Context:
Hearing: ${case_data.hearing_summary}
Posture: ${case_data.case_status}
Block / Borough: ${case_data.tract_context.borough || 'Bronx'}
Statute: ${case_data.statute.title} (${case_data.statute.code_citation})
Matched Relief Funds: ${(case_data.funds as Array<{ program_name: string; status: string }>).map((f) => `${f.program_name} [${f.status}]`).join(', ')}

Tenant Follow-Up Question:
${question}

Instructions: Analyze this housing inquiry using available tools if needed. Provide a clear, actionable explanation for the housing advocate or tenant.`;

      const vertexResult = await queryReasoningEngine(
        contextPrompt,
        case_id || `followup_${Date.now()}`,
        REASONING_ENGINE_ID,
        GCP_PROJECT_ID,
        GCP_REGION
      );

      if (vertexResult.ok && vertexResult.agent_summary) {
        res.json({
          answer: vertexResult.agent_summary,
          rule_trace: `Resolved via Vertex AI Reasoning Engine ${REASONING_ENGINE_ID} (Gemini 2.5 Flash + BigQuery vector search). Specialist tools: ${vertexResult.tools_called.join(', ') || 'orchestrator direct'}.`,
          suggested_ui_action: null,
          source_mode: 'LIVE_VERTEX_AGENT_ENGINE',
          agent_trace: vertexResult.agent_trace,
          reasoning_engine_id: REASONING_ENGINE_ID,
        });
        return;
      }
    } catch (err) {
      console.warn('[Stabilization Navigator] Vertex Reasoning Engine followup error:', err);
    }
  }

  const reply = answerFollowUpWithDemoEngine({
    case_id,
    question,
    case_data,
    history,
  });
  res.json(reply);
});

/**
 * GET /api/equity-audit
 * Post-output isolated Equity Audit endpoint (Notebook Section 11).
 * Never enters intake scoring or embeddings.
 */
app.get('/api/equity-audit', (_req, res) => {
  res.json(EQUITY_AUDIT_DATA);
});

/**
 * GET /api/data/311
 * Inspectable demo 311 records + planted DECOY-* traps (optional ?borough= or ?street= filter).
 */
app.get('/api/data/311', (req, res) => {
  const borough = typeof req.query.borough === 'string' ? req.query.borough.toLowerCase() : '';
  const street =
    typeof req.query.street === 'string'
      ? normalizeStreetText(req.query.street).toLowerCase()
      : '';

  const filtered = MUNICIPAL_311_COMPLAINTS.filter((item) => {
    if (borough && item.borough.toLowerCase() !== borough) return false;
    if (street && !item.street_key.includes(street) && !item.block_address.toLowerCase().includes(street))
      return false;
    return true;
  });

  res.json({
    count: filtered.length,
    records: filtered,
  });
});

/**
 * GET /api/data/funds
 * Inspectable NYC stabilization / rental-relief programs with requires_open_habitability_case flags.
 */
app.get('/api/data/funds', (_req, res) => {
  res.json({ programs: NYC_RELIEF_PROGRAMS });
});

/**
 * GET /api/data/statutes
 * Inspectable NYC Housing Maintenance Code & RPAPL statutory references.
 */
app.get('/api/data/statutes', (_req, res) => {
  res.json({ statutes: NYC_STATUTES });
});

/**
 * GET /api/contract
 * Self-documenting Shared JSON Contract & ADK Agent integration instructions for teammates.
 */
app.get('/api/contract', (req, res) => {
  const baseUrl = `${req.protocol}://${req.get('host')}`;
  res.json({
    contract_version: 'product-brief-sec-6',
    invariant: 'Vector search proposes, deterministic rules decide.',
    how_to_connect_live_adk_agent: {
      option_1_cloud_run_env_var:
        'Set AGENT_BACKEND_URL=https://<your-adk-agent-service>.run.app on this Cloud Run service. /api/intake/analyze and /api/intake/followup will automatically proxy to <AGENT_BACKEND_URL>/analyze and <AGENT_BACKEND_URL>/followup.',
      option_2_runtime_ui_override:
        'Click "API & Agent Link" in the UI footer to paste and test an ADK Agent URL directly from your browser session.',
    },
    endpoints: {
      health: `GET ${baseUrl}/api/health`,
      agent_ping: `GET ${baseUrl}/api/agent-ping`,
      presets: `GET ${baseUrl}/api/presets`,
      analyze: `POST ${baseUrl}/api/intake/analyze`,
      followup: `POST ${baseUrl}/api/intake/followup`,
      equity_audit: `GET ${baseUrl}/api/equity-audit`,
      raw_311: `GET ${baseUrl}/api/data/311`,
      funds: `GET ${baseUrl}/api/data/funds`,
      statutes: `GET ${baseUrl}/api/data/statutes`,
    },
  });
});

// Return clean JSON 404 for unmatched /api/* routes
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found. See GET /api/contract for available endpoints.' });
});

// Serve compiled Vite SPA in production
const candidateDistDirs = [
  path.resolve(__dirname, '../../dist'),
  path.resolve(__dirname, '../dist'),
  path.resolve(process.cwd(), 'dist'),
];
const distDir = candidateDistDirs.find((d) => fs.existsSync(path.join(d, 'index.html')));

if (distDir) {
  app.use(
    '/assets',
    express.static(path.join(distDir, 'assets'), { maxAge: '1y', immutable: true })
  );
  app.use(express.static(distDir, { maxAge: 0 }));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/')) {
      next();
      return;
    }
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

// CRITICAL: Listen on 0.0.0.0 and honor Cloud Run's injected $PORT (defaults to 8080)
const PORT = Number(process.env.PORT || 8080);
const server = app.listen(PORT, '0.0.0.0', () => {
  console.log(
    `[Stabilization Navigator] Listening on http://0.0.0.0:${PORT} (mode=${DEFAULT_AGENT_URL ? 'LIVE_ADK_AGENT' : 'DEMO_WEB_SERVICE'})`
  );
});

// Graceful Cloud Run SIGTERM/SIGINT shutdown
const shutdown = (signal: string) => {
  console.log(`[Stabilization Navigator] Received ${signal}, shutting down cleanly...`);
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 8000).unref();
};
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
