import { execSync } from 'node:child_process';

export interface AgentTraceStep {
  step: number;
  author: string;
  type: 'transfer' | 'tool_call' | 'tool_response' | 'agent_synthesis';
  agent_name?: string;
  tool_name?: string;
  tool_args?: Record<string, any>;
  tool_response?: Record<string, any>;
  text?: string;
  model_version?: string;
  timestamp?: number;
}

export interface ReasoningEngineResult {
  ok: boolean;
  engine_id: string;
  display_name: string;
  latency_ms: number;
  agent_trace: AgentTraceStep[];
  agent_summary: string;
  tools_called: string[];
  tables_queried: string[];
  corroborated_matches: any[];
  excluded_candidates: any[];
  token_usage?: {
    prompt_tokens?: number;
    candidates_tokens?: number;
    total_tokens?: number;
  };
  error?: string;
}

export interface ReasoningEngineInfo {
  ok: boolean;
  engine_id: string;
  display_name: string;
  agent_framework: string;
  location: string;
  project_id: string;
  create_time?: string;
  update_time?: string;
  env_vars?: Record<string, string>;
  class_methods?: string[];
  error?: string;
}

const DEFAULT_PROJECT_ID = process.env.GOOGLE_CLOUD_PROJECT || 'qwiklabs-gcp-00-e1261830980a';
const DEFAULT_LOCATION = process.env.GOOGLE_CLOUD_REGION || 'us-central1';
const DEFAULT_ENGINE_ID = process.env.REASONING_ENGINE_ID || '5447456417659224064';

// In-memory token cache
let cachedToken: { token: string; expiresAt: number } | null = null;

/**
 * Retrieves a valid GCP OAuth2 access token.
 * 1. Checks memory cache.
 * 2. Checks GCP_ACCESS_TOKEN environment variable.
 * 3. Probes Google Compute / Cloud Run internal metadata server.
 * 4. Fallback to gcloud CLI in local development.
 */
export async function getGcpAccessToken(): Promise<string | null> {
  const now = Date.now();
  if (cachedToken && cachedToken.expiresAt > now + 60000) {
    return cachedToken.token;
  }

  if (process.env.GCP_ACCESS_TOKEN) {
    cachedToken = { token: process.env.GCP_ACCESS_TOKEN.trim(), expiresAt: now + 3600000 };
    return cachedToken.token;
  }

  // 1. Cloud Run / Compute Engine metadata server
  try {
    const metaRes = await fetch(
      'http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token',
      {
        headers: { 'Metadata-Flavor': 'Google' },
        signal: AbortSignal.timeout(1500),
      }
    );
    if (metaRes.ok) {
      const data = (await metaRes.json()) as { access_token?: string; expires_in?: number };
      if (data.access_token) {
        const expiresInSec = typeof data.expires_in === 'number' ? data.expires_in : 3600;
        cachedToken = {
          token: data.access_token,
          expiresAt: now + expiresInSec * 1000,
        };
        return data.access_token;
      }
    }
  } catch {
    // Ignore metadata server timeout outside GCP
  }

  // 2. Local dev fallback: gcloud auth print-access-token
  try {
    const gcloudEnv = process.env.CLOUDSDK_CONFIG ? `CLOUDSDK_CONFIG=${process.env.CLOUDSDK_CONFIG} ` : '';
    const stdout = execSync(`${gcloudEnv}gcloud auth print-access-token`, {
      encoding: 'utf-8',
      timeout: 5000,
    });
    const token = stdout.trim();
    if (token && token.startsWith('ya29.')) {
      cachedToken = { token, expiresAt: now + 3000000 }; // 50 mins
      return token;
    }
  } catch {
    // Ignore dev fallback error
  }

  return null;
}

/**
 * Fetch live Reasoning Engine metadata from Vertex AI.
 */
export async function getReasoningEngineInfo(
  engineId = DEFAULT_ENGINE_ID,
  projectId = DEFAULT_PROJECT_ID,
  location = DEFAULT_LOCATION
): Promise<ReasoningEngineInfo> {
  const token = await getGcpAccessToken();
  if (!token) {
    return {
      ok: false,
      engine_id: engineId,
      display_name: 'nyc-housing-navigator',
      agent_framework: 'google-adk',
      location,
      project_id: projectId,
      error: 'Could not obtain GCP credentials to inspect Reasoning Engine.',
    };
  }

  const url = `https://${location}-aiplatform.googleapis.com/v1beta1/projects/${projectId}/locations/${location}/reasoningEngines/${engineId}`;
  try {
    const res = await fetch(url, {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(10000),
    });

    if (!res.ok) {
      return {
        ok: false,
        engine_id: engineId,
        display_name: 'nyc-housing-navigator',
        agent_framework: 'google-adk',
        location,
        project_id: projectId,
        error: `Vertex AI API returned HTTP ${res.status}: ${res.statusText}`,
      };
    }

    const data = (await res.json()) as any;
    const envMap: Record<string, string> = {};
    for (const item of data.spec?.deploymentSpec?.env || []) {
      if (item.name) envMap[item.name] = item.value || '';
    }

    const classMethods: string[] = (data.spec?.classMethods || []).map((m: any) => m.name);

    return {
      ok: true,
      engine_id: engineId,
      display_name: data.displayName || 'nyc-housing-navigator',
      agent_framework: data.spec?.agentFramework || 'google-adk',
      location,
      project_id: projectId,
      create_time: data.createTime,
      update_time: data.updateTime,
      env_vars: envMap,
      class_methods: classMethods,
    };
  } catch (err) {
    return {
      ok: false,
      engine_id: engineId,
      display_name: 'nyc-housing-navigator',
      agent_framework: 'google-adk',
      location,
      project_id: projectId,
      error: err instanceof Error ? err.message : 'Unknown error inspecting Reasoning Engine',
    };
  }
}

/**
 * Executes a streaming multi-agent query against Vertex AI Reasoning Engine.
 */
export async function queryReasoningEngine(
  message: string,
  userId = 'rtc_navigator_user',
  engineId = DEFAULT_ENGINE_ID,
  projectId = DEFAULT_PROJECT_ID,
  location = DEFAULT_LOCATION
): Promise<ReasoningEngineResult> {
  const startMs = Date.now();
  const token = await getGcpAccessToken();
  if (!token) {
    return {
      ok: false,
      engine_id: engineId,
      display_name: 'nyc-housing-navigator',
      latency_ms: Date.now() - startMs,
      agent_trace: [],
      agent_summary: '',
      tools_called: [],
      tables_queried: [],
      corroborated_matches: [],
      excluded_candidates: [],
      error: 'GCP authentication token unavailable.',
    };
  }

  const endpointUrl = `https://${location}-aiplatform.googleapis.com/v1beta1/projects/${projectId}/locations/${location}/reasoningEngines/${engineId}:streamQuery`;

  try {
    const response = await fetch(endpointUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        class_method: 'stream_query',
        input: {
          message,
          user_id: userId,
        },
      }),
      signal: AbortSignal.timeout(35000),
    });

    if (!response.ok) {
      const errText = await response.text();
      return {
        ok: false,
        engine_id: engineId,
        display_name: 'nyc-housing-navigator',
        latency_ms: Date.now() - startMs,
        agent_trace: [],
        agent_summary: '',
        tools_called: [],
        tables_queried: [],
        corroborated_matches: [],
        excluded_candidates: [],
        error: `Vertex Reasoning Engine returned HTTP ${response.status}: ${errText.slice(0, 300)}`,
      };
    }

    const streamText = await response.text();
    const rawLines = streamText.split('\n').filter((line) => line.trim().startsWith('{'));

    const agent_trace: AgentTraceStep[] = [];
    let agent_summary = '';
    const tools_called: string[] = [];
    const tables_queried: string[] = [];
    let corroborated_matches: any[] = [];
    let excluded_candidates: any[] = [];
    let totalPromptTokens = 0;
    let totalCandidatesTokens = 0;
    let totalTokens = 0;

    let stepCounter = 1;

    for (const line of rawLines) {
      try {
        const frame = JSON.parse(line);
        const author = frame.author || 'reasoning_engine';
        const modelVersion = frame.model_version;
        const timestamp = typeof frame.timestamp === 'number' ? frame.timestamp : undefined;

        if (frame.usage_metadata) {
          totalPromptTokens = Math.max(totalPromptTokens, frame.usage_metadata.prompt_token_count || 0);
          totalCandidatesTokens = Math.max(totalCandidatesTokens, frame.usage_metadata.candidates_token_count || 0);
          totalTokens = Math.max(totalTokens, frame.usage_metadata.total_token_count || 0);
        }

        const parts: any[] = frame.content?.parts || [];

        for (const part of parts) {
          if (part.function_call) {
            const fc = part.function_call;
            const isTransfer = fc.name === 'transfer_to_agent';
            tools_called.push(fc.name);

            agent_trace.push({
              step: stepCounter++,
              author,
              type: isTransfer ? 'transfer' : 'tool_call',
              agent_name: isTransfer ? fc.args?.agent_name : undefined,
              tool_name: isTransfer ? undefined : fc.name,
              tool_args: fc.args,
              model_version: modelVersion,
              timestamp,
            });
          } else if (part.function_response) {
            const fr = part.function_response;
            const resObj = fr.response || {};
            const payload = (resObj.result && typeof resObj.result === 'object')
              ? resObj.result
              : (resObj.output && typeof resObj.output === 'object')
                ? resObj.output
                : resObj;

            const tables = payload.sources?.tables_queried || resObj.sources?.tables_queried;
            if (Array.isArray(tables)) {
              for (const tbl of tables) {
                if (!tables_queried.includes(tbl)) tables_queried.push(tbl);
              }
            }

            const rawCorroborated =
              payload.corroborated_open_residential_matches ||
              resObj.corroborated_open_residential_matches ||
              payload.corroborated_matches ||
              resObj.corroborated_matches;
            if (Array.isArray(rawCorroborated)) {
              corroborated_matches = rawCorroborated;
            }

            const rawExcluded =
              payload.excluded_near_miss_candidates ||
              resObj.excluded_near_miss_candidates ||
              payload.excluded_candidates ||
              resObj.excluded_candidates;
            if (Array.isArray(rawExcluded)) {
              excluded_candidates = rawExcluded;
            }

            agent_trace.push({
              step: stepCounter++,
              author,
              type: 'tool_response',
              tool_name: fr.name,
              tool_response: {
                matches_count:
                  payload.corroborated_count ??
                  resObj.corroborated_count ??
                  corroborated_matches.length,
                excluded_count:
                  payload.excluded_count ??
                  resObj.excluded_count ??
                  excluded_candidates.length,
                tool_used: payload.sources?.tool_used || resObj.sources?.tool_used,
                method: payload.sources?.method || resObj.sources?.method,
                tables_queried: tables || resObj.sources?.tables_queried,
              },
              model_version: modelVersion,
              timestamp,
            });
          } else if (part.text && typeof part.text === 'string' && part.text.trim()) {
            const trimmedText = part.text.trim();
            agent_summary = trimmedText;

            agent_trace.push({
              step: stepCounter++,
              author,
              type: 'agent_synthesis',
              text: trimmedText,
              model_version: modelVersion,
              timestamp,
            });
          }
        }
      } catch {
        // Skip any non-JSON or partial frame
      }
    }

    return {
      ok: true,
      engine_id: engineId,
      display_name: 'nyc-housing-navigator',
      latency_ms: Date.now() - startMs,
      agent_trace,
      agent_summary,
      tools_called: Array.from(new Set(tools_called)),
      tables_queried: Array.from(new Set(tables_queried)),
      corroborated_matches,
      excluded_candidates,
      token_usage: {
        prompt_tokens: totalPromptTokens,
        candidates_tokens: totalCandidatesTokens,
        total_tokens: totalTokens,
      },
    };
  } catch (err) {
    const latency_ms = Date.now() - startMs;
    const msg = err instanceof Error ? err.message : 'Reasoning Engine connection timeout/failure';
    return {
      ok: false,
      engine_id: engineId,
      display_name: 'nyc-housing-navigator',
      latency_ms,
      agent_trace: [],
      agent_summary: '',
      tools_called: [],
      tables_queried: [],
      corroborated_matches: [],
      excluded_candidates: [],
      error: msg,
    };
  }
}
