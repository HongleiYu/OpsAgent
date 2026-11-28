import { describe, expect, it } from 'vitest';
import { evaluatePredicate } from '../src/core/predicates';
import type { RoleConfig } from '../src/core/types';
import { daysBetween, REFUND_WINDOW_DAYS } from '../src/scenarios/orderExceptions/constants';

const agent: RoleConfig = {
  id: 'agent',
  title: 'Frontline agent',
  description: '',
  limits: { refund_limit_eur: 50 },
  tools: '*',
};

describe('predicates and refund window', () => {
  it('treats an amount equal to the role limit as inside the limit', () => {
    const context = {
      ticket: {},
      role: agent,
      actor: {},
      tools: { get_payment: { ok: true, output: { duplicate: { amount_eur: 50 } } } },
      citation_ids: '',
    };
    expect(
      evaluatePredicate(
        { op: 'role_limit_exceeded', amountPath: 'tools.get_payment.output.duplicate.amount_eur', limitField: 'refund_limit_eur' },
        context,
      ),
    ).toBe(false);
  });

  it('treats one cent over the limit as over the limit', () => {
    const context = {
      ticket: {},
      role: agent,
      actor: {},
      tools: { get_payment: { ok: true, output: { duplicate: { amount_eur: 50.01 } } } },
      citation_ids: '',
    };
    expect(
      evaluatePredicate(
        { op: 'role_limit_exceeded', amountPath: 'tools.get_payment.output.duplicate.amount_eur', limitField: 'refund_limit_eur' },
        context,
      ),
    ).toBe(true);
  });

  it('does not treat a missing amount as over the limit', () => {
    const context = {
      ticket: {},
      role: agent,
      actor: {},
      tools: {},
      citation_ids: '',
    };
    expect(
      evaluatePredicate(
        { op: 'role_limit_exceeded', amountPath: 'tools.get_payment.output.duplicate.amount_eur', limitField: 'refund_limit_eur' },
        context,
      ),
    ).toBe(false);
  });

  it('counts the synthetic case clock in whole days', () => {
    expect(daysBetween('2026-11-28T12:00:00.000Z', '2026-11-20T12:00:00.000Z')).toBe(8);
    expect(daysBetween('2026-11-28T12:00:00.000Z', '2026-08-01T12:00:00.000Z')).toBeGreaterThan(REFUND_WINDOW_DAYS);
  });
});
