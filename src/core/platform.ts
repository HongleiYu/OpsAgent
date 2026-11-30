import type { Actor, BusinessConfig, PinnedConfig, RoleConfig, ScenarioPack, Ticket } from './types';

/**
 * Platform defaults are the bottom overlay. A business profile, then a
 * scenario pack, then the run context layer on top. Later layers name what
 * the run is; they do not rewrite role limits.
 */
export const PLATFORM_DEFAULTS = {
  id: 'ops-agent.platform',
  version: '2026.11.30',
  budgets: { maxSteps: 12, maxToolCalls: 8 },
  approval: 'single',
  timeoutPolicy: 'query_then_retry',
} as const;

export function resolveRunConfig(args: {
  business: BusinessConfig;
  scenario: ScenarioPack;
  role: RoleConfig;
  actor: Actor;
  ticket: Ticket;
  sessionId: string;
  workflow: { id: string; version: string };
}): PinnedConfig {
  const scenarioBudgets = args.scenario.process.budgets;
  const limit = args.role.limits.refund_limit_eur;
  return {
    overlay: ['platform', 'business', 'scenario', 'run'],
    platform: { id: PLATFORM_DEFAULTS.id, version: PLATFORM_DEFAULTS.version },
    business: { id: args.business.id, version: args.business.version },
    scenario: { id: args.scenario.id, version: args.scenario.version },
    workflow: { id: args.workflow.id, version: args.workflow.version },
    run: {
      sessionId: args.sessionId,
      actorId: args.actor.id,
      roleId: args.role.id,
      caseId: args.ticket.caseId,
      orderId: args.ticket.orderId,
    },
    budgets: {
      maxSteps: scenarioBudgets.maxSteps ?? PLATFORM_DEFAULTS.budgets.maxSteps,
      maxToolCalls: scenarioBudgets.maxToolCalls ?? PLATFORM_DEFAULTS.budgets.maxToolCalls,
    },
    refundLimitEur: typeof limit === 'number' ? limit : null,
  };
}
