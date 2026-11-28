import { createSessionAudit } from './audit';
import type { Clock } from './clock';
import { systemClock } from './clock';
import { authorize } from './permissions';
import type {
  Actor,
  ConfirmationGate,
  ParameterLimit,
  Planner,
  PolicyRetriever,
  ProposedAction,
  RoleConfig,
  RunEvent,
  RunResult,
  ScenarioPack,
  Ticket,
  ToolAdapter,
  ToolCallRecord,
} from './types';
import { stableIdempotencyKey } from './runtime';

export interface RunAgentOptions {
  sessionId?: string;
  actor: Actor;
  role: RoleConfig;
  ticket: Ticket;
  process: ScenarioPack['process'];
  irreversible: string[];
  parameterLimits: ParameterLimit[];
  planner: Planner;
  retriever: PolicyRetriever;
  tools: ToolAdapter;
  confirmation: ConfirmationGate;
  clock?: Clock;
  onEvent?: (event: RunEvent) => void;
}

const V1_APPROVAL_CHAIN = [{ stepId: 'employee_confirm', requiredRole: 'current' }] as const;

/**
 * Plan → tool call → observe.
 *
 * Stop conditions: the planner returns a final decision, the step budget is
 * exhausted, or the tool-call budget is exhausted.
 *
 * Irreversible tools wait on the confirmation gate. The gate's approval chain
 * is a single employee confirm in V1; V2 can add steps without a new gate.
 * Policy must be retrieved before an irreversible tool is allowed to run.
 * Parameter limits are enforced here, before the adapter is called.
 */
export async function runAgent(options: RunAgentOptions): Promise<RunResult> {
  const clock = options.clock ?? systemClock();
  const sessionId = options.sessionId ?? `ses_${options.ticket.caseId}_${options.role.id}`;
  const audit = createSessionAudit({ clock, sessionId, actor: options.actor });
  const knownTools = options.tools.listTools().map((tool) => tool.name);
  const irreversible = new Set([
    ...options.irreversible,
    ...options.tools.listTools().filter((tool) => tool.irreversible).map((tool) => tool.name),
  ]);

  const calls: ToolCallRecord[] = [];
  let citations = [] as RunResult['citations'];
  let retrieved = false;
  const confirmations: Record<string, 'approved' | 'rejected'> = {};
  let toolCalls = 0;
  let steps = 0;

  const emit = options.onEvent ?? (() => {});

  const publish = (event: Parameters<typeof audit.event>[0]) => {
    const written = audit.event(event);
    emit({ type: 'audit', event: written });
    return written;
  };

  publish({
    kind: 'session_start',
    summary: `${options.actor.displayName} (${options.role.title}) opened case ${options.ticket.caseId}.`,
    data: {
      roleId: options.role.id,
      limits: options.role.limits,
      caseId: options.ticket.caseId,
      orderId: options.ticket.orderId,
      message: options.ticket.message,
    },
  });

  const view = () => ({
    ticket: options.ticket,
    role: options.role,
    actor: options.actor,
    calls,
    citations,
    retrieved,
    confirmations,
  });

  const finish = (
    partial: Pick<RunResult, 'decision' | 'stopReason' | 'message' | 'citations' | 'ruleId'>,
  ): RunResult => ({
    sessionId,
    actor: options.actor,
    roleId: options.role.id,
    calls: [...calls],
    audit: audit.snapshot(),
    ...partial,
  });

  while (steps < options.process.budgets.maxSteps) {
    steps += 1;
    const action = await options.planner.next(view());

    if (action.type === 'retrieve_policy') {
      citations = await options.retriever.retrieve({ text: action.query, tags: action.tags });
      retrieved = true;
      publish({
        kind: 'policy_retrieval',
        summary:
          citations.length > 0
            ? `Retrieved ${citations.map((clause) => clause.clauseId).join(', ')}.`
            : 'Policy retrieval returned no clauses.',
        citations,
        data: { query: action.query, tags: action.tags },
      });
      const line =
        citations.length > 0
          ? `Retrieved policy: ${citations.map((clause) => `${clause.clauseId} ${clause.title}`).join('; ')}.`
          : 'No policy clauses matched.';
      emit({ type: 'agent_message', text: line });
      continue;
    }

    if (action.type === 'final') {
      publish({
        kind: 'decision',
        summary: action.message,
        decision: action.decision,
        ruleId: action.ruleId,
        citations: action.citations,
        data: { stopReason: 'decision' },
      });
      emit({ type: 'agent_message', text: action.message });
      return finish({
        decision: action.decision,
        stopReason: 'decision',
        message: action.message,
        citations: action.citations,
        ruleId: action.ruleId,
      });
    }

    if (toolCalls >= options.process.budgets.maxToolCalls) {
      const message = `Stopped: tool budget of ${options.process.budgets.maxToolCalls} calls was reached before a decision.`;
      publish({
        kind: 'budget_stop',
        summary: message,
        decision: 'cancelled',
        data: { stopReason: 'tool_budget' },
      });
      emit({ type: 'agent_message', text: message });
      return finish({
        decision: 'cancelled',
        stopReason: 'tool_budget',
        message,
        citations,
      });
    }

    const auth = authorize({
      role: options.role,
      toolName: action.tool,
      input: action.input,
      knownTools,
      limits: options.parameterLimits,
    });
    if (!auth.allowed) {
      const record: ToolCallRecord = {
        tool: action.tool,
        input: action.input,
        idempotencyKey: stableIdempotencyKey(action.tool, action.input),
        ok: false,
        elapsedMs: 0,
        confirmation: 'not_required',
        error: { code: 'PERMISSION_DENIED', message: auth.message, retryable: false },
      };
      calls.push(record);
      publish({
        kind: 'permission_denied',
        summary: auth.message,
        tool: action.tool,
        input: action.input,
        error: record.error,
      });
      emit({ type: 'tool', record });
      emit({ type: 'agent_message', text: auth.message });
      continue;
    }

    let confirmation: ToolCallRecord['confirmation'] = 'not_required';
    if (irreversible.has(action.tool)) {
      if (citations.length === 0) {
        const record: ToolCallRecord = {
          tool: action.tool,
          input: action.input,
          idempotencyKey: stableIdempotencyKey(action.tool, action.input),
          ok: false,
          elapsedMs: 0,
          confirmation: 'not_required',
          error: {
            code: 'POLICY_REQUIRED',
            message: `${action.tool} was blocked because no policy clause has been retrieved yet.`,
            retryable: false,
          },
        };
        calls.push(record);
        publish({
          kind: 'policy_required',
          summary: record.error?.message ?? 'Policy required.',
          tool: action.tool,
          input: action.input,
          error: record.error,
        });
        emit({ type: 'tool', record });
        emit({
          type: 'agent_message',
          text: record.error?.message ?? 'Policy must be retrieved before this action.',
        });
        continue;
      }
      const proposal: ProposedAction = {
        tool: action.tool,
        input: action.input,
        message: action.proposalMessage ?? action.purpose,
        citations: action.citations.length > 0 ? action.citations : citations,
        approval: { mode: 'single', chain: [...V1_APPROVAL_CHAIN] },
      };
      emit({ type: 'agent_message', text: proposal.message });
      const answer = await options.confirmation.request(proposal);
      confirmation = answer;
      confirmations[action.tool] = answer;
      publish({
        kind: 'confirmation',
        summary:
          answer === 'approved'
            ? `${options.actor.displayName} approved ${action.tool}.`
            : `${options.actor.displayName} declined ${action.tool}.`,
        tool: action.tool,
        input: action.input,
        citations: proposal.citations,
        data: { answer, approval: proposal.approval },
      });
      if (answer !== 'approved') {
        continue;
      }
    } else if (action.purpose) {
      emit({ type: 'agent_message', text: action.purpose });
    }

    const idempotencyKey = stableIdempotencyKey(action.tool, action.input);
    const record = await options.tools.call({
      tool: action.tool,
      input: action.input,
      idempotencyKey,
      timeoutMs: options.tools.listTools().find((tool) => tool.name === action.tool)?.timeoutMs ?? 1000,
      actor: options.actor,
      now: clock.now(),
    });
    record.confirmation = confirmation;
    calls.push(record);
    toolCalls += 1;
    publish({
      kind: 'tool_call',
      summary: record.ok
        ? `${action.tool} completed.`
        : `${action.tool} failed: ${record.error?.message ?? 'error'}`,
      tool: action.tool,
      input: action.input,
      output: record.output,
      error: record.error,
      idempotencyKey,
    });
    emit({ type: 'tool', record });
    if (record.ok && record.output && typeof record.output === 'object' && 'summary' in record.output) {
      const summary = (record.output as { summary?: unknown }).summary;
      if (typeof summary === 'string' && summary.length > 0) {
        emit({ type: 'agent_message', text: summary });
      }
    }
  }

  const message = `Stopped: step budget of ${options.process.budgets.maxSteps} was reached before a decision.`;
  publish({
    kind: 'budget_stop',
    summary: message,
    decision: 'cancelled',
    data: { stopReason: 'step_budget' },
  });
  emit({ type: 'agent_message', text: message });
  return finish({
    decision: 'cancelled',
    stopReason: 'step_budget',
    message,
    citations,
  });
}
