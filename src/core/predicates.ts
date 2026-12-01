import { getPath } from './path';
import type { Predicate, RoleConfig, When } from './types';

export interface EvalContext {
  ticket: unknown;
  role: RoleConfig;
  actor: unknown;
  tools: Record<string, { output?: unknown; ok: boolean }>;
  citation_ids: string;
  decision?: string;
}

export function evaluatePredicate(predicate: Predicate, context: EvalContext): boolean {
  switch (predicate.op) {
    case 'eq':
      return getPath(context, predicate.path) === predicate.value;
    case 'neq':
      return getPath(context, predicate.path) !== predicate.value;
    case 'gt':
    case 'gte':
    case 'lt':
    case 'lte': {
      const value = getPath(context, predicate.path);
      if (typeof value !== 'number') return false;
      if (predicate.op === 'gt') return value > predicate.value;
      if (predicate.op === 'gte') return value >= predicate.value;
      if (predicate.op === 'lt') return value < predicate.value;
      return value <= predicate.value;
    }
    case 'and':
      return predicate.of.every((item) => evaluatePredicate(item, context));
    case 'or':
      return predicate.of.some((item) => evaluatePredicate(item, context));
    case 'not':
      return !evaluatePredicate(predicate.of, context);
    case 'role_limit_exceeded': {
      const amount = getPath(context, predicate.amountPath);
      const cap = context.role.limits[predicate.limitField];
      if (typeof amount !== 'number' || typeof cap !== 'number') return false;
      return amount > cap;
    }
    case 'within_role_limit': {
      const amount = getPath(context, predicate.amountPath);
      const cap = context.role.limits[predicate.limitField];
      if (typeof amount !== 'number' || typeof cap !== 'number') return false;
      return cap > 0 && amount <= cap;
    }
    default: {
      const _never: never = predicate;
      return _never;
    }
  }
}

export function evaluateWhen(when: When, signals: Record<string, boolean>): boolean {
  switch (when.op) {
    case 'always':
      return true;
    case 'signal':
      return signals[when.id] === true;
    case 'all':
      return when.of.every((item) => evaluateWhen(item, signals));
    case 'any':
      return when.of.some((item) => evaluateWhen(item, signals));
    case 'not':
      return !evaluateWhen(when.of, signals);
    default: {
      const _never: never = when;
      return _never;
    }
  }
}
