import { validatePlanText } from './planSchema';
import { createMockPlanner } from './planner';
import type { PlanProposal, Planner, PlannerView, ProcessDefinition, SessionDecision } from './types';

export interface ModelUsage {
  promptTokens?: number;
  completionTokens?: number;
  totalTokens?: number;
}

export interface ModelCompletion {
  text: string;
  latencyMs: number;
  usage?: ModelUsage;
}

/** Injected by tests or by the local Node process. The browser never constructs one. */
export interface ModelClient {
  complete(prompt: string): Promise<ModelCompletion>;
}

export interface LlmPlannerConfig {
  provider: string;
  model: string;
  endpoint: string;
  /**
   * Held only by the host that constructs a ModelClient. This module does not
   * read the value and does not put it on the wire.
   */
  apiKey?: string;
  client?: ModelClient;
  /** When set, a valid plan is followed by the deterministic rule table. */
  process?: ProcessDefinition;
}

const FAILURE = 'LLM planner failed';

function cancelled(message: string): {
  type: 'final';
  decision: SessionDecision;
  message: string;
  citations: [];
  ruleId: string;
} {
  return {
    type: 'final',
    decision: 'cancelled',
    message,
    citations: [],
    ruleId: 'llm_plan_rejected',
  };
}

/**
 * The model may only propose a plan. A missing client, a transport error, or
 * an invalid payload becomes an explicit failure. It is never replaced with
 * the mock planner.
 */
export function createLlmPlanner(config: LlmPlannerConfig): Planner & {
  proposal(): PlanProposal | null;
  failure(): string | null;
} {
  let proposal: PlanProposal | null = null;
  let failure: string | null = null;
  let loaded = false;
  const rules = config.process ? createMockPlanner(config.process) : null;

  return {
    id: `llm.${config.model}`,
    proposal() {
      return proposal;
    },
    failure() {
      return failure;
    },
    async next(view: PlannerView) {
      if (!loaded) {
        loaded = true;
        if (!config.client) {
          failure = `${FAILURE}: no model client is connected. This run was not completed with the mock planner.`;
          throw new Error(failure);
        }
        let completion: ModelCompletion;
        try {
          completion = await config.client.complete(planPrompt(view));
        } catch (error) {
          const detail = error instanceof Error ? error.message : 'Model request failed.';
          failure = `${FAILURE}: ${detail} This run was not completed with the mock planner.`;
          return cancelled(failure);
        }
        const validated = validatePlanText(completion.text);
        if (!validated.ok) {
          failure = `${FAILURE}: ${validated.error} This run was not completed with the mock planner.`;
          return cancelled(failure);
        }
        proposal = validated.plan;
      }
      if (failure) return cancelled(failure);
      if (!rules) {
        return cancelled(
          `${FAILURE}: a plan was validated but no rule table was attached, so nothing was executed.`,
        );
      }
      return rules.next(view);
    },
  };
}

export function planPrompt(view: Pick<PlannerView, 'ticket' | 'role' | 'actor'>): string {
  return [
    'Return one JSON object and nothing else.',
    'Fields: intent (string), facts (object), missing (string[]), suggestedActions ({action, reason}[]), suggestedTools ({tool, params}[]).',
    'Allowed tools: get_order, get_payment, add_note, create_ticket, issue_refund.',
    'Do not include bypassConfirmation, forceExecute, skipPolicy, or executeNow.',
    'You are proposing a plan. You cannot approve a refund.',
    `Role: ${view.role.id}. Actor: ${view.actor.displayName}.`,
    `Case: ${view.ticket.caseId}. Order: ${view.ticket.orderId ?? 'none'}.`,
    `Message: ${view.ticket.message}`,
  ].join('\n');
}

/** Test double. It never calls the network. */
export function createMockModelClient(payload: unknown, latencyMs = 1): ModelClient {
  return {
    async complete() {
      return { text: typeof payload === 'string' ? payload : JSON.stringify(payload), latencyMs };
    },
  };
}
