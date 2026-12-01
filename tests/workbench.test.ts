import { describe, expect, it } from 'vitest';
import { frozenClock } from '../src/core/clock';
import { runCase } from '../src/core/runCase';
import { DEMO_BUSINESS_ID, DEMO_SCENARIO_ID, demoRegistry } from '../src/demo/catalog';
import { demoCases } from '../src/scenarios/orderExceptions/cases';
import { AS_OF } from '../src/scenarios/orderExceptions/constants';
import { withConfirmedDuplicate, type CaseWorld } from '../src/scenarios/orderExceptions/world';
import { projectStatus, reduceWorkbench, initialWorkbench } from '../src/ui/workbench';

function demo(id: string) {
  const found = demoCases.find((item) => item.id === id);
  if (!found) throw new Error(id);
  return found;
}

describe('five workbench scenes', () => {
  it('auto-completes A10241 with no human confirmation', async () => {
    const source = demo('dup-36');
    const result = await runCase({
      registry: demoRegistry,
      businessId: DEMO_BUSINESS_ID,
      scenarioId: DEMO_SCENARIO_ID,
      roleId: 'agent',
      ticket: source.ticket,
      world: source.world,
      clock: frozenClock(AS_OF),
      sessionId: 'wb_auto',
    });
    expect(projectStatus(result)).toEqual({ status: 'completed', outcome: 'auto' });
    expect(result.audit.some((event) => event.kind === 'confirmation')).toBe(false);
    const state = reduceWorkbench(initialWorkbench(), { type: 'finish', orderId: 'A10241', result, bumpTime: false });
    expect(state.tasks.A10241.status).toBe('completed');
    expect(state.tasks.A10241.outcome).toBe('auto');
  });

  it('waits for a bound confirmation on A10315 and then completes', async () => {
    const source = demo('confirm-42');
    const resolvers: Array<(value: 'approved' | 'rejected') => void> = [];
    const pending = runCase({
      registry: demoRegistry,
      businessId: DEMO_BUSINESS_ID,
      scenarioId: DEMO_SCENARIO_ID,
      roleId: 'agent',
      ticket: source.ticket,
      world: source.world,
      clock: frozenClock(AS_OF),
      sessionId: 'wb_confirm',
      confirmation: {
        request(proposal) {
          expect(proposal.gate).toBe('confirm');
          expect(proposal.input).toMatchObject({ order_id: 'A10315', amount_eur: 42, reason: 'duplicate_charge' });
          expect(proposal.binding).toEqual(expect.any(String));
          return new Promise((resolve) => {
            resolvers.push(resolve);
          });
        },
      },
    });
    await viWaitFor(() => resolvers[0]);
    resolvers[0]?.('approved');
    const result = await pending;
    expect(projectStatus(result)).toEqual({ status: 'completed', outcome: 'confirmed' });
    expect(result.calls.some((call) => call.tool === 'issue_refund' && call.ok)).toBe(true);
  });

  it('escalates A10288 and lets the lead execute, not confirm', async () => {
    const source = demo('dup-128');
    const front = await runCase({
      registry: demoRegistry,
      businessId: DEMO_BUSINESS_ID,
      scenarioId: DEMO_SCENARIO_ID,
      roleId: 'agent',
      ticket: source.ticket,
      world: source.world,
      clock: frozenClock(AS_OF),
      sessionId: 'wb_esc',
    });
    expect(front.decision).toBe('escalate');
    expect(front.calls.some((call) => call.tool === 'issue_refund')).toBe(false);
    let gate: string | undefined;
    const lead = await runCase({
      registry: demoRegistry,
      businessId: DEMO_BUSINESS_ID,
      scenarioId: DEMO_SCENARIO_ID,
      roleId: 'lead',
      ticket: source.ticket,
      world: source.world,
      clock: frozenClock(AS_OF),
      sessionId: 'wb_operate',
      confirmation: {
        request(proposal) {
          gate = proposal.gate;
          return Promise.resolve('approved');
        },
      },
    });
    expect(gate).toBe('operate');
    expect(projectStatus(lead)).toEqual({ status: 'completed', outcome: 'operated' });
  });

  it('does not let the bot close A10402 before the operator rejects it', async () => {
    const source = demo('already-refunded');
    const resolvers: Array<(value: 'approved' | 'rejected') => void> = [];
    const pending = runCase({
      registry: demoRegistry,
      businessId: DEMO_BUSINESS_ID,
      scenarioId: DEMO_SCENARIO_ID,
      roleId: 'agent',
      ticket: source.ticket,
      world: source.world,
      clock: frozenClock(AS_OF),
      sessionId: 'wb_reject',
      confirmation: {
        request(proposal) {
          expect(proposal.gate).toBe('reject');
          return new Promise((resolve) => {
            resolvers.push(resolve);
          });
        },
      },
    });
    await viWaitFor(() => resolvers[0]);
    expect(resolvers[0]).toBeTypeOf('function');
    resolvers[0]?.('approved');
    const result = await pending;
    expect(projectStatus(result)).toEqual({ status: 'completed', outcome: 'rejected' });
    expect(result.calls.some((call) => call.tool === 'issue_refund')).toBe(false);
  });

  it('auto-completes A10770 after the customer supplement', async () => {
    const source = demo('insufficient');
    const asked = await runCase({
      registry: demoRegistry,
      businessId: DEMO_BUSINESS_ID,
      scenarioId: DEMO_SCENARIO_ID,
      roleId: 'agent',
      ticket: source.ticket,
      world: source.world,
      clock: frozenClock(AS_OF),
      sessionId: 'wb_ask',
    });
    expect(projectStatus(asked)).toEqual({ status: 'waiting_customer', outcome: null });
    const supplemented = await runCase({
      registry: demoRegistry,
      businessId: DEMO_BUSINESS_ID,
      scenarioId: DEMO_SCENARIO_ID,
      roleId: 'agent',
      ticket: source.ticket,
      world: withConfirmedDuplicate(source.world as CaseWorld),
      clock: frozenClock(AS_OF),
      sessionId: 'wb_sup',
    });
    expect(projectStatus(supplemented)).toEqual({ status: 'completed', outcome: 'auto' });
    expect(supplemented.audit.some((event) => event.kind === 'confirmation')).toBe(false);
  });
});

async function viWaitFor(read: () => unknown): Promise<void> {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    if (read()) return;
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  throw new Error('timed out waiting for the gate');
}
