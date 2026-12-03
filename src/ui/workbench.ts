import type { AuditEvent, ProposedAction, RunResult, ToolCallRecord, TraceEvent, WorkflowSnapshot } from '../core/types';
import { fill, pick, type LocaleId, type Messages } from '../locales';
import { demoCases } from '../scenarios/orderExceptions/cases';
import { orderExceptionKnowledge } from '../scenarios/orderExceptions/knowledge';
import { formatDateTime, formatMoney } from './format';

export const TASK_ORDER = ['A10241', 'A10315', 'A10288', 'A10402', 'A10770'] as const;
export type OrderId = (typeof TASK_ORDER)[number];
export type TaskStatus = 'in_progress' | 'awaiting_confirmation' | 'awaiting_action' | 'waiting_customer' | 'completed';
export type Outcome = 'auto' | 'confirmed' | 'operated' | 'rejected';
export type LoginId = 'agent' | 'lead';
export type TaskFilter = 'all' | TaskStatus;
export type TaskActionId = 'confirm' | 'decline' | 'execute' | 'reject' | 'supplement' | 'replay';

export const ACTION_TIME = '2026-11-28T12:10:00.000Z';
export const EXAMPLE_EVAL_ID = 'confirm-agent-42';

export interface TaskSpec {
  orderId: OrderId;
  caseId: string;
  amountEur: number;
  defaultStatus: TaskStatus;
  defaultOutcome: Outcome | null;
  actor: LoginId;
  updatedAt: string;
  priorRefundId?: string;
}

export const TASK_SPECS: Record<OrderId, TaskSpec> = {
  A10241: { orderId: 'A10241', caseId: 'dup-36', amountEur: 24, defaultStatus: 'completed', defaultOutcome: 'auto', actor: 'agent', updatedAt: '2026-11-28T11:20:00.000Z' },
  A10315: { orderId: 'A10315', caseId: 'confirm-42', amountEur: 42, defaultStatus: 'awaiting_confirmation', defaultOutcome: null, actor: 'agent', updatedAt: '2026-11-28T11:32:00.000Z' },
  A10288: { orderId: 'A10288', caseId: 'dup-128', amountEur: 128, defaultStatus: 'awaiting_action', defaultOutcome: null, actor: 'lead', updatedAt: '2026-11-28T11:41:00.000Z' },
  A10402: {
    orderId: 'A10402',
    caseId: 'already-refunded',
    amountEur: 45,
    defaultStatus: 'awaiting_action',
    defaultOutcome: null,
    actor: 'agent',
    updatedAt: '2026-11-28T11:47:00.000Z',
    priorRefundId: 'rfnd_seed_10402',
  },
  A10770: { orderId: 'A10770', caseId: 'insufficient', amountEur: 27, defaultStatus: 'waiting_customer', defaultOutcome: null, actor: 'agent', updatedAt: '2026-11-28T11:55:00.000Z' },
};

export interface RunSlice {
  phase: 'idle' | 'running' | 'paused' | 'done';
  tools: ToolCallRecord[];
  audit: AuditEvent[];
  trace: TraceEvent[];
  result: RunResult | null;
  proposal: ProposedAction | null;
  workflow: WorkflowSnapshot | null;
  planError: string | null;
}

export interface TaskState extends TaskSpec {
  status: TaskStatus;
  outcome: Outcome | null;
  open: boolean;
  supplemented: boolean;
  prior: RunSlice | null;
  run: RunSlice;
}

export interface WorkbenchState {
  login: LoginId;
  filter: TaskFilter;
  tasks: Record<OrderId, TaskState>;
}

export type WorkbenchAction =
  | { type: 'setLogin'; login: LoginId }
  | { type: 'setFilter'; filter: TaskFilter }
  | { type: 'open'; orderId: OrderId }
  | { type: 'close'; orderId: OrderId }
  | { type: 'runStart'; orderId: OrderId; preserveStatus: boolean }
  | { type: 'continue'; orderId: OrderId }
  | { type: 'tool'; orderId: OrderId; record: ToolCallRecord }
  | { type: 'audit'; orderId: OrderId; event: AuditEvent }
  | { type: 'trace'; orderId: OrderId; trace: TraceEvent }
  | { type: 'workflow'; orderId: OrderId; workflow: WorkflowSnapshot }
  | { type: 'planError'; orderId: OrderId; message: string }
  | { type: 'proposal'; orderId: OrderId; proposal: ProposedAction }
  | { type: 'hydratePrior'; orderId: OrderId; result: RunResult }
  | { type: 'finish'; orderId: OrderId; result: RunResult; bumpTime: boolean }
  | { type: 'beginSupplement'; orderId: OrderId }
  | { type: 'replay'; orderId: OrderId };

export function emptyRun(phase: RunSlice['phase'] = 'idle'): RunSlice {
  return { phase, tools: [], audit: [], trace: [], result: null, proposal: null, workflow: null, planError: null };
}

function seedTask(spec: TaskSpec): TaskState {
  return {
    ...spec,
    status: spec.defaultStatus,
    outcome: spec.defaultOutcome,
    open: false,
    supplemented: false,
    prior: null,
    run: emptyRun(),
  };
}

export function initialWorkbench(): WorkbenchState {
  return {
    login: 'agent',
    filter: 'all',
    tasks: {
      A10241: seedTask(TASK_SPECS.A10241),
      A10315: seedTask(TASK_SPECS.A10315),
      A10288: seedTask(TASK_SPECS.A10288),
      A10402: seedTask(TASK_SPECS.A10402),
      A10770: seedTask(TASK_SPECS.A10770),
    },
  };
}

export function visibleOrderIds(login: LoginId): OrderId[] {
  return login === 'lead' ? ['A10288'] : [...TASK_ORDER];
}

export function projectStatus(result: RunResult): { status: TaskStatus; outcome: Outcome | null } {
  if (result.decision === 'execute' && result.ruleId === 'execute_auto') return { status: 'completed', outcome: 'auto' };
  if (result.decision === 'execute' && result.ruleId === 'execute_confirm') return { status: 'completed', outcome: 'confirmed' };
  if (result.decision === 'execute' && result.ruleId === 'operate_refund') return { status: 'completed', outcome: 'operated' };
  if (result.decision === 'refuse') return { status: 'completed', outcome: 'rejected' };
  if (result.decision === 'ask') return { status: 'waiting_customer', outcome: null };
  if (result.decision === 'escalate') return { status: 'awaiting_action', outcome: null };
  return { status: 'in_progress', outcome: null };
}

function patch(state: WorkbenchState, orderId: OrderId, update: (task: TaskState) => TaskState): WorkbenchState {
  return { ...state, tasks: { ...state.tasks, [orderId]: update(state.tasks[orderId]) } };
}

function sliceFromResult(result: RunResult): RunSlice {
  return {
    phase: 'done',
    tools: result.calls,
    audit: result.audit,
    trace: result.trace ?? [],
    result,
    proposal: null,
    workflow: result.workflow ?? null,
    planError: result.planError ?? null,
  };
}

export function reduceWorkbench(state: WorkbenchState, action: WorkbenchAction): WorkbenchState {
  switch (action.type) {
    case 'setLogin': {
      const visible = new Set(visibleOrderIds(action.login));
      const tasks = { ...state.tasks };
      for (const orderId of TASK_ORDER) {
        if (!visible.has(orderId) && tasks[orderId].open) tasks[orderId] = { ...tasks[orderId], open: false };
      }
      return { ...state, login: action.login, tasks };
    }
    case 'setFilter':
      return { ...state, filter: action.filter };
    case 'open': {
      const tasks = { ...state.tasks };
      for (const orderId of TASK_ORDER) tasks[orderId] = { ...tasks[orderId], open: orderId === action.orderId };
      return { ...state, tasks };
    }
    case 'close':
      return patch(state, action.orderId, (task) => ({ ...task, open: false }));
    case 'runStart':
      return patch(state, action.orderId, (task) => ({
        ...task,
        status: action.preserveStatus ? task.defaultStatus : 'in_progress',
        outcome: action.preserveStatus ? task.defaultOutcome : null,
        run: emptyRun('running'),
      }));
    case 'continue':
      return patch(state, action.orderId, (task) => ({
        ...task,
        status: 'in_progress',
        updatedAt: ACTION_TIME,
        run: { ...task.run, phase: 'running', proposal: null },
      }));
    case 'tool':
      return patch(state, action.orderId, (task) => {
        if (task.run.phase !== 'running' && task.run.phase !== 'paused') return task;
        return { ...task, run: { ...task.run, tools: [...task.run.tools, action.record] } };
      });
    case 'audit':
      return patch(state, action.orderId, (task) => {
        if (task.run.phase !== 'running' && task.run.phase !== 'paused') return task;
        return { ...task, run: { ...task.run, audit: [...task.run.audit, action.event] } };
      });
    case 'trace':
      return patch(state, action.orderId, (task) => {
        if (task.run.phase !== 'running' && task.run.phase !== 'paused') return task;
        return { ...task, run: { ...task.run, trace: [...task.run.trace, action.trace] } };
      });
    case 'planError':
      return patch(state, action.orderId, (task) => ({
        ...task,
        status: 'awaiting_action',
        outcome: null,
        run: { ...task.run, phase: 'done', planError: action.message },
      }));
    case 'workflow':
      return patch(state, action.orderId, (task) => {
        if (task.run.phase !== 'running' && task.run.phase !== 'paused') return task;
        return { ...task, run: { ...task.run, workflow: action.workflow } };
      });
    case 'proposal': {
      const gate = action.proposal.gate ?? 'confirm';
      const status: TaskStatus = gate === 'confirm' ? 'awaiting_confirmation' : 'awaiting_action';
      return patch(state, action.orderId, (task) => ({
        ...task,
        status,
        outcome: null,
        run: { ...task.run, phase: 'paused', proposal: action.proposal },
      }));
    }
    case 'hydratePrior':
      return patch(state, action.orderId, (task) => ({ ...task, prior: sliceFromResult(action.result) }));
    case 'finish': {
      if (action.result.decision === 'cancelled') {
        return patch(state, action.orderId, (task) => ({
          ...task,
          status: 'awaiting_action',
          outcome: null,
          run: { ...sliceFromResult(action.result), phase: 'done' },
        }));
      }
      const projected = projectStatus(action.result);
      return patch(state, action.orderId, (task) => ({
        ...task,
        status: projected.status,
        outcome: projected.outcome,
        updatedAt: action.bumpTime ? ACTION_TIME : task.updatedAt,
        run: sliceFromResult(action.result),
      }));
    }
    case 'beginSupplement':
      return patch(state, action.orderId, (task) => ({
        ...task,
        prior: task.run.phase === 'idle' ? task.prior : task.run,
        supplemented: true,
        status: 'in_progress',
        outcome: null,
        updatedAt: ACTION_TIME,
        run: emptyRun('running'),
      }));
    case 'replay':
      return patch(state, action.orderId, (task) => ({
        ...task,
        prior: null,
        supplemented: false,
        status: 'in_progress',
        outcome: null,
        updatedAt: ACTION_TIME,
        open: true,
        run: emptyRun('running'),
      }));
    default:
      return state;
  }
}

export function visibleTasks(state: WorkbenchState): TaskState[] {
  return visibleOrderIds(state.login)
    .map((orderId) => state.tasks[orderId])
    .filter((task) => state.filter === 'all' || task.status === state.filter);
}

export function taskActions(task: TaskState, login: LoginId): TaskActionId[] {
  const actions: TaskActionId[] = [];
  if (task.status === 'awaiting_confirmation' && login === 'agent' && task.orderId === 'A10315') {
    actions.push('confirm', 'decline');
  }
  if (task.status === 'awaiting_action' && login === 'lead' && task.orderId === 'A10288') actions.push('execute');
  if (task.status === 'awaiting_action' && login === 'agent' && task.orderId === 'A10402') actions.push('reject');
  if (task.status === 'waiting_customer' && login === 'agent' && task.orderId === 'A10770') actions.push('supplement');
  if (task.status !== 'in_progress') actions.push('replay');
  return actions;
}

export interface ChatLine {
  id: string;
  side: 'left' | 'right';
  author: 'customer' | 'bot' | 'operator';
  name: string;
  text: string;
}

export interface LogicRow {
  label: string;
  value: string;
}

export interface FlowStep {
  label: string;
  state: 'done' | 'current' | 'todo';
}

export interface TaskView {
  orderId: OrderId;
  customer: string;
  orderLabel: string;
  typeLabel: string;
  flow: string;
  status: TaskStatus;
  statusLabel: string;
  outcomeLabel: string | null;
  updatedLabel: string;
  messages: ChatLine[];
  logic: LogicRow[];
  prompt: string;
  actions: TaskActionId[];
  escalated: boolean;
  flowSteps: FlowStep[];
}

function demoCase(caseId: string) {
  const found = demoCases.find((item) => item.id === caseId);
  if (!found) throw new Error(caseId);
  return found;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : null;
}

function toolOutput(tools: ToolCallRecord[], name: string): Record<string, unknown> | null {
  const call = [...tools].reverse().find((item) => item.tool === name && item.ok);
  return call ? asRecord(call.output) : null;
}

function refundCall(tools: ToolCallRecord[]): ToolCallRecord | null {
  return [...tools].reverse().find((item) => item.tool === 'issue_refund' && item.ok) ?? null;
}

function clauseLabel(ids: string[], locale: LocaleId): string {
  if (ids.length === 0) return '';
  return ids
    .map((id) => {
      const clause = orderExceptionKnowledge.find((item) => item.clauseId === id);
      const title = clause?.locales ? pick(clause.locales.title, locale) : clause?.title;
      return title ? `${id} ${title}` : id;
    })
    .join(', ');
}

function displayKey(key: string, empty: string): string {
  if (!key || key === empty) return empty;
  let hash = 2166136261;
  for (let index = 0; index < key.length; index += 1) {
    hash ^= key.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  const suffix = (hash >>> 0).toString(16).padStart(8, '0');
  const phaseEnd = key.indexOf(':');
  const phase = phaseEnd > 0 ? key.slice(0, phaseEnd) : '';
  const rest = phase ? key.slice(phase.length + 1) : '';
  const toolEnd = rest.indexOf(':');
  const tool = toolEnd > 0 ? rest.slice(0, toolEnd) : '';
  if (phase && tool && !tool.startsWith('{')) return `${phase}:${tool}:${suffix}`;
  if (phase) return `${phase}:${suffix}`;
  return suffix;
}

function statusWord(status: string | null, m: Messages): string {
  if (status === 'delivered') return m.status.delivered;
  if (status === 'cancelled') return m.status.cancelled;
  if (status === 'refunded') return m.status.refunded;
  return m.status.missing;
}

function promptFor(task: TaskState, login: LoginId, m: Messages): string {
  if (task.run.planError) return m.planner.failed;
  if (task.run.result?.decision === 'cancelled') return m.workbench.prompt.declined;
  if (task.orderId === 'A10288' && login === 'agent' && task.status === 'awaiting_action') return m.workbench.prompt.switch;
  if (task.status === 'in_progress') return m.workbench.prompt.working;
  if (task.status === 'awaiting_confirmation') return m.workbench.prompt.confirm;
  if (task.status === 'awaiting_action' && task.orderId === 'A10402') return m.workbench.prompt.reject;
  if (task.status === 'awaiting_action') return m.workbench.prompt.execute;
  if (task.status === 'waiting_customer') return m.workbench.prompt.supplement;
  if (task.outcome === 'auto') return m.workbench.prompt.autoDone;
  if (task.outcome === 'confirmed') return m.workbench.prompt.confirmedDone;
  if (task.outcome === 'operated') return m.workbench.prompt.operatedDone;
  if (task.outcome === 'rejected') return m.workbench.prompt.rejectedDone;
  return m.workbench.prompt.waiting;
}

function flowSteps(task: TaskState, m: Messages): FlowStep[] {
  const labels =
    task.orderId === 'A10770'
      ? [m.workbench.status.in_progress, m.workbench.status.waiting_customer, m.workbench.status.in_progress, m.workbench.status.completed]
      : task.orderId === 'A10241'
        ? [m.workbench.status.in_progress, m.workbench.status.completed]
        : task.orderId === 'A10315'
          ? [m.workbench.status.in_progress, m.workbench.status.awaiting_confirmation, m.workbench.status.completed]
          : [m.workbench.status.in_progress, m.workbench.status.awaiting_action, m.workbench.status.completed];
  let current = 0;
  if (task.orderId === 'A10770') {
    if (task.status === 'completed') current = 3;
    else if (task.supplemented && task.status === 'in_progress') current = 2;
    else if (task.status === 'waiting_customer') current = 1;
  } else if (task.status === 'completed') current = labels.length - 1;
  else if (task.status === 'in_progress') current = 0;
  else current = 1;
  return labels.map((label, index) => ({
    label,
    state: index < current ? 'done' : index === current ? 'current' : 'todo',
  }));
}

function defaultRule(task: TaskState): keyof Messages['workbench']['why'] {
  if (task.orderId === 'A10241') return 'execute_auto';
  if (task.orderId === 'A10315') return 'execute_confirm';
  if (task.orderId === 'A10288') return task.prior ? 'operate_refund' : 'escalate_over_limit';
  if (task.orderId === 'A10402') return 'refuse_already_refunded';
  if (task.supplemented || task.outcome === 'auto') return 'execute_auto';
  return 'ask_insufficient_evidence';
}

export function presentTask(task: TaskState, login: LoginId, locale: LocaleId, m: Messages): TaskView {
  const source = demoCase(task.caseId);
  const customer = m.workbench.customer[task.orderId];
  const item = pick(source.locales.itemSummary, locale);
  const amount = formatMoney(task.amountEur, locale);
  const activeTools = task.run.tools.length > 0 ? task.run.tools : (task.prior?.tools ?? []);
  const order = toolOutput(activeTools, 'get_order');
  const payment = toolOutput(activeTools, 'get_payment');
  const refund = refundCall(task.run.tools) ?? refundCall(task.prior?.tools ?? []);
  const proposal = task.run.proposal;
  const duplicate = asRecord(payment?.duplicate);
  const charge = String(proposal?.input.charge_id ?? duplicate?.charge_id ?? `ch_${task.orderId}_2`);
  const charges = String(duplicate?.charge_ids ?? `ch_${task.orderId}_1, ${charge}`);
  const refundIds = String(payment?.refund_ids ?? task.priorRefundId ?? '');
  const key = displayKey(proposal?.binding ?? refund?.idempotencyKey ?? '', m.workbench.logic.none);
  const refundId = String(asRecord(refund?.output)?.refund_id ?? m.workbench.logic.none);
  const cited = task.run.result?.citations ?? task.run.proposal?.citations ?? task.prior?.result?.citations ?? [];
  const citedIds = cited.map((clause) => clause.clauseId);
  const ruleId = task.run.result?.ruleId ?? task.run.workflow?.ruleId ?? task.prior?.result?.ruleId ?? defaultRule(task);
  const whyKey = (ruleId in m.workbench.why ? ruleId : defaultRule(task)) as keyof Messages['workbench']['why'];
  const orderStatus = statusWord(typeof order?.status === 'string' ? order.status : task.orderId === 'A10402' ? 'refunded' : 'delivered', m);
  const bot = m.workbench.bot;
  const operator = task.orderId === 'A10288' ? m.login.lead : m.login.agent;
  const lines: ChatLine[] = [
    { id: 'customer', side: 'left', author: 'customer', name: `${customer} · ${m.workbench.customerRole}`, text: pick(source.locales.employeeMessage, locale) },
  ];
  const right = (id: string, text: string, author: 'bot' | 'operator' = 'bot', name = bot): ChatLine => ({ id, side: 'right', author, name, text });
  const chat = m.workbench.chat;
  const vars = { orderId: task.orderId, status: orderStatus, amount, item, charges, charge, refundIds, ids: clauseLabel(citedIds, locale) || 'DUP-1', key, refundId };

  if (task.orderId === 'A10241') {
    lines.push(right('lookup', fill(chat.lookedUp, vars)));
    lines.push(right('pay', fill(chat.duplicatePay, vars)));
    lines.push(right('cite', fill(chat.cited, { ...vars, ids: clauseLabel(citedIds.length ? citedIds : ['DUP-1', 'WIN-1'], locale) })));
    if (task.status === 'completed') lines.push(right('done', fill(chat.autoDone, vars)));
    else lines.push(right('work', chat.working));
  } else if (task.orderId === 'A10315') {
    lines.push(right('lookup', fill(chat.lookedUp, vars)));
    lines.push(right('pay', fill(chat.duplicatePay, vars)));
    lines.push(right('cite', fill(chat.cited, { ...vars, ids: clauseLabel(citedIds.length ? citedIds : ['DUP-1', 'WIN-1'], locale) })));
    if (task.status !== 'in_progress' || proposal || task.outcome) lines.push(right('ask', fill(chat.confirmAsk, vars)));
    else lines.push(right('work', chat.working));
    if (task.outcome === 'confirmed') {
      lines.push(right('act', chat.confirmAct, 'operator', operator));
      lines.push(right('done', fill(chat.confirmDone, vars)));
    }
  } else if (task.orderId === 'A10288') {
    lines.push(right('lookup', fill(chat.lookedUp, vars)));
    lines.push(right('pay', fill(chat.duplicatePay, vars)));
    lines.push(right('esc', fill(chat.escalated, vars)));
    if (task.status === 'awaiting_action' || task.outcome === 'operated' || proposal) lines.push(right('ask', fill(chat.operateAsk, vars)));
    if (task.outcome === 'operated') {
      lines.push(right('act', chat.operateAct, 'operator', operator));
      lines.push(right('done', fill(chat.operateDone, vars)));
    }
  } else if (task.orderId === 'A10402') {
    lines.push(right('lookup', fill(chat.lookedUp, vars)));
    lines.push(right('pay', fill(chat.refundedPay, { ...vars, refundIds: refundIds || 'rfnd_seed_10402' })));
    lines.push(right('ask', fill(chat.rejectAsk, { ...vars, refundIds: refundIds || 'rfnd_seed_10402', ids: clauseLabel(citedIds.length ? citedIds : ['ONCE-1'], locale) })));
    if (task.outcome === 'rejected') {
      lines.push(right('act', chat.rejectAct, 'operator', operator));
      lines.push(right('done', chat.rejectDone));
    }
  } else {
    lines.push(right('lookup', fill(chat.lookedUp, vars)));
    lines.push(right('pay', fill(chat.singlePay, vars)));
    lines.push(right('ask', fill(chat.askCustomer, vars)));
    if (task.supplemented || task.outcome === 'auto') {
      lines.push({ id: 'supplement', side: 'left', author: 'customer', name: `${customer} · ${m.workbench.customerRole}`, text: fill(chat.supplementAct, vars) });
    }
    if (task.outcome === 'auto') lines.push(right('done', fill(chat.afterSupplement, vars)));
    else if (task.supplemented && task.status === 'in_progress') lines.push(right('work', chat.working));
  }

  const logic: LogicRow[] = [
    { label: m.workbench.logic.flow, value: flowSteps(task, m).map((step) => step.label).join(' → ') },
    { label: m.workbench.logic.order, value: `${task.orderId} · ${orderStatus} · ${amount} · ${item}` },
    {
      label: m.workbench.logic.payment,
      value: task.orderId === 'A10770' && !task.supplemented && task.outcome !== 'auto' ? fill(chat.singlePay, vars) : task.orderId === 'A10402' ? fill(chat.refundedPay, { ...vars, refundIds: refundIds || 'rfnd_seed_10402' }) : fill(chat.duplicatePay, vars),
    },
    { label: m.workbench.logic.refunds, value: task.orderId === 'A10402' ? refundIds || 'rfnd_seed_10402' : m.workbench.logic.noRefund },
    { label: m.workbench.logic.clauses, value: clauseLabel(citedIds.length ? citedIds : task.orderId === 'A10402' ? ['ONCE-1'] : ['DUP-1', 'WIN-1'], locale) },
    { label: m.workbench.logic.rule, value: String(ruleId) },
    { label: m.workbench.logic.why, value: m.workbench.why[whyKey] },
    { label: m.workbench.logic.params, value: fill(m.workbench.logic.amount, { amount, charge: task.orderId === 'A10770' && !task.supplemented && task.outcome !== 'auto' ? '—' : charge }) },
    { label: m.workbench.logic.idempotency, value: key },
  ];

  return {
    orderId: task.orderId,
    customer,
    orderLabel: `${customer} · ${task.orderId}`,
    typeLabel: `${m.exception[source.exceptionKind]} · ${amount}`,
    flow: pick(source.locales.blurb, locale),
    status: task.status,
    statusLabel: m.workbench.status[task.status],
    outcomeLabel: task.outcome ? m.workbench.outcome[task.outcome] : null,
    updatedLabel: formatDateTime(task.updatedAt, locale),
    messages: lines,
    logic,
    prompt: promptFor(task, login, m),
    actions: taskActions(task, login),
    escalated: task.orderId === 'A10288' && login === 'agent' && task.status === 'awaiting_action',
    flowSteps: flowSteps(task, m),
  };
}
