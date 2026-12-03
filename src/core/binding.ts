import type { RoleConfig } from './types';
import { stableIdempotencyKey } from './runtime';

export interface ConfirmationBinding {
  tool: string;
  token: string;
  amount: number | null;
  reason: string | null;
  orderId: string | null;
  actorId: string;
  roleId: string;
  idempotencyKey: string;
  businessVersion: string;
  scenarioVersion: string;
  clauseIds: string[];
  input: Record<string, unknown>;
}

function roleFingerprint(role: RoleConfig): string {
  return stableIdempotencyKey('role', { id: role.id, limits: role.limits, tools: role.tools });
}

/**
 * Binds a human confirmation to the amount, reason, order, actor, and the
 * idempotency key that the irreversible call will use. Role limits and the
 * config versions are part of the token so a later change fails the re-check.
 */
export function buildConfirmationBinding(args: {
  tool: string;
  input: Record<string, unknown>;
  clauseIds: string[];
  actorId: string;
  role: RoleConfig;
  businessVersion: string;
  scenarioVersion: string;
  phase?: string;
}): ConfirmationBinding {
  const amount = typeof args.input.amount_eur === 'number' ? args.input.amount_eur : null;
  const reason = typeof args.input.reason === 'string' ? args.input.reason : null;
  const orderId = typeof args.input.order_id === 'string' ? args.input.order_id : null;
  const clauseIds = [...args.clauseIds].sort();
  const idempotencyKey = `${args.phase ?? 'effect'}:${stableIdempotencyKey(args.tool, args.input)}`;
  const token = stableIdempotencyKey('approval', {
    tool: args.tool,
    amount,
    reason,
    orderId,
    actorId: args.actorId,
    roleId: args.role.id,
    role: roleFingerprint(args.role),
    idempotencyKey,
    clauses: clauseIds,
    businessVersion: args.businessVersion,
    scenarioVersion: args.scenarioVersion,
    input: args.input,
  });
  return {
    tool: args.tool,
    token,
    amount,
    reason,
    orderId,
    actorId: args.actorId,
    roleId: args.role.id,
    idempotencyKey,
    businessVersion: args.businessVersion,
    scenarioVersion: args.scenarioVersion,
    clauseIds,
    input: args.input,
  };
}
