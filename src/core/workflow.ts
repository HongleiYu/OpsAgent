import { createSessionAudit } from './audit';
import { buildConfirmationBinding, type ConfirmationBinding } from './binding';
import type { Clock } from './clock';
import { systemClock } from './clock';
import { authorize } from './permissions';
import { resolveInput } from './path';
import { buildEffect, renderDecision, selectRule, templateContext } from './rules';
import { stableIdempotencyKey } from './runtime';
import type {
  Actor,
  ConfirmationGate,
  DecisionRule,
  EffectSpec,
  ParameterLimit,
  PinnedConfig,
  PlannerView,
  PolicyClause,
  PlanProposal,
  PlannerMode,
  PolicyRetriever,
  ProcessDefinition,
  ProposedAction,
  RoleConfig,
  RunEvent,
  RunResult,
  SessionDecision,
  Ticket,
  ToolAdapter,
  ToolCallRecord,
  TraceEvent,
  WorkflowDefinition,
  WorkflowNode,
  WorkflowSnapshot,
} from './types';

const APPROVAL_CHAIN = [{ stepId: 'employee_confirm', requiredRole: 'current' }] as const;

interface Terminal {
  decision: SessionDecision;
  message: string;
  ruleId?: string;
  citations: PolicyClause[];
  stopReason: RunResult['stopReason'];
}

interface Memory {
  calls: ToolCallRecord[];
  citations: PolicyClause[];
  retrieved: boolean;
  confirmations: Record<string, 'approved' | 'rejected'>;
  ruleId?: string;
  cited: PolicyClause[];
  approved?: ConfirmationBinding;
  terminal?: Terminal;
}

export function compileProcess(process: ProcessDefinition): WorkflowDefinition {
  const nodes: WorkflowNode[] = [];
  process.investigate.forEach((step, index) => {
    const id = `investigate_${index}_${step.tool}`;
    const next =
      index + 1 < process.investigate.length ? `investigate_${index + 1}_${process.investigate[index + 1].tool}` : 'retrieve_policy';
    nodes.push({
      id,
      type: 'tool',
      tool: step.tool,
      purpose: step.purpose,
      input: step.input,
      next,
      phase: 'investigate',
    });
  });
  nodes.push({ id: 'retrieve_policy', type: 'retrieve', tags: process.retrievalTags, next: 'decide' });
  nodes.push({ id: 'decide', type: 'decide', branches: {}, fallback: 'effects' });
  nodes.push({ id: 'effects', type: 'effects', next: 'final' });
  nodes.push({ id: 'final', type: 'final' });
  return {
    id: 'compiled.process',
    version: 'compiled',
    initial: nodes[0]?.id ?? 'final',
    nodes,
  };
}

function policyRefs(clauses: PolicyClause[], version: string) {
  return clauses.map((clause) => ({
    clauseId: clause.clauseId,
    docId: clause.docId,
    version,
  }));
}

/**
 * Runs a declared workflow. Tool safety (pre-check, bound approval, re-check,
 * idempotent timeout query) lives here. The graph decides the order; the rule
 * table decides eligibility.
 */
export interface AfterConfirmDrift {
  role?: RoleConfig;
  businessVersion?: string;
  scenarioVersion?: string;
}

export async function runWorkflow(options: {
  workflow: WorkflowDefinition;
  process: ProcessDefinition;
  scenarioVersion: string;
  pinned: PinnedConfig;
  actor: Actor;
  role: RoleConfig;
  ticket: Ticket;
  irreversible: string[];
  parameterLimits: ParameterLimit[];
  retriever: PolicyRetriever;
  tools: ToolAdapter;
  confirmation: ConfirmationGate;
  clock?: Clock;
  sessionId?: string;
  onEvent?: (event: RunEvent) => void;
  plannerMode?: PlannerMode;
  plan?: PlanProposal | null;
  planError?: string | null;
  afterConfirm?: () => AfterConfirmDrift | void;
}): Promise<RunResult> {
  const clock = options.clock ?? systemClock();
  const sessionId = options.sessionId ?? `ses_${options.ticket.caseId}_${options.role.id}`;
  const audit = createSessionAudit({ clock, sessionId, actor: options.actor });
  const emit = options.onEvent ?? (() => {});
  const nodes = new Map(options.workflow.nodes.map((node) => [node.id, node]));
  const irreversible = new Set([
    ...options.irreversible,
    ...options.tools.listTools().filter((tool) => tool.irreversible).map((tool) => tool.name),
  ]);
  const knownTools = options.tools.listTools().map((tool) => tool.name);
  const trace: TraceEvent[] = [];
  let traceSeq = 0;
  let toolCalls = 0;
  let steps = 0;

  const memory: Memory = {
    calls: [],
    citations: [],
    retrieved: false,
    confirmations: {},
    cited: [],
  };
  let liveRole = options.role;
  let liveBusinessVersion = options.pinned.business.version;
  let liveScenarioVersion = options.scenarioVersion;

  let snapshot: WorkflowSnapshot = {
    workflowId: options.workflow.id,
    workflowVersion: options.workflow.version,
    node: options.workflow.initial,
    status: 'running',
  };

  const view = (): PlannerView => ({
    ticket: options.ticket,
    role: liveRole,
    actor: options.actor,
    calls: memory.calls,
    citations: memory.citations,
    retrieved: memory.retrieved,
    confirmations: memory.confirmations,
  });

  const publish = (event: Parameters<typeof audit.event>[0]) => {
    const written = audit.event(event);
    emit({ type: 'audit', event: written });
    return written;
  };

  const setSnapshot = (patch: Partial<WorkflowSnapshot>) => {
    snapshot = { ...snapshot, ...patch };
    emit({ type: 'workflow', workflow: snapshot });
  };

  const pushTrace = (partial: Omit<TraceEvent, 'id' | 'at'>) => {
    traceSeq += 1;
    const event: TraceEvent = {
      ...partial,
      id: `${sessionId}_tr_${traceSeq}`,
      at: clock.now(),
    };
    trace.push(event);
    emit({ type: 'trace', trace: event, workflow: snapshot });
  };

  publish({
    kind: 'config_pinned',
    summary: `Pinned platform ${options.pinned.platform.version}, business ${options.pinned.business.id}@${options.pinned.business.version}, scenario ${options.pinned.scenario.id}@${options.pinned.scenario.version}, workflow ${options.pinned.workflow.id}@${options.pinned.workflow.version}.`,
    data: { pinned: options.pinned },
  });
  const plannerMode = options.plannerMode ?? options.pinned.run.plannerMode;
  publish({
    kind: 'plan',
    summary: options.planError
      ? `Planner failed: ${options.planError}`
      : options.plan
        ? `Planner proposed: ${options.plan.intent}`
        : plannerMode === 'llm'
          ? 'LLM planner returned no plan.'
          : 'Mock planner. No model request was made.',
    data: {
      plannerMode,
      plan: options.plan ?? null,
      planError: options.planError ?? null,
      runId: options.pinned.run.runId,
      caseVersion: options.pinned.run.caseVersion,
    },
    error: options.planError
      ? { code: 'VALIDATION', message: options.planError, retryable: false }
      : undefined,
  });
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

  const finish = (): RunResult => {
    if (!memory.terminal && memory.ruleId) {
      const rule = ruleById(memory.ruleId);
      if (rule) {
        memory.terminal = {
          decision: rule.decision,
          message: renderDecision(rule, view(), memory.cited),
          ruleId: rule.id,
          citations: memory.cited,
          stopReason: 'decision',
        };
      }
    }
    const terminal = memory.terminal ?? {
      decision: 'ask' as const,
      message: 'No process rule matched this case. I will not execute an action.',
      ruleId: 'no_rule',
      citations: memory.citations,
      stopReason: 'decision' as const,
    };
    if (terminal.stopReason === 'decision') {
      publish({
        kind: 'decision',
        summary: terminal.message,
        decision: terminal.decision,
        ruleId: terminal.ruleId,
        citations: terminal.citations,
        data: { stopReason: terminal.stopReason },
      });
      emit({ type: 'agent_message', text: terminal.message });
    } else {
      emit({ type: 'agent_message', text: terminal.message });
    }
    setSnapshot({
      node: 'final',
      status: terminal.decision === 'cancelled' || terminal.stopReason !== 'decision' ? 'cancelled' : 'completed',
      decision: terminal.decision,
      ruleId: terminal.ruleId,
      pendingApproval: undefined,
    });
    return {
      sessionId,
      actor: options.actor,
      roleId: options.role.id,
      decision: terminal.decision,
      stopReason: terminal.stopReason,
      message: terminal.message,
      citations: terminal.citations,
      calls: [...memory.calls],
      audit: audit.snapshot(),
      ruleId: terminal.ruleId,
      pinned: options.pinned,
      trace: [...trace],
      workflow: snapshot,
      plan: options.plan ?? null,
      planError: options.planError ?? null,
    };
  };

  const stopForBudget = (reason: 'step_budget' | 'tool_budget', message: string) => {
    memory.terminal = {
      decision: 'cancelled',
      message,
      citations: memory.cited.length > 0 ? memory.cited : memory.citations,
      stopReason: reason,
    };
    publish({
      kind: 'budget_stop',
      summary: message,
      decision: 'cancelled',
      data: { stopReason: reason },
    });
  };

  const remember = (record: ToolCallRecord, node: string) => {
    memory.calls.push(record);
    toolCalls += 1;
    publish({
      kind: 'tool_call',
      summary: record.ok ? `${record.tool} completed.` : `${record.tool} failed: ${record.error?.message ?? 'error'}`,
      tool: record.tool,
      input: record.input,
      output: record.output,
      error: record.error,
      idempotencyKey: record.idempotencyKey,
    });
    emit({ type: 'tool', record });
    pushTrace({
      node,
      step: 'tool',
      summary: record.ok ? `${record.tool} completed.` : `${record.tool} failed.`,
      tool: record.tool,
      ok: record.ok,
      data: {
        phase: record.idempotencyKey.split(':')[0],
        idempotencyKey: record.idempotencyKey,
        replayed: Boolean(record.output && typeof record.output === 'object' && (record.output as { replayed?: unknown }).replayed === true),
      },
    });
    if (record.ok && record.output && typeof record.output === 'object' && 'summary' in record.output) {
      const summary = (record.output as { summary?: unknown }).summary;
      if (typeof summary === 'string' && summary.length > 0) emit({ type: 'agent_message', text: summary });
    }
  };

  const invoke = async (
    tool: string,
    input: Record<string, unknown>,
    phase: string,
    node: string,
    confirmation: ToolCallRecord['confirmation'],
  ): Promise<ToolCallRecord | null> => {
    if (toolCalls >= options.pinned.budgets.maxToolCalls) {
      stopForBudget(
        'tool_budget',
        `Stopped: tool budget of ${options.pinned.budgets.maxToolCalls} calls was reached before a decision.`,
      );
      return null;
    }
    const idempotencyKey = `${phase}:${stableIdempotencyKey(tool, input)}`;
    pushTrace({
      node,
      step: 'tool',
      summary: `Request ${tool}.`,
      tool,
      data: { phase: 'request', idempotencyKey, input },
    });
    const record = await options.tools.call({
      tool,
      input,
      idempotencyKey,
      timeoutMs: options.tools.listTools().find((item) => item.name === tool)?.timeoutMs ?? 1000,
      actor: options.actor,
      now: clock.now(),
    });
    record.confirmation = confirmation;
    remember(record, node);
    return record;
  };

  const invokeIrreversible = async (
    tool: string,
    input: Record<string, unknown>,
    phase: string,
    node: string,
    confirmation: ToolCallRecord['confirmation'],
  ): Promise<ToolCallRecord | null> => {
    const first = await invoke(tool, input, phase, node, confirmation);
    if (!first) return null;
    if (first.ok || first.error?.code !== 'TIMEOUT') return first;
    const idempotencyKey = first.idempotencyKey;
    pushTrace({
      node,
      step: 'timeout_query',
      summary: `Query ${idempotencyKey} before retrying ${tool}.`,
      tool,
      ok: false,
      data: { idempotencyKey },
    });
    publish({
      kind: 'timeout_query',
      summary: `Timed out on ${tool}. Queried idempotency key before a single retry.`,
      tool,
      idempotencyKey,
      data: { idempotencyKey, policy: 'query_then_retry' },
    });
    const cached = options.tools.query?.(idempotencyKey) ?? null;
    if (cached?.ok) {
      cached.confirmation = confirmation;
      remember(cached, node);
      return cached;
    }
    if (toolCalls >= options.pinned.budgets.maxToolCalls) {
      stopForBudget(
        'tool_budget',
        `Stopped: tool budget of ${options.pinned.budgets.maxToolCalls} calls was reached before a decision.`,
      );
      return null;
    }
    const retry = await options.tools.call({
      tool,
      input,
      idempotencyKey,
      timeoutMs: options.tools.listTools().find((item) => item.name === tool)?.timeoutMs ?? 1000,
      actor: options.actor,
      now: clock.now(),
    });
    retry.confirmation = confirmation;
    remember(retry, node);
    return retry;
  };

  const ruleById = (ruleId: string): DecisionRule | undefined => options.process.decisions.find((rule) => rule.id === ruleId);

  const effectFor = (ruleId: string, tool: string): EffectSpec | undefined =>
    ruleById(ruleId)?.effects.find((effect) => effect.tool === tool);

  const fail = (message: string, ruleId: string | undefined, decision: SessionDecision = 'cancelled') => {
    memory.terminal = {
      decision,
      message,
      ruleId,
      citations: memory.cited,
      stopReason: 'decision',
    };
  };

  let nodeId = options.workflow.initial;
  let guard = 0;
  while (guard < 40) {
    guard += 1;
    if (memory.terminal?.stopReason === 'tool_budget' || memory.terminal?.stopReason === 'step_budget') {
      return finish();
    }
    const node = nodes.get(nodeId);
    if (!node) throw new Error(`Unknown workflow node ${nodeId}.`);
    if (node.type === 'final') return finish();
    if (steps >= options.pinned.budgets.maxSteps) {
      stopForBudget(
        'step_budget',
        `Stopped: step budget of ${options.pinned.budgets.maxSteps} was reached before a decision.`,
      );
      return finish();
    }
    steps += 1;
    setSnapshot({ node: node.id, status: 'running' });
    pushTrace({ node: node.id, step: 'transition', summary: `Enter ${node.id}.` });

    if (node.type === 'tool') {
      const resolved = resolveInput(node.input, templateContext(view(), memory.citations));
      if (!resolved.ok) {
        fail(`I could not look up records because ${resolved.missing} is missing.`, 'missing_input', 'ask');
        nodeId = 'final';
        continue;
      }
      emit({ type: 'agent_message', text: node.purpose });
      const record = await invoke(node.tool, resolved.input, node.phase, node.id, 'not_required');
      if (!record) {
        nodeId = 'final';
        continue;
      }
      if (!record.ok) {
        fail(
          `${node.tool} failed: ${record.error?.message ?? 'error'}. The run stopped before a refund.`,
          record.error?.code === 'TIMEOUT' ? 'tool_timeout' : 'tool_error',
          'cancelled',
        );
        nodeId = 'final';
        continue;
      }
      nodeId = node.next;
      continue;
    }

    if (node.type === 'retrieve') {
      const clauses = await options.retriever.retrieve({ text: options.ticket.message, tags: node.tags });
      memory.citations = clauses;
      memory.retrieved = true;
      publish({
        kind: 'policy_retrieval',
        summary:
          clauses.length > 0
            ? `Retrieved ${clauses.map((clause) => clause.clauseId).join(', ')}.`
            : 'Policy retrieval returned no clauses.',
        citations: clauses,
        data: {
          query: options.ticket.message,
          tags: node.tags,
          policyVersion: options.scenarioVersion,
          clauses: policyRefs(clauses, options.scenarioVersion),
        },
      });
      const line =
        clauses.length > 0
          ? `Retrieved policy: ${clauses.map((clause) => `${clause.clauseId} ${clause.title}`).join('; ')}.`
          : 'No policy clauses matched.';
      emit({ type: 'agent_message', text: line });
      pushTrace({
        node: node.id,
        step: 'retrieve',
        summary: line,
        data: { clauseIds: clauses.map((clause) => clause.clauseId), policyVersion: options.scenarioVersion },
      });
      nodeId = node.next;
      continue;
    }

    if (node.type === 'decide') {
      const selection = selectRule(options.process, view());
      memory.ruleId = selection.rule?.id;
      memory.cited = selection.cited;
      pushTrace({
        node: node.id,
        step: 'decide',
        summary: selection.rule ? `Rule ${selection.rule.id}.` : 'No rule matched.',
        data: { ruleId: selection.rule?.id ?? null, signals: selection.signals },
      });
      if (!selection.rule) {
        fail('No process rule matched this case. I will not execute an action.', 'no_rule', 'ask');
        nodeId = 'final';
        continue;
      }
      setSnapshot({ ruleId: selection.rule.id });
      nodeId = node.branches[selection.rule.id] ?? node.fallback;
      continue;
    }

    if (node.type === 'precheck') {
      const passed = await precheck(node.id, node.ruleId, node.tool);
      nodeId = passed ? node.next : node.onFail;
      continue;
    }

    if (node.type === 'confirm') {
      const approved = await confirm(node.id, node.ruleId, node.tool, node.mode ?? 'confirm');
      nodeId = approved ? node.next : node.onReject;
      continue;
    }

    if (node.type === 'recheck') {
      const passed = await recheck(node);
      nodeId = passed ? node.next : node.onFail;
      continue;
    }

    if (node.type === 'effect') {
      const ok = await applyEffect(node.id, node.ruleId, node.tool, node.phase, node.safety === 'cleared');
      nodeId = ok ? node.next : 'final';
      continue;
    }

    if (node.type === 'effects') {
      const ok = await applyAllEffects();
      nodeId = ok ? node.next : 'final';
      continue;
    }
  }

  stopForBudget('step_budget', `Stopped: step budget of ${options.pinned.budgets.maxSteps} was reached before a decision.`);
  return finish();

  async function precheck(node: string, ruleId: string, tool: string): Promise<boolean> {
    const effect = effectFor(ruleId, tool);
    const built = effect ? buildEffect(effect, view(), memory.cited, ruleById(ruleId)?.decision ?? '') : { skipped: false as const, missing: 'effect' };
    const input = 'input' in built ? built.input : {};
    const selection = selectRule(options.process, view());
    const auth = authorize({ role: liveRole, toolName: tool, input, knownTools, limits: options.parameterLimits });
    const policyOk = memory.cited.length > 0;
    const ruleOk = selection.rule?.id === ruleId;
    const checks = {
      role: auth.allowed,
      permission: auth.allowed,
      limit: auth.allowed,
      refundStatus: ruleOk,
      evidence: ruleOk && policyOk,
      policy: policyOk,
    };
    const ok = auth.allowed && policyOk && ruleOk && 'input' in built;
    publish({
      kind: 'precheck',
      summary: ok ? `Pre-check passed for ${tool}.` : `Pre-check blocked ${tool}.`,
      tool,
      input,
      citations: memory.cited,
      data: {
        ok,
        checks,
        parameters: input,
        binding: buildConfirmationBinding({
          tool,
          input,
          clauseIds: memory.cited.map((clause) => clause.clauseId),
          actorId: options.actor.id,
          role: liveRole,
          businessVersion: liveBusinessVersion,
          scenarioVersion: liveScenarioVersion,
        }).token,
      },
    });
    pushTrace({ node, step: 'precheck', summary: ok ? `Pre-check passed for ${tool}.` : `Pre-check blocked ${tool}.`, tool, ok, data: checks });
    if (!auth.allowed) {
      publish({
        kind: 'permission_denied',
        summary: auth.message,
        tool,
        input,
        error: { code: 'PERMISSION_DENIED', message: auth.message, retryable: false },
      });
      fail(auth.message, ruleId);
      return false;
    }
    if (!policyOk) {
      const message = `${tool} was blocked because no policy clause has been retrieved yet.`;
      publish({
        kind: 'policy_required',
        summary: message,
        tool,
        input,
        error: { code: 'POLICY_REQUIRED', message, retryable: false },
      });
      fail(message, ruleId);
      return false;
    }
    if (!ruleOk || !('input' in built)) {
      fail(`Pre-check blocked ${tool}. The records no longer support this action.`, ruleId);
      return false;
    }
    return true;
  }

  async function confirm(node: string, ruleId: string, tool: string, mode: 'confirm' | 'auto' | 'operate' | 'reject' = 'confirm'): Promise<boolean> {
    const effect = effectFor(ruleId, tool);
    if (!effect) {
      fail(`I will not call ${tool} because the effect is missing.`, ruleId, 'ask');
      return false;
    }
    const built = buildEffect(effect, view(), memory.cited, ruleById(ruleId)?.decision ?? '');
    if (built.skipped || !('input' in built)) {
      fail(`I will not call ${tool} because ${'missing' in built ? built.missing : 'the effect was skipped'} is missing. The evidence is incomplete.`, ruleId, 'ask');
      return false;
    }
    const clauseIds = memory.cited.map((clause) => clause.clauseId);
    const bound = buildConfirmationBinding({
      tool,
      input: built.input,
      clauseIds,
      actorId: options.actor.id,
      role: liveRole,
      businessVersion: liveBusinessVersion,
      scenarioVersion: liveScenarioVersion,
    });
    memory.approved = bound;
    if (mode === 'auto') {
      pushTrace({
        node,
        step: 'confirm',
        summary: `Auto-bound ${tool}. No human confirmation.`,
        tool,
        data: {
          binding: bound.token,
          parameters: built.input,
          clauseIds,
          gate: 'auto',
          amount: bound.amount,
          reason: bound.reason,
          orderId: bound.orderId,
          actorId: bound.actorId,
          idempotencyKey: bound.idempotencyKey,
        },
      });
      return true;
    }
    const proposal: ProposedAction = {
      tool,
      input: built.input,
      message: built.proposal ?? built.purpose,
      citations: memory.cited,
      approval: { mode: 'single', chain: [...APPROVAL_CHAIN] },
      gate: mode,
      binding: bound.token,
      bound: {
        amount: bound.amount,
        reason: bound.reason,
        orderId: bound.orderId,
        actorId: bound.actorId,
        roleId: bound.roleId,
        idempotencyKey: bound.idempotencyKey,
        businessVersion: bound.businessVersion,
        scenarioVersion: bound.scenarioVersion,
        clauseIds: bound.clauseIds,
      },
    };
    setSnapshot({
      node,
      status: 'awaiting_confirmation',
      pendingApproval: {
        tool: bound.tool,
        input: bound.input,
        binding: bound.token,
        clauseIds: bound.clauseIds,
      },
    });
    emit({ type: 'agent_message', text: proposal.message });
    pushTrace({
      node,
      step: 'confirm',
      summary: `Waiting for approval of ${tool}.`,
      tool,
      data: {
        binding: bound.token,
        parameters: built.input,
        clauseIds,
        amount: bound.amount,
        reason: bound.reason,
        orderId: bound.orderId,
        actorId: bound.actorId,
        idempotencyKey: bound.idempotencyKey,
      },
    });
    const answer = await options.confirmation.request(proposal);
    memory.confirmations[tool] = answer;
    setSnapshot({ status: 'running', pendingApproval: undefined });
    const actorName = options.actor.displayName;
    const summary =
      answer !== 'approved'
        ? `${actorName} declined ${tool}.`
        : mode === 'operate'
          ? `${actorName} executed ${tool}.`
          : mode === 'reject'
            ? `${actorName} rejected the case. The assistant did not close it alone.`
            : `${actorName} approved ${tool}.`;
    publish({
      kind: 'confirmation',
      summary,
      tool,
      input: built.input,
      citations: memory.cited,
      data: {
        answer,
        gate: mode,
        approval: proposal.approval,
        binding: bound.token,
        parameters: built.input,
        amount: bound.amount,
        reason: bound.reason,
        orderId: bound.orderId,
        actorId: bound.actorId,
        idempotencyKey: bound.idempotencyKey,
        roleId: bound.roleId,
        businessVersion: bound.businessVersion,
        scenarioVersion: bound.scenarioVersion,
        policy: policyRefs(memory.cited, options.scenarioVersion),
      },
    });
    if (answer !== 'approved') {
      fail(`Confirmation was declined for ${tool}. The action was not executed.`, ruleId);
      return false;
    }
    const drift = options.afterConfirm?.();
    if (drift?.role) liveRole = drift.role;
    if (drift?.businessVersion) liveBusinessVersion = drift.businessVersion;
    if (drift?.scenarioVersion) liveScenarioVersion = drift.scenarioVersion;
    return true;
  }

  async function recheck(node: Extract<WorkflowNode, { type: 'recheck' }>): Promise<boolean> {
    for (const read of node.reads) {
      const resolved = resolveInput(read.input, templateContext(view(), memory.cited));
      if (!resolved.ok) {
        fail(`I could not re-check records because ${resolved.missing} is missing.`, node.ruleId, 'ask');
        return false;
      }
      const record = await invoke(read.tool, resolved.input, 'recheck', node.id, 'not_required');
      if (!record) return false;
    }
    const selection = selectRule(options.process, view());
    const effect = effectFor(node.ruleId, node.tool);
    const built = effect ? buildEffect(effect, view(), selection.cited, selection.rule?.decision ?? '') : { skipped: false as const, missing: 'effect' };
    const input = 'input' in built ? built.input : {};
    const clauseIds = selection.cited.map((clause) => clause.clauseId);
    const current = buildConfirmationBinding({
      tool: node.tool,
      input,
      clauseIds,
      actorId: options.actor.id,
      role: liveRole,
      businessVersion: liveBusinessVersion,
      scenarioVersion: liveScenarioVersion,
    });
    const auth = authorize({ role: liveRole, toolName: node.tool, input, knownTools, limits: options.parameterLimits });
    const ruleOk = selection.rule?.id === node.ruleId;
    const bindingOk = memory.approved?.token === current.token && memory.approved.tool === node.tool;
    const ok = ruleOk && bindingOk && auth.allowed && selection.cited.length > 0 && 'input' in built;
    publish({
      kind: 'recheck',
      summary: ok ? `Re-check passed for ${node.tool}.` : `Re-check blocked ${node.tool}. Facts or permissions changed after approval.`,
      tool: node.tool,
      input,
      citations: selection.cited,
      data: {
        ok,
        approvedBinding: memory.approved?.token ?? null,
        currentBinding: current.token,
        approvedParameters: memory.approved?.input ?? null,
        approvedIdempotencyKey: memory.approved?.idempotencyKey ?? null,
        idempotencyKey: current.idempotencyKey,
        businessVersion: liveBusinessVersion,
        roleId: liveRole.id,
        parameters: input,
        permission: auth.allowed,
        ruleId: selection.rule?.id ?? null,
        policy: policyRefs(selection.cited, options.scenarioVersion),
      },
    });
    pushTrace({
      node: node.id,
      step: 'recheck',
      summary: ok ? `Re-check passed for ${node.tool}.` : `Re-check blocked ${node.tool}.`,
      tool: node.tool,
      ok,
      data: { approvedBinding: memory.approved?.token ?? null, currentBinding: current.token, ruleId: selection.rule?.id ?? null },
    });
    if (!ok) {
      if (!auth.allowed) {
        publish({
          kind: 'permission_denied',
          summary: auth.message,
          tool: node.tool,
          input,
          error: { code: 'PERMISSION_DENIED', message: auth.message, retryable: false },
        });
      }
      fail(`Approval was not applied. Facts or permissions changed after approval, so ${node.tool} was not called.`, node.ruleId);
      return false;
    }
    memory.cited = selection.cited;
    memory.ruleId = selection.rule?.id;
    return true;
  }

  async function applyEffect(node: string, ruleId: string, tool: string, phase: string, cleared: boolean): Promise<boolean> {
    const rule = ruleById(ruleId);
    const effect = effectFor(ruleId, tool);
    if (!rule || !effect) {
      fail(`I will not call ${tool} because the effect is missing.`, ruleId, 'ask');
      return false;
    }
    if (memory.confirmations[tool] === 'rejected') {
      fail(`Confirmation was declined for ${tool}. The action was not executed.`, ruleId);
      return false;
    }
    const built = buildEffect(effect, view(), memory.cited, rule.decision);
    if (built.skipped) return true;
    if (!('input' in built)) {
      fail(`I will not call ${tool} because ${built.missing} is missing. The evidence is incomplete.`, ruleId, 'ask');
      return false;
    }
    if (cleared && memory.approved && memory.approved.tool === tool) {
      const binding = buildConfirmationBinding({
        tool,
        input: built.input,
        clauseIds: memory.cited.map((clause) => clause.clauseId),
        actorId: options.actor.id,
        role: liveRole,
        businessVersion: liveBusinessVersion,
        scenarioVersion: liveScenarioVersion,
      }).token;
      if (binding !== memory.approved.token) {
        fail(`Approval was not applied. Facts or permissions changed after approval, so ${tool} was not called.`, ruleId);
        return false;
      }
    }
    emit({ type: 'agent_message', text: built.purpose });
    const record = irreversible.has(tool)
      ? await invokeIrreversible(tool, built.input, phase, node, memory.confirmations[tool] === 'approved' ? 'approved' : 'not_required')
      : await invoke(tool, built.input, phase, node, 'not_required');
    if (!record) return false;
    if (!record.ok) {
      fail(`${tool} did not run. ${record.error?.message ?? 'The tool returned an error.'}`, ruleId);
      return false;
    }
    return true;
  }

  async function applyAllEffects(): Promise<boolean> {
    const rule = memory.ruleId ? ruleById(memory.ruleId) : undefined;
    if (!rule) return true;
    for (const effect of rule.effects) {
      if (memory.confirmations[effect.tool] === 'rejected') {
        fail(`Confirmation was declined for ${effect.tool}. The action was not executed.`, rule.id);
        return false;
      }
      const succeeded = memory.calls.some((call) => call.tool === effect.tool && call.ok);
      if (succeeded) continue;
      const built = buildEffect(effect, view(), memory.cited, rule.decision);
      if (built.skipped) continue;
      if (!('input' in built)) {
        fail(`I will not call ${effect.tool} because ${built.missing} is missing. The evidence is incomplete.`, rule.id, 'ask');
        return false;
      }
      if (irreversible.has(effect.tool)) {
        const ready = await precheck('effects', rule.id, effect.tool);
        if (!ready) return false;
        const approved = await confirm('effects', rule.id, effect.tool);
        if (!approved) return false;
        const still = await recheck({
          id: 'effects',
          type: 'recheck',
          ruleId: rule.id,
          tool: effect.tool,
          next: 'final',
          onFail: 'final',
          reads: [],
        });
        if (!still) return false;
        const applied = await applyEffect('effects', rule.id, effect.tool, 'effect', true);
        if (!applied) return false;
        continue;
      }
      emit({ type: 'agent_message', text: built.purpose });
      const record = await invoke(effect.tool, built.input, 'effect', 'effects', 'not_required');
      if (!record) return false;
      if (!record.ok) {
        fail(`${effect.tool} did not run. ${record.error?.message ?? 'The tool returned an error.'}`, rule.id);
        return false;
      }
    }
    return true;
  }
}
