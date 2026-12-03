import { frozenClock } from '../core/clock';
import { runCase } from '../core/runCase';
import type { PlanProposal } from '../core/types';
import { DEMO_BUSINESS_ID, DEMO_SCENARIO_ID, demoRegistry } from '../demo/catalog';
import { requestPlan } from './llmClient';
import { readPlannerMode } from './plannerMode';
import { demoCases } from '../scenarios/orderExceptions/cases';
import { AS_OF } from '../scenarios/orderExceptions/constants';
import { withConfirmedDuplicate } from '../scenarios/orderExceptions/world';
import type { CaseWorld } from '../scenarios/orderExceptions/world';
import { TASK_SPECS, type OrderId, type WorkbenchAction } from './workbench';

export async function startTaskRun(args: {
  orderId: OrderId;
  kind: 'hydrate' | 'replay' | 'supplement';
  generation: number;
  isCurrent: () => boolean;
  dispatch: (action: WorkbenchAction) => void;
  onGate: (resolve: (value: 'approved' | 'rejected') => void) => void;
}): Promise<void> {
  const spec = TASK_SPECS[args.orderId];
  const source = demoCases.find((item) => item.id === spec.caseId);
  if (!source) return;
  const baseWorld = source.world as CaseWorld;
  const world = args.kind === 'supplement' ? withConfirmedDuplicate(baseWorld) : baseWorld;

  if (args.kind === 'replay') args.dispatch({ type: 'replay', orderId: args.orderId });
  else if (args.kind === 'supplement') args.dispatch({ type: 'beginSupplement', orderId: args.orderId });
  else args.dispatch({ type: 'runStart', orderId: args.orderId, preserveStatus: true });

  const mode = readPlannerMode();
  let accepted: PlanProposal | null = null;
  if (mode === 'llm') {
    const proposed = await requestPlan(source.ticket, spec.actor);
    if (!args.isCurrent()) return;
    if (!proposed.ok) {
      args.dispatch({ type: 'planError', orderId: args.orderId, message: proposed.error });
      return;
    }
    accepted = proposed.plan;
  }

  const run = (roleId: 'agent' | 'lead', sessionWorld: CaseWorld, sessionId: string) =>
    runCase({
      registry: demoRegistry,
      businessId: DEMO_BUSINESS_ID,
      scenarioId: DEMO_SCENARIO_ID,
      roleId,
      ticket: { ...source.ticket, caseId: `${spec.caseId}-${roleId}-${args.generation}` },
      world: sessionWorld,
      clock: frozenClock(AS_OF),
      sessionId,
      plannerMode: mode,
      plan: accepted,
      confirmation: {
        request(proposal) {
          return new Promise((resolve) => {
            if (!args.isCurrent()) {
              resolve('rejected');
              return;
            }
            args.onGate(resolve);
            args.dispatch({ type: 'proposal', orderId: args.orderId, proposal });
          });
        },
      },
      onEvent(event) {
        if (!args.isCurrent()) return;
        if (event.type === 'tool' && event.record) args.dispatch({ type: 'tool', orderId: args.orderId, record: event.record });
        if (event.type === 'audit' && event.event) args.dispatch({ type: 'audit', orderId: args.orderId, event: event.event });
        if (event.type === 'trace' && event.trace) args.dispatch({ type: 'trace', orderId: args.orderId, trace: event.trace });
        if (event.type === 'workflow' && event.workflow) args.dispatch({ type: 'workflow', orderId: args.orderId, workflow: event.workflow });
      },
    });

  if (args.orderId === 'A10288') {
    const prior = await run('agent', world, `wb_${args.orderId}_agent_${args.generation}`);
    if (!args.isCurrent()) return;
    args.dispatch({ type: 'hydratePrior', orderId: args.orderId, result: prior });
    args.dispatch({ type: 'runStart', orderId: args.orderId, preserveStatus: args.kind === 'hydrate' });
    const lead = await run('lead', world, `wb_${args.orderId}_lead_${args.generation}`);
    if (!args.isCurrent()) return;
    args.dispatch({ type: 'finish', orderId: args.orderId, result: lead, bumpTime: args.kind !== 'hydrate' });
    return;
  }

  const result = await run('agent', world, `wb_${args.orderId}_agent_${args.generation}`);
  if (!args.isCurrent()) return;
  args.dispatch({ type: 'finish', orderId: args.orderId, result, bumpTime: args.kind !== 'hydrate' });
}
