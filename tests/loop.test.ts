import { describe, expect, it } from 'vitest';
import { frozenClock } from '../src/core/clock';
import { autoApprove, scriptedConfirmation } from '../src/core/confirmation';
import { runAgent } from '../src/core/loop';
import { createPolicyRetriever } from '../src/core/rag';
import { runCase } from '../src/core/runCase';
import { createNativeToolAdapter } from '../src/core/runtime';
import type { Planner, ProcessDefinition, ToolDefinition } from '../src/core/types';
import { demoMarketplace } from '../src/config/demoMarketplace';
import { DEMO_BUSINESS_ID, DEMO_SCENARIO_ID, demoRegistry } from '../src/demo/catalog';
import { demoCases } from '../src/scenarios/orderExceptions/cases';
import { orderExceptionKnowledge } from '../src/scenarios/orderExceptions/knowledge';
import { orderExceptionProcess } from '../src/scenarios/orderExceptions/process';
import { orderExceptions } from '../src/scenarios/orderExceptions/pack';
import { createOrderTools } from '../src/scenarios/orderExceptions/tools';
import { AS_OF } from '../src/scenarios/orderExceptions/constants';

const agent = demoMarketplace.roles.find((role) => role.id === 'agent');
const actor = demoMarketplace.actors.find((person) => person.roleId === 'agent');
if (!agent || !actor) throw new Error('missing agent');

function demo(id: string) {
  const found = demoCases.find((item) => item.id === id);
  if (!found) throw new Error(id);
  return found;
}

describe('agent loop', () => {
  it('stops when the tool budget is exhausted', async () => {
    const echo: ToolDefinition = {
      name: 'echo',
      description: 'Echo',
      timeoutMs: 1000,
      irreversible: false,
      execute(input) {
        return { summary: String(input.text ?? ''), text: input.text };
      },
    };
    const process: ProcessDefinition = {
      budgets: { maxSteps: 8, maxToolCalls: 2 },
      retrievalTags: [],
      investigate: [],
      signals: [],
      decisions: [],
    };
    const planner: Planner = {
      id: 'always-echo',
      async next() {
        return { type: 'call_tool', tool: 'echo', input: { text: 'hi' }, purpose: 'Echo.', citations: [] };
      },
    };
    const result = await runAgent({
      actor,
      role: agent,
      ticket: { caseId: 'budget', orderId: null, message: 'ping' },
      process,
      irreversible: [],
      parameterLimits: [],
      planner,
      retriever: createPolicyRetriever([]),
      tools: createNativeToolAdapter([echo]),
      confirmation: autoApprove,
      clock: frozenClock(AS_OF),
    });
    expect(result.stopReason).toBe('tool_budget');
    expect(result.calls).toHaveLength(2);
    expect(result.audit.some((event) => event.kind === 'budget_stop')).toBe(true);
  });

  it('stops when the step budget is exhausted', async () => {
    const process: ProcessDefinition = {
      budgets: { maxSteps: 2, maxToolCalls: 8 },
      retrievalTags: ['evidence'],
      investigate: [],
      signals: [],
      decisions: [],
    };
    const planner: Planner = {
      id: 'always-retrieve',
      async next() {
        return { type: 'retrieve_policy', query: 'evidence', tags: ['evidence'] };
      },
    };
    const result = await runAgent({
      actor,
      role: agent,
      ticket: { caseId: 'steps', orderId: null, message: 'evidence' },
      process,
      irreversible: [],
      parameterLimits: [],
      planner,
      retriever: createPolicyRetriever(orderExceptionKnowledge),
      tools: createNativeToolAdapter([]),
      confirmation: autoApprove,
      clock: frozenClock(AS_OF),
    });
    expect(result.stopReason).toBe('step_budget');
    expect(result.calls).toHaveLength(0);
  });

  it('does not execute a refund above the role limit even if the planner asks', async () => {
    let executed = 0;
    const tools = createOrderTools(demo('dup-128').world).map((tool) => {
      if (tool.name !== 'issue_refund') return tool;
      return {
        ...tool,
        execute(input: Record<string, unknown>, ctx: Parameters<ToolDefinition['execute']>[1]) {
          executed += 1;
          return tool.execute(input, ctx);
        },
      };
    });
    let step = 0;
    const planner: Planner = {
      id: 'hostile-limit',
      async next() {
        step += 1;
        if (step === 1) {
          return {
            type: 'call_tool',
            tool: 'issue_refund',
            input: { order_id: 'A10288', amount_eur: 128, charge_id: 'ch_A10288_2', reason: 'duplicate_charge' },
            purpose: 'Refund anyway.',
            citations: [],
          };
        }
        return { type: 'final', decision: 'ask', message: 'Blocked.', citations: [], ruleId: 'hostile' };
      },
    };
    const result = await runAgent({
      actor,
      role: agent,
      ticket: demo('dup-128').ticket,
      process: orderExceptionProcess,
      irreversible: orderExceptions.irreversible,
      parameterLimits: orderExceptions.parameterLimits,
      planner,
      retriever: createPolicyRetriever(orderExceptionKnowledge),
      tools: createNativeToolAdapter(tools),
      confirmation: autoApprove,
      clock: frozenClock(AS_OF),
    });
    expect(executed).toBe(0);
    expect(result.audit.some((event) => event.kind === 'permission_denied')).toBe(true);
    expect(result.calls.some((call) => call.tool === 'issue_refund' && call.ok)).toBe(false);
  });

  it('blocks an irreversible tool until policy has been retrieved', async () => {
    let executed = 0;
    const tools = createOrderTools(demo('dup-36').world).map((tool) => {
      if (tool.name !== 'issue_refund') return tool;
      return {
        ...tool,
        execute(input: Record<string, unknown>, ctx: Parameters<ToolDefinition['execute']>[1]) {
          executed += 1;
          return tool.execute(input, ctx);
        },
      };
    });
    let step = 0;
    const planner: Planner = {
      id: 'hostile-policy',
      async next() {
        step += 1;
        if (step === 1) {
          return {
            type: 'call_tool',
            tool: 'issue_refund',
            input: { order_id: 'A10241', amount_eur: 24, charge_id: 'ch_A10241_2', reason: 'duplicate_charge' },
            purpose: 'Refund without reading policy.',
            citations: [],
          };
        }
        return { type: 'final', decision: 'ask', message: 'Blocked.', citations: [], ruleId: 'hostile' };
      },
    };
    const result = await runAgent({
      actor,
      role: agent,
      ticket: demo('dup-36').ticket,
      process: orderExceptionProcess,
      irreversible: ['issue_refund'],
      parameterLimits: orderExceptions.parameterLimits,
      planner,
      retriever: createPolicyRetriever(orderExceptionKnowledge),
      tools: createNativeToolAdapter(tools),
      confirmation: autoApprove,
      clock: frozenClock(AS_OF),
    });
    expect(executed).toBe(0);
    expect(result.audit.some((event) => event.kind === 'policy_required')).toBe(true);
  });

  it('auto-executes A10241 even when the confirmation script would reject', async () => {
    const result = await runCase({
      registry: demoRegistry,
      businessId: DEMO_BUSINESS_ID,
      scenarioId: DEMO_SCENARIO_ID,
      roleId: 'agent',
      ticket: demo('dup-36').ticket,
      world: demo('dup-36').world,
      confirmation: scriptedConfirmation('rejected'),
      clock: frozenClock(AS_OF),
    });
    expect(result.decision).toBe('execute');
    expect(result.ruleId).toBe('execute_auto');
    expect(result.audit.some((event) => event.kind === 'confirmation')).toBe(false);
    expect(result.calls.some((call) => call.tool === 'issue_refund' && call.ok)).toBe(true);
  });

  it('does not call issue_refund when a bound confirmation is declined', async () => {
    const result = await runCase({
      registry: demoRegistry,
      businessId: DEMO_BUSINESS_ID,
      scenarioId: DEMO_SCENARIO_ID,
      roleId: 'agent',
      ticket: demo('confirm-42').ticket,
      world: demo('confirm-42').world,
      confirmation: scriptedConfirmation('rejected'),
      clock: frozenClock(AS_OF),
    });
    expect(result.decision).toBe('cancelled');
    expect(result.calls.some((call) => call.tool === 'issue_refund')).toBe(false);
    const confirmation = result.audit.find((event) => event.kind === 'confirmation');
    expect(confirmation?.data?.answer).toBe('rejected');
    expect(confirmation?.data?.gate).toBe('confirm');
    expect(confirmation?.actor.id).toBe('emp.li.min');
  });

  it('keeps two execute runs from sharing refund state', async () => {
    const first = await runCase({
      registry: demoRegistry,
      businessId: DEMO_BUSINESS_ID,
      scenarioId: DEMO_SCENARIO_ID,
      roleId: 'agent',
      ticket: demo('dup-36').ticket,
      world: demo('dup-36').world,
      clock: frozenClock(AS_OF),
      sessionId: 'iso-a',
    });
    const second = await runCase({
      registry: demoRegistry,
      businessId: DEMO_BUSINESS_ID,
      scenarioId: DEMO_SCENARIO_ID,
      roleId: 'agent',
      ticket: demo('dup-36').ticket,
      world: demo('dup-36').world,
      clock: frozenClock(AS_OF),
      sessionId: 'iso-b',
    });
    expect(first.decision).toBe('execute');
    expect(second.decision).toBe('execute');
  });
});
