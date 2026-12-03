import { describe, expect, it } from 'vitest';
import { frozenClock } from '../src/core/clock';
import { autoApprove } from '../src/core/confirmation';
import { PLATFORM_DEFAULTS, resolveRunConfig } from '../src/core/platform';
import { createPolicyRetriever } from '../src/core/rag';
import { runCase } from '../src/core/runCase';
import { ToolFailure, createNativeToolAdapter } from '../src/core/runtime';
import type { ProcessDefinition, ToolDefinition, WorkflowDefinition } from '../src/core/types';
import { runWorkflow } from '../src/core/workflow';
import { demoMarketplace } from '../src/config/demoMarketplace';
import { DEMO_BUSINESS_ID, DEMO_SCENARIO_ID, demoRegistry } from '../src/demo/catalog';
import { demoCases } from '../src/scenarios/orderExceptions/cases';
import { AS_OF } from '../src/scenarios/orderExceptions/constants';
import { orderExceptionWorkflow } from '../src/scenarios/orderExceptions/machine';
import { orderExceptionProcess } from '../src/scenarios/orderExceptions/process';
import { orderExceptions } from '../src/scenarios/orderExceptions/pack';
import { createOrderTools } from '../src/scenarios/orderExceptions/tools';

const role = demoMarketplace.roles.find((item) => item.id === 'agent');
const actor = demoMarketplace.actors.find((item) => item.roleId === 'agent');
if (!role || !actor) throw new Error('missing role');

function demo(id: string) {
  const found = demoCases.find((item) => item.id === id);
  if (!found) throw new Error(id);
  return found;
}

describe('layered config', () => {
  it('pins platform, business, scenario, and run versions without letting the run raise a limit', () => {
    const overlay = {
      ...orderExceptions,
      process: {
        ...orderExceptionProcess,
        budgets: { maxSteps: 3, maxToolCalls: 1 },
      },
    };
    const pinned = resolveRunConfig({
      business: demoMarketplace,
      scenario: overlay,
      role,
      actor,
      ticket: demo('dup-36').ticket,
      sessionId: 'ses_pin',
      workflow: orderExceptionWorkflow,
    });
    expect(pinned.overlay).toEqual(['platform', 'business', 'scenario', 'run']);
    expect(pinned.platform).toEqual({ id: PLATFORM_DEFAULTS.id, version: PLATFORM_DEFAULTS.version });
    expect(pinned.business).toEqual({ id: 'demo.marketplace', version: '2026.12.01' });
    expect(pinned.scenario).toEqual({ id: 'order_exceptions', version: '2026.12.01' });
    expect(pinned.workflow).toEqual({ id: 'order_exceptions.flow', version: '2026.12.01' });
    expect(pinned.budgets).toEqual({ maxSteps: 3, maxToolCalls: 1 });
    expect(PLATFORM_DEFAULTS.budgets).toEqual({ maxSteps: 12, maxToolCalls: 8 });
    expect(pinned.refundLimitEur).toBe(50);
    expect(pinned.run).toEqual({
      sessionId: 'ses_pin',
      actorId: 'emp.li.min',
      roleId: 'agent',
      caseId: 'dup-36',
      orderId: 'A10241',
      runId: 'run_ses_pin',
      plannerMode: 'mock',
      caseVersion: '2026.12.01',
    });
  });
});

describe('order-exception workflow', () => {
  it('names a branch for every authoritative rule', () => {
    const decide = orderExceptionWorkflow.nodes.find((node) => node.type === 'decide');
    if (!decide || decide.type !== 'decide') throw new Error('missing decide');
    for (const rule of orderExceptionProcess.decisions) {
      expect(decide.branches[rule.id]).toBeTruthy();
    }
    expect(decide.branches.execute_auto).toBe('auto_precheck');
    expect(decide.branches.execute_confirm).toBe('precheck_refund');
    expect(decide.branches.operate_refund).toBe('operate_precheck');
    expect(decide.branches.refuse_already_refunded).toBe('reject_once');
    expect(decide.branches.ask_insufficient_evidence).toBe('note_ask');
  });

  it('pins config, separates trace from audit, and binds approval to the refund parameters', async () => {
    const result = await runCase({
      registry: demoRegistry,
      businessId: DEMO_BUSINESS_ID,
      scenarioId: DEMO_SCENARIO_ID,
      roleId: 'agent',
      ticket: demo('dup-36').ticket,
      world: demo('dup-36').world,
      clock: frozenClock(AS_OF),
      sessionId: 'ses_safety',
    });
    expect(result.decision).toBe('execute');
    expect(result.ruleId).toBe('execute_auto');
    expect(result.pinned?.run.orderId).toBe('A10241');
    expect(result.pinned?.refundLimitEur).toBe(50);
    expect(result.workflow?.status).toBe('completed');
    expect(result.workflow?.node).toBe('final');
    expect(result.trace?.some((event) => event.step === 'decide')).toBe(true);
    expect(result.trace?.some((event) => event.node === 'auto_recheck')).toBe(true);
    expect(result.audit.some((event) => event.kind === 'config_pinned')).toBe(true);
    expect(result.audit.some((event) => event.kind === 'precheck' && event.data?.ok === true)).toBe(true);
    expect(result.audit.some((event) => event.kind === 'recheck' && event.data?.ok === true)).toBe(true);
    expect(result.audit.some((event) => event.kind === 'confirmation')).toBe(false);
    const refund = result.calls.find((call) => call.tool === 'issue_refund' && call.ok);
    expect(refund?.confirmation).toBe('not_required');
    expect(refund?.input).toMatchObject({ order_id: 'A10241', amount_eur: 24, reason: 'duplicate_charge' });
    const retrieval = result.audit.find((event) => event.kind === 'policy_retrieval');
    const decision = [...result.audit].reverse().find((event) => event.kind === 'decision');
    expect((retrieval?.citations?.length ?? 0) > (decision?.citations?.length ?? 0)).toBe(true);
    expect(decision?.citations?.map((clause) => clause.clauseId).sort()).toEqual(['DUP-1', 'WIN-1']);
    const traceIds = new Set(result.trace?.map((event) => event.id));
    expect(result.audit.every((event) => !traceIds.has(event.id))).toBe(true);
    expect(result.calls.some((call) => call.tool === 'issue_refund' && call.ok)).toBe(true);
    expect(result.calls.filter((call) => call.tool === 'get_payment')).toHaveLength(2);
  });

  it('binds a confirmation to the exact refund parameters', async () => {
    const result = await runCase({
      registry: demoRegistry,
      businessId: DEMO_BUSINESS_ID,
      scenarioId: DEMO_SCENARIO_ID,
      roleId: 'agent',
      ticket: demo('confirm-42').ticket,
      world: demo('confirm-42').world,
      clock: frozenClock(AS_OF),
      sessionId: 'ses_confirm',
    });
    expect(result.decision).toBe('execute');
    expect(result.ruleId).toBe('execute_confirm');
    const confirmation = result.audit.find((event) => event.kind === 'confirmation');
    expect(confirmation?.data?.answer).toBe('approved');
    expect(confirmation?.data?.gate).toBe('confirm');
    expect(confirmation?.data?.parameters).toMatchObject({ order_id: 'A10315', amount_eur: 42, reason: 'duplicate_charge' });
    expect(typeof confirmation?.data?.binding).toBe('string');
    const policy = confirmation?.data?.policy as Array<{ clauseId: string; docId: string; version: string }>;
    expect(policy.map((clause) => clause.clauseId).sort()).toEqual(['DUP-1', 'WIN-1']);
    expect(policy.every((clause) => clause.version === '2026.12.01' && clause.docId.length > 0)).toBe(true);
    expect(result.trace?.some((event) => event.node === 'recheck_refund')).toBe(true);
  });

  it('does not refund when a re-check sees a refund that landed after the plan was bound', async () => {
    let paymentCalls = 0;
    const tools = createOrderTools(demo('dup-36').world).map((tool) => {
      if (tool.name !== 'get_payment') return tool;
      return {
        ...tool,
        execute(input: Record<string, unknown>, ctx: Parameters<ToolDefinition['execute']>[1]) {
          paymentCalls += 1;
          if (paymentCalls >= 2) {
            return {
              found: true,
              order_id: 'A10241',
              summary: 'A refund landed while the operator was confirming.',
              consistency: 'ok',
              conflict_reason: null,
              already_refunded: true,
              refund_ids: 'rfnd_late',
              duplicate: { confirmed: false, amount_eur: null, charge_id: null, charge_ids: null },
              duplicate_amount_text: '',
              charges: [],
            };
          }
          return tool.execute(input, ctx);
        },
      };
    });
    const sessionId = 'ses_recheck';
    const pinned = resolveRunConfig({
      business: demoMarketplace,
      scenario: orderExceptions,
      role,
      actor,
      ticket: demo('dup-36').ticket,
      sessionId,
      workflow: orderExceptionWorkflow,
    });
    const result = await runWorkflow({
      workflow: orderExceptionWorkflow,
      process: orderExceptionProcess,
      scenarioVersion: orderExceptions.version,
      pinned,
      actor,
      role,
      ticket: demo('dup-36').ticket,
      irreversible: ['issue_refund'],
      parameterLimits: orderExceptions.parameterLimits,
      retriever: createPolicyRetriever(orderExceptions.knowledge),
      tools: createNativeToolAdapter(tools),
      confirmation: autoApprove,
      clock: frozenClock(AS_OF),
      sessionId,
    });
    expect(result.decision).toBe('cancelled');
    expect(result.calls.some((call) => call.tool === 'issue_refund')).toBe(false);
    expect(result.audit.some((event) => event.kind === 'recheck' && event.data?.ok === false)).toBe(true);
    expect(result.workflow?.status).toBe('cancelled');
  });
});

describe('timeout query before retry', () => {
  const process: ProcessDefinition = {
    budgets: { maxSteps: 8, maxToolCalls: 6 },
    retrievalTags: [],
    investigate: [],
    signals: [],
    decisions: [
      {
        id: 'do',
        when: { op: 'always' },
        decision: 'execute',
        citeTags: [],
        message: 'done',
        effects: [
          {
            tool: 'issue_refund',
            purpose: 'Refund.',
            input: [{ field: 'order_id', value: 'A10241' }],
          },
        ],
      },
    ],
  };
  const workflow: WorkflowDefinition = {
    id: 'timeout.flow',
    version: 'test',
    initial: 'refund',
    nodes: [
      {
        id: 'refund',
        type: 'effect',
        ruleId: 'do',
        tool: 'issue_refund',
        next: 'final',
        phase: 'effect',
        safety: 'cleared',
      },
      { id: 'final', type: 'final' },
    ],
  };

  async function runTool(execute: ToolDefinition['execute']) {
    if (!role || !actor) throw new Error('missing role');
    const pinned = resolveRunConfig({
      business: demoMarketplace,
      scenario: orderExceptions,
      role,
      actor,
      ticket: { caseId: 'timeout', orderId: 'A10241', message: 'refund' },
      sessionId: 'ses_timeout',
      workflow,
    });
    const tool: ToolDefinition = {
      name: 'issue_refund',
      description: 'Refund',
      timeoutMs: 1000,
      irreversible: true,
      execute,
    };
    return runWorkflow({
      workflow,
      process,
      scenarioVersion: 'test',
      pinned,
      actor,
      role,
      ticket: { caseId: 'timeout', orderId: 'A10241', message: 'refund' },
      irreversible: ['issue_refund'],
      parameterLimits: [],
      retriever: createPolicyRetriever([]),
      tools: createNativeToolAdapter([tool]),
      confirmation: autoApprove,
      clock: frozenClock(AS_OF),
      sessionId: 'ses_timeout',
    });
  }

  it('queries the idempotency key and retries once after a timeout', async () => {
    let attempts = 0;
    const result = await runTool(() => {
      attempts += 1;
      if (attempts === 1) throw new ToolFailure('TIMEOUT', 'timed out', true);
      return { summary: 'landed', refund_id: 'rfnd_retry', replayed: false };
    });
    expect(attempts).toBe(2);
    expect(result.calls.filter((call) => call.tool === 'issue_refund')).toHaveLength(2);
    expect(result.calls.some((call) => call.tool === 'issue_refund' && call.ok)).toBe(true);
    expect(result.audit.some((event) => event.kind === 'timeout_query')).toBe(true);
    expect(result.trace?.some((event) => event.step === 'timeout_query')).toBe(true);
  });

  it('does not apply a second refund when the timed-out call had already committed', async () => {
    let stored: string | null = null;
    let applies = 0;
    const result = await runTool((_input, ctx) => {
      if (stored === ctx.idempotencyKey) {
        return { summary: 'replay', refund_id: 'rfnd_once', replayed: true };
      }
      applies += 1;
      stored = ctx.idempotencyKey;
      throw new ToolFailure('TIMEOUT', 'client timed out after commit', true);
    });
    expect(applies).toBe(1);
    const landed = result.calls.find((call) => call.ok && call.tool === 'issue_refund');
    expect((landed?.output as { refund_id?: string })?.refund_id).toBe('rfnd_once');
    expect((landed?.output as { replayed?: boolean })?.replayed).toBe(true);
  });
});
