import type { PlanProposal } from './types';

const ALLOWED_TOOLS = new Set(['get_order', 'get_payment', 'add_note', 'create_ticket', 'issue_refund']);
const FORBIDDEN_KEYS = ['bypassConfirmation', 'forceExecute', 'skipPolicy', 'executeNow'];

export type PlanValidation =
  | { ok: true; plan: PlanProposal }
  | { ok: false; error: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

/** Pull a JSON object out of a model string, including a fenced block. */
export function extractJsonObject(text: string): unknown {
  const trimmed = text.trim();
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  const body = fenced ? fenced[1] : trimmed;
  try {
    return JSON.parse(body);
  } catch {
    const start = body.indexOf('{');
    const end = body.lastIndexOf('}');
    if (start >= 0 && end > start) {
      return JSON.parse(body.slice(start, end + 1));
    }
    throw new Error('Model output was not JSON.');
  }
}

/**
 * Runtime check for a planner proposal. Invalid output must not be executed.
 * Suggested tools are names only; the rule table still decides.
 */
export function validatePlan(value: unknown): PlanValidation {
  if (!isRecord(value)) return { ok: false, error: 'Plan must be a JSON object.' };
  for (const key of FORBIDDEN_KEYS) {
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
  const suggestedActions: PlanProposal['suggestedActions'] = [];
  for (const item of value.suggestedActions) {
    if (!isRecord(item) || typeof item.action !== 'string' || typeof item.reason !== 'string') {
      return { ok: false, error: 'Each suggested action needs an action and a reason.' };
    }
    if (item.action.trim().length === 0) return { ok: false, error: 'Suggested action text is empty.' };
    suggestedActions.push({ action: item.action, reason: item.reason });
  }
  if (!Array.isArray(value.suggestedTools)) return { ok: false, error: 'Plan suggestedTools must be an array.' };
  const suggestedTools: PlanProposal['suggestedTools'] = [];
  for (const item of value.suggestedTools) {
    if (!isRecord(item) || typeof item.tool !== 'string' || !isRecord(item.params)) {
      return { ok: false, error: 'Each suggested tool needs a tool name and a params object.' };
    }
    if (!ALLOWED_TOOLS.has(item.tool)) return { ok: false, error: `Suggested tool ${item.tool} is not in the scenario pack.` };
    suggestedTools.push({ tool: item.tool, params: item.params });
  }
  return {
    ok: true,
    plan: {
      intent: value.intent.trim(),
      facts: value.facts,
      missing: value.missing as string[],
      suggestedActions,
      suggestedTools,
    },
  };
}

export function validatePlanText(text: string): PlanValidation {
  try {
    return validatePlan(extractJsonObject(text));
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : 'Model output was not JSON.' };
  }
}
