import type { Actor, BusinessConfig, PinnedConfig, PlannerMode, RoleConfig, ScenarioPack, Ticket } from './types';

/**
 * Platform defaults are the bottom overlay. A business profile, then a
 * scenario pack, then the run context layer on top. Later layers name what
 * the run is; they do not rewrite role limits. Business limits cannot exceed
 * the platform caps.
 */
export const PLATFORM_DEFAULTS = {
  id: 'ops-agent.platform',
  version: '2026.12.03',
  budgets: { maxSteps: 12, maxToolCalls: 8 },
  approval: 'single',
  timeoutPolicy: 'query_then_retry',
  caps: {
    refund_auto_execute_eur: 100,
    refund_confirm_eur: 200,
    refund_operate_eur: 500,
    refund_limit_eur: 500,
  },
} as const;

export type PlatformCapField = keyof typeof PLATFORM_DEFAULTS.caps;

export function enforcePlatformCaps(business: BusinessConfig): void {
  for (const role of business.roles) {
    for (const field of Object.keys(PLATFORM_DEFAULTS.caps) as PlatformCapField[]) {
      const value = role.limits[field];
      const cap = PLATFORM_DEFAULTS.caps[field];
      if (typeof value === 'number' && value > cap) {
        throw new Error(
          `Business ${business.id} role ${role.id} sets ${field} to ${value}, above the platform cap of ${cap}.`,
        );
      }
    }
  }
}

export function resolveRunConfig(args: {
  business: BusinessConfig;
  scenario: ScenarioPack;
  role: RoleConfig;
  actor: Actor;
  ticket: Ticket;
  sessionId: string;
  workflow: { id: string; version: string };
  runId?: string;
  plannerMode?: PlannerMode;
  caseVersion?: string;
}): PinnedConfig {
  enforcePlatformCaps(args.business);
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
      runId: args.runId ?? `run_${args.sessionId}`,
      plannerMode: args.plannerMode ?? 'mock',
      caseVersion: args.caseVersion ?? args.scenario.version,
    },
    budgets: {
      maxSteps: scenarioBudgets.maxSteps ?? PLATFORM_DEFAULTS.budgets.maxSteps,
      maxToolCalls: scenarioBudgets.maxToolCalls ?? PLATFORM_DEFAULTS.budgets.maxToolCalls,
    },
    refundLimitEur: typeof limit === 'number' ? limit : null,
  };
}

/**
 * A draft applies only to a later run. The caller keeps the previous pin.
 * Values above the platform cap are refused.
 */
export function previewBusinessEdit(
  business: BusinessConfig,
  agentConfirmEur: number,
  version: string,
): { ok: true; business: BusinessConfig } | { ok: false; error: string } {
  if (!Number.isFinite(agentConfirmEur) || agentConfirmEur <= 0) {
    return { ok: false, error: 'Confirmation band must be a positive number.' };
  }
  const cap = PLATFORM_DEFAULTS.caps.refund_confirm_eur;
  const limitCap = PLATFORM_DEFAULTS.caps.refund_limit_eur;
  if (agentConfirmEur > cap || agentConfirmEur > limitCap) {
    return { ok: false, error: `Confirmation band ${agentConfirmEur} exceeds the platform cap of ${Math.min(cap, limitCap)}.` };
  }
  const next: BusinessConfig = {
    ...business,
    version,
    roles: business.roles.map((role) => {
      if (role.id !== 'agent') return role;
      const limit = role.limits.refund_limit_eur ?? agentConfirmEur;
      return {
        ...role,
        limits: {
          ...role.limits,
          refund_confirm_eur: agentConfirmEur,
          refund_limit_eur: Math.max(limit, agentConfirmEur),
        },
      };
    }),
  };
  try {
    enforcePlatformCaps(next);
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : 'Draft exceeds a platform cap.' };
  }
  return { ok: true, business: next };
}
