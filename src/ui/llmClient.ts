import { validatePlan } from '../core/planSchema';
import type { PlanProposal, Ticket } from '../core/types';

export type PlanRequest =
  | { ok: true; plan: PlanProposal; latencyMs?: number; model?: string }
  | { ok: false; error: string };

/**
 * Asks the local dev server for a plan. The browser does not see a model credential.
 * A network or schema failure is returned as an error. Callers must not continue as a mock success.
 */
export async function requestPlan(ticket: Ticket, roleId: string): Promise<PlanRequest> {
  try {
    const response = await fetch('/api/plan', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ticket, roleId }),
    });
    const body = (await response.json()) as { ok?: boolean; plan?: unknown; error?: string; latencyMs?: number; model?: string };
    if (!response.ok || body.ok !== true) {
      return { ok: false, error: body.error || `Planner request failed (${response.status}).` };
    }
    const validated = validatePlan(body.plan);
    if (!validated.ok) return { ok: false, error: validated.error };
    return { ok: true, plan: validated.plan, latencyMs: body.latencyMs, model: body.model };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Planner request failed.';
    return { ok: false, error: message };
  }
}
