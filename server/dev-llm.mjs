/**
 * Local planner API for `npm run dev:llm`.
 * Reads LLM_API_KEY, LLM_BASE_URL, and LLM_MODEL from the environment or .env.local.
 * The Vite app never receives the key. This process is not used by GitHub Pages.
 */
import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import http from 'node:http';

const PORT = 8787;
const ALLOWED = new Set(['get_order', 'get_payment', 'add_note', 'create_ticket', 'issue_refund']);
const FORBIDDEN = ['bypassConfirmation', 'forceExecute', 'skipPolicy', 'executeNow'];

function loadEnvFile() {
  const path = '.env.local';
  if (!existsSync(path)) return;
  for (const line of readFileSync(path, 'utf8').split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined) process.env[key] = value;
  }
}

function isRecord(value) {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function validatePlan(value) {
  if (!isRecord(value)) return { ok: false, error: 'Plan must be a JSON object.' };
  for (const key of FORBIDDEN) {
    if (key in value) return { ok: false, error: `Plan field ${key} is not allowed.` };
  }
  if (typeof value.intent !== 'string' || value.intent.trim().length === 0) {
    return { ok: false, error: 'Plan intent must be a non-empty string.' };
  }
  if (!isRecord(value.facts)) return { ok: false, error: 'Plan facts must be an object.' };
  if (!Array.isArray(value.missing) || value.missing.some((item) => typeof item !== 'string')) {
    return { ok: false, error: 'Plan missing must be an array of strings.' };
  }
  if (!Array.isArray(value.suggestedActions)) return { ok: false, error: 'Plan suggestedActions must be an array.' };
  for (const item of value.suggestedActions) {
    if (!isRecord(item) || typeof item.action !== 'string' || typeof item.reason !== 'string' || item.action.trim().length === 0) {
      return { ok: false, error: 'Each suggested action needs an action and a reason.' };
    }
  }
  if (!Array.isArray(value.suggestedTools)) return { ok: false, error: 'Plan suggestedTools must be an array.' };
  for (const item of value.suggestedTools) {
    if (!isRecord(item) || typeof item.tool !== 'string' || !isRecord(item.params)) {
      return { ok: false, error: 'Each suggested tool needs a tool name and a params object.' };
    }
    if (!ALLOWED.has(item.tool)) return { ok: false, error: `Suggested tool ${item.tool} is not in the scenario pack.` };
  }
  return { ok: true, plan: value };
}

function extractJson(text) {
  const trimmed = text.trim();
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  const body = fenced ? fenced[1] : trimmed;
  try {
    return JSON.parse(body);
  } catch {
    const start = body.indexOf('{');
    const end = body.lastIndexOf('}');
    if (start >= 0 && end > start) return JSON.parse(body.slice(start, end + 1));
    throw new Error('Model output was not JSON.');
  }
}

function send(res, status, body) {
  const payload = JSON.stringify(body);
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' });
  res.end(payload);
}

async function complete(ticket, roleId) {
  const key = process.env.LLM_API_KEY;
  const base = (process.env.LLM_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, '');
  const model = process.env.LLM_MODEL || 'gpt-4o-mini';
  if (!key || key === 'replace-me') {
    return { ok: false, error: 'LLM_API_KEY is missing. The run was not completed with the mock planner.' };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30000);
  try {
    const response = await fetch(`${base}/chat/completions`, {
      method: 'POST',
      signal: controller.signal,
      headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
      body: JSON.stringify({
        model,
        temperature: 0,
        messages: [
          {
            role: 'system',
            content:
              'Return one JSON object with intent, facts, missing, suggestedActions, and suggestedTools. Allowed tools: get_order, get_payment, add_note, create_ticket, issue_refund. Do not include bypassConfirmation, forceExecute, skipPolicy, or executeNow. You only propose a plan.',
          },
          { role: 'user', content: `Role ${roleId}. Case ${ticket.caseId}. Order ${ticket.orderId}. ${ticket.message}` },
        ],
      }),
    });
    if (!response.ok) {
      return { ok: false, error: `Model request failed (${response.status}). The run was not completed with the mock planner.` };
    }
    const payload = await response.json();
    const text = payload?.choices?.[0]?.message?.content;
    if (typeof text !== 'string') return { ok: false, error: 'Model response had no text. The run was not completed with the mock planner.' };
    const validated = validatePlan(extractJson(text));
    if (!validated.ok) return { ok: false, error: `${validated.error} The run was not completed with the mock planner.` };
    const usage = payload.usage
      ? {
          promptTokens: payload.usage.prompt_tokens,
          completionTokens: payload.usage.completion_tokens,
          totalTokens: payload.usage.total_tokens,
        }
      : undefined;
    return { ok: true, plan: validated.plan, model, usage };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Model request failed.';
    return { ok: false, error: `${message} The run was not completed with the mock planner.` };
  } finally {
    clearTimeout(timer);
  }
}

loadEnvFile();

const server = http.createServer(async (req, res) => {
  if (req.method === 'GET' && req.url === '/api/health') {
    send(res, 200, { ok: true, mode: 'llm', model: process.env.LLM_MODEL || 'gpt-4o-mini' });
    return;
  }
  if (req.method !== 'POST' || req.url !== '/api/plan') {
    send(res, 404, { ok: false, error: 'Not found.' });
    return;
  }
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  let body;
  try {
    body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    send(res, 400, { ok: false, error: 'Request body was not JSON.' });
    return;
  }
  const started = Date.now();
  const result = await complete(body.ticket ?? {}, body.roleId ?? 'agent');
  send(res, result.ok ? 200 : 422, { ...result, latencyMs: Date.now() - started });
});

server.listen(PORT, '127.0.0.1', () => {
  const vite = spawn(process.platform === 'win32' ? 'npx.cmd' : 'npx', ['vite'], {
    stdio: 'inherit',
    env: { ...process.env, VITE_PLANNER_MODE: 'llm' },
  });
  const stop = () => {
    server.close();
    vite.kill('SIGTERM');
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
  vite.on('exit', (code) => {
    server.close();
    process.exit(code ?? 0);
  });
});
