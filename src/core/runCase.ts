import type { Clock } from './clock';
import { autoApprove } from './confirmation';
import { runAgent } from './loop';
import { createMockPlanner } from './planner';
import { createPolicyRetriever } from './rag';
import type { Registry } from './registry';
import { createNativeToolAdapter } from './runtime';
import type { ConfirmationGate, Planner, RunEvent, RunResult, Ticket } from './types';

export async function runCase(args: {
  registry: Registry;
  businessId: string;
  scenarioId: string;
  roleId: string;
  ticket: Ticket;
  world: unknown;
  confirmation?: ConfirmationGate;
  clock?: Clock;
  sessionId?: string;
  planner?: Planner;
  onEvent?: (event: RunEvent) => void;
}): Promise<RunResult> {
  const scenario = args.registry.getScenario(args.businessId, args.scenarioId);
  const role = args.registry.role(args.businessId, args.roleId);
  const actor = args.registry.actor(args.businessId, args.roleId);
  return runAgent({
    sessionId: args.sessionId,
    actor,
    role,
    ticket: args.ticket,
    process: scenario.process,
    irreversible: scenario.irreversible,
    parameterLimits: scenario.parameterLimits,
    planner: args.planner ?? createMockPlanner(scenario.process),
    retriever: createPolicyRetriever(scenario.knowledge),
    tools: createNativeToolAdapter(scenario.createTools(args.world)),
    confirmation: args.confirmation ?? autoApprove,
    clock: args.clock,
    onEvent: args.onEvent,
  });
}
