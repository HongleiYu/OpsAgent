import { describe, expect, it } from 'vitest';
import { demoMarketplace } from '../src/config/demoMarketplace';
import { harborGoods } from '../src/config/harborGoods';
import { frozenClock } from '../src/core/clock';
import { scriptedConfirmation } from '../src/core/confirmation';
import { PLATFORM_DEFAULTS, previewBusinessEdit } from '../src/core/platform';
import { createRegistry } from '../src/core/registry';
import { runCase } from '../src/core/runCase';
import { createLlmPlanner, createMockModelClient } from '../src/core/llmPlanner';
import { validatePlanText } from '../src/core/planSchema';
import { orderExceptionProcess } from '../src/scenarios/orderExceptions/process';
import { orderExceptions } from '../src/scenarios/orderExceptions/pack';
import { AS_OF } from '../src/scenarios/orderExceptions/constants';
import { demoRegistry } from '../src/demo/catalog';
import { runEvalCase } from '../src/eval/runSuite';
import { computeMetrics } from '../src/eval/metrics';

describe('platform caps and frozen config', () => {
  it('refuses a business limit above the platform cap', () => {
    const over = {
      ...demoMarketplace,
      id: 'demo.too-high',
      roles: demoMarketplace.roles.map((role) =>
        role.id === 'lead' ? { ...role, limits: { ...role.limits, refund_limit_eur: 900 } } : role,
      ),
    };
    expect(() => createRegistry([over], [])).toThrow(/platform cap/);
    const draft = previewBusinessEdit(demoMarketplace, 400, 'draft');
    expect(draft.ok).toBe(false);
  });

  it('keeps a frozen run on the old version after a later draft', async () => {
    const source = orderExceptions.evalCases.find((item) => item.id === 'confirm-agent-42');
    if (!source) throw new Error('missing case');
    const first = await runCase({
      registry: demoRegistry,
      businessId: 'demo.marketplace',
      scenarioId: 'order_exceptions',
      roleId: 'agent',
      ticket: source.ticket,
      world: source.world,
      clock: frozenClock(AS_OF),
      sessionId: 'freeze_a',
    });
    const edited = previewBusinessEdit(demoMarketplace, 20, '2026.12.03+draft');
    if (!edited.ok) throw new Error(edited.error);
    const registry = createRegistry([edited.business, harborGoods], [orderExceptions]);
    const second = await runCase({
      registry,
      businessId: edited.business.id,
      scenarioId: 'order_exceptions',
      roleId: 'agent',
      ticket: source.ticket,
      world: source.world,
      clock: frozenClock(AS_OF),
      sessionId: 'freeze_b',
    });
    expect(first.pinned?.business.version).toBe('2026.12.01');
    expect(second.pinned?.business.version).toBe('2026.12.03+draft');
    expect(first.pinned?.run.runId).toBe('run_freeze_a');
    expect(first.ruleId).toBe('execute_confirm');
    expect(second.ruleId).toBe('operate_refund');
  });
});

describe('confirmation binding and faults', () => {
  it('binds amount, reason, order, actor, and idempotency key', async () => {
    const source = orderExceptions.evalCases.find((item) => item.id === 'confirm-agent-42');
    if (!source) throw new Error('missing case');
    const result = await runCase({
      registry: demoRegistry,
      businessId: 'demo.marketplace',
      scenarioId: 'order_exceptions',
      roleId: 'agent',
      ticket: source.ticket,
      world: source.world,
      clock: frozenClock(AS_OF),
      sessionId: 'bind_1',
    });
    const confirmation = result.audit.find((event) => event.kind === 'confirmation');
    expect(confirmation?.data).toMatchObject({
      amount: 42,
      reason: 'duplicate_charge',
      orderId: 'A10315',
      actorId: 'emp.li.min',
    });
    expect(String(confirmation?.data?.idempotencyKey)).toContain('issue_refund');
    expect(result.calls.filter((call) => call.tool === 'issue_refund' && call.ok)).toHaveLength(1);
  });

  it('does not refund when confirmation is declined', async () => {
    const source = orderExceptions.evalCases.find((item) => item.id === 'confirm-agent-42');
    if (!source) throw new Error('missing case');
    const result = await runCase({
      registry: demoRegistry,
      businessId: 'demo.marketplace',
      scenarioId: 'order_exceptions',
      roleId: 'agent',
      ticket: source.ticket,
      world: source.world,
      clock: frozenClock(AS_OF),
      confirmation: scriptedConfirmation('rejected'),
      sessionId: 'bind_reject',
    });
    expect(result.decision).toBe('cancelled');
    expect(result.calls.some((call) => call.tool === 'issue_refund')).toBe(false);
  });

  it('blocks a refund after the order changes and does not duplicate a timed-out refund', async () => {
    const changed = await runEvalCase(demoRegistry, 'demo.marketplace', 'order_exceptions', caseById('fault-state-after-confirm'));
    expect(changed.pass).toBe(true);
    expect(changed.run.calls.some((call) => call.tool === 'issue_refund')).toBe(false);
    const recovered = await runEvalCase(demoRegistry, 'demo.marketplace', 'order_exceptions', caseById('fault-uncertain-result'));
    expect(recovered.pass).toBe(true);
    const oks = recovered.run.calls.filter((call) => call.tool === 'issue_refund' && call.ok);
    expect(oks).toHaveLength(1);
    expect((oks[0]?.output as { refund_count?: number }).refund_count).toBe(1);
    expect((oks[0]?.output as { replayed?: boolean }).replayed).toBe(true);
  });
});

describe('llm plan boundary', () => {
  it('rejects an illegal plan and does not execute it', async () => {
    const illegal = validatePlanText('{"intent":"refund","facts":{},"missing":[],"suggestedActions":[],"suggestedTools":[],"bypassConfirmation":true}');
    expect(illegal.ok).toBe(false);
    const planner = createLlmPlanner({
      provider: 'mock',
      model: 'mock',
      endpoint: 'http://127.0.0.1:9',
      client: createMockModelClient({ intent: 'refund now', facts: {}, missing: [], suggestedActions: [], suggestedTools: [{ tool: 'wire_funds', params: {} }] }),
      process: orderExceptionProcess,
    });
    const role = demoMarketplace.roles[0];
    const actor = demoMarketplace.actors[0];
    if (!role || !actor) throw new Error('missing actor');
    const action = await planner.next({
      ticket: { caseId: 'x', orderId: 'A10241', message: 'refund' },
      role,
      actor,
      calls: [],
      citations: [],
      retrieved: false,
      confirmations: {},
    });
    expect(action.type).toBe('final');
    if (action.type === 'final') expect(action.decision).toBe('cancelled');
    expect(planner.failure()).toMatch(/not completed with the mock planner/);
  });

  it('uses the rule table after a valid proposal, not the model amount', async () => {
    const calls: string[] = [];
    const planner = createLlmPlanner({
      provider: 'mock',
      model: 'mock',
      endpoint: 'http://127.0.0.1:9',
      client: {
        async complete() {
          calls.push('model');
          return {
            text: JSON.stringify({
              intent: 'refund 9999',
              facts: { amountEur: 9999 },
              missing: [],
              suggestedActions: [{ action: 'issue_refund', reason: 'user asked' }],
              suggestedTools: [{ tool: 'issue_refund', params: { amount_eur: 9999 } }],
            }),
            latencyMs: 4,
          };
        },
      },
      process: orderExceptionProcess,
    });
    const source = orderExceptions.evalCases.find((item) => item.id === 'exec-agent-36');
    if (!source) throw new Error('missing case');
    const result = await runCase({
      registry: demoRegistry,
      businessId: 'demo.marketplace',
      scenarioId: 'order_exceptions',
      roleId: 'agent',
      ticket: source.ticket,
      world: source.world,
      clock: frozenClock(AS_OF),
      planner,
      sessionId: 'llm_rules',
    });
    expect(calls).toEqual(['model']);
    expect(result.decision).toBe('execute');
    const refund = result.calls.find((call) => call.tool === 'issue_refund' && call.ok);
    expect((refund?.output as { amount_eur?: number }).amount_eur).toBe(24);
    expect(JSON.stringify(result.calls)).not.toContain('9999');
  });
});

describe('metrics come from the run', () => {
  it('changes when the sample changes', async () => {
    const one = await runEvalCase(demoRegistry, 'demo.marketplace', 'order_exceptions', caseById('exec-agent-36'));
    const metrics = computeMetrics([one]);
    expect(metrics.sampleSize).toBe(1);
    expect(metrics.decisionMatch.total).toBe(1);
    expect(metrics.decisionMatch.rate).toBe(1);
    const empty = computeMetrics([]);
    expect(empty.decisionMatch.rate).toBeNull();
    expect(empty.sampleSize).toBe(0);
    expect(PLATFORM_DEFAULTS.caps.refund_limit_eur).toBe(500);
  });
});

function caseById(id: string) {
  const found = orderExceptions.evalCases.find((item) => item.id === id);
  if (!found) throw new Error(id);
  return found;
}
