import type { Clock } from './clock';
import { autoApprove } from './confirmation';
import { runAgent } from './loop';
import { resolveRunConfig } from './platform';
import { createPolicyRetriever } from './rag';
import type { Registry } from './registry';
import { createNativeToolAdapter } from './runtime';
import type { ConfirmationGate, PlanProposal, Planner, PlannerMode, RunEvent, RunResult, Ticket } from './types';
import { compileProcess, runWorkflow, type AfterConfirmDrift } from './workflow';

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
  plannerMode?: PlannerMode;
  plan?: PlanProposal | null;
  planError?: string | null;
  runId?: string;
  caseVersion?: string;
  afterConfirm?: () => AfterConfirmDrift | void;
}): Promise<RunResult> {
  const business = args.registry.getBusiness(args.businessId);
  const scenario = args.registry.getScenario(args.businessId, args.scenarioId);
  const role = args.registry.role(args.businessId, args.roleId);
  const actor = args.registry.actor(args.businessId, args.roleId);
  const sessionId = args.sessionId ?? `ses_${args.ticket.caseId}_${role.id}`;
  const workflow = scenario.workflow ?? compileProcess(scenario.process);
  const pinned = resolveRunConfig({
    business,
    scenario,
    role,
    actor,
    ticket: args.ticket,
    sessionId,
    workflow,
    runId: args.runId,
    plannerMode: args.plannerMode,
    caseVersion: args.caseVersion,
  });
  const tools = createNativeToolAdapter(scenario.createTools(args.world));
  const confirmation = args.confirmation ?? autoApprove;
  const retriever = createPolicyRetriever(scenario.knowledge);

  if (args.planner) {
    return runAgent({
      sessionId,
      actor,
      role,
      ticket: args.ticket,
      process: scenario.process,
      irreversible: scenario.irreversible,
      parameterLimits: scenario.parameterLimits,
      planner: args.planner,
      retriever,
      tools,
      confirmation,
      clock: args.clock,
      onEvent: args.onEvent,
    }).then((result) => ({ ...result, pinned, plan: args.plan ?? null, planError: args.planError ?? null }));
  }

  return runWorkflow({
    workflow,
    process: scenario.process,
    scenarioVersion: scenario.version,
    pinned,
    actor,
    role,
    ticket: args.ticket,
    irreversible: scenario.irreversible,
    parameterLimits: scenario.parameterLimits,
    retriever,
    tools,
    confirmation,
    clock: args.clock,
    sessionId,
    onEvent: args.onEvent,
    plannerMode: args.plannerMode,
    plan: args.plan,
    planError: args.planError,
    afterConfirm: args.afterConfirm,
  });
}
