import { DEMO_BUSINESS_ID, DEMO_SCENARIO_ID, demoRegistry } from '../demo/catalog';
import { fill, messagesFor, pick, type LocaleId, type Messages } from '../locales';
import { REFUND_WINDOW_DAYS } from '../scenarios/orderExceptions/constants';
import type { AuditEvent, DemoCase, PolicyClause, ProposedAction, ToolCallRecord } from '../core/types';
import { approvalBinding } from '../core/workflow';
import { formatDateTime, formatMoney } from './format';
import { activeStep, type Phase, type SessionState } from './session';

export interface PolicyView {
  clauseId: string;
  docId: string;
  title: string;
  text: string;
  applies: string;
  versionLabel: string;
}

export interface ChargeView {
  id: string;
  amount: string;
  status: string;
  linked: string;
  when: string;
  foreign: boolean;
}

export interface RecordsView {
  state: 'empty' | 'working' | 'ready';
  note: string | null;
  orderStatus: string | null;
  orderTotal: string | null;
  delivered: string | null;
  age: string | null;
  buyer: string | null;
  item: string | null;
  paymentNote: string | null;
  refundStatus: string | null;
  charges: ChargeView[];
}

export interface DecisionView {
  state: 'empty' | 'working' | 'pending' | 'final';
  kind: string | null;
  label: string;
  reason: string;
}

export interface PreviewView {
  state: 'empty' | 'ready';
  orderId: string | null;
  amount: string | null;
  reason: string;
  scope: string;
}

export interface ResultView {
  state: 'empty' | 'working' | 'pending' | 'ready' | 'error';
  detail: string;
  hint: string;
}

export interface TraceRow {
  id: string;
  node: string;
  label: string;
  tone: 'ok' | 'bad' | 'neutral';
}

export interface AuditRow {
  id: string;
  kind: string;
  kindLabel: string;
  summary: string;
  meta: string;
  binding: string | null;
  parameters: string | null;
  idempotencyKey: string | null;
  policies: PolicyView[];
  open: boolean;
}

export interface SessionView {
  caseId: string;
  roleId: string;
  orderId: string | null;
  orderLabel: string;
  refundLimitLabel: string;
  roleTitle: string;
  actorName: string;
  exceptionLabel: string;
  amountLabel: string | null;
  summary: string;
  customerRequest: string;
  records: RecordsView;
  policies: PolicyView[];
  decision: DecisionView;
  preview: PreviewView;
  confirmation: {
    orderId: string;
    amount: string | null;
    reason: string;
    scope: string;
    clauseLabel: string;
    binding: string | null;
  } | null;
  result: ResultView;
  trace: TraceRow[];
  audit: AuditRow[];
  workflowLabel: string | null;
  step: number | null;
  stepTitle: string | null;
  stepDetail: string | null;
}

export interface CaseListItem {
  id: string;
  orderId: string | null;
  orderLabel: string;
  exceptionLabel: string;
  amountLabel: string | null;
  summary: string;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function caseAmount(demoCase: DemoCase): number | null {
  const world = demoCase.world as { orders?: Array<{ total_eur?: number }> };
  const amount = world.orders?.[0]?.total_eur;
  return typeof amount === 'number' && (world.orders?.length ?? 0) > 0 ? amount : null;
}

export function presentCases(locale: LocaleId): CaseListItem[] {
  const m = messagesFor(locale);
  const scenario = demoRegistry.getScenario(DEMO_BUSINESS_ID, DEMO_SCENARIO_ID);
  return scenario.demoCases.map((item) => {
    const amount = caseAmount(item);
    return {
      id: item.id,
      orderId: item.ticket.orderId,
      orderLabel: item.ticket.orderId ?? m.scene.noOrder,
      exceptionLabel: m.exception[item.exceptionKind],
      amountLabel: amount === null ? m.cases.amountUnknown : formatMoney(amount, locale),
      summary: pick(item.locales.blurb, locale),
    };
  });
}

function roleTitle(roleId: string, m: Messages): string {
  if (roleId === 'agent') return m.roles.agent;
  if (roleId === 'lead') return m.roles.lead;
  return roleId;
}

function toolTitle(name: string | undefined, m: Messages): string {
  if (name === 'get_order') return m.tools.get_order;
  if (name === 'get_payment') return m.tools.get_payment;
  if (name === 'add_note') return m.tools.add_note;
  if (name === 'create_ticket') return m.tools.create_ticket;
  if (name === 'issue_refund') return m.tools.issue_refund;
  return name ?? '';
}

function decisionTitle(kind: string | null | undefined, m: Messages): string {
  if (kind === 'execute') return m.decision.execute;
  if (kind === 'escalate') return m.decision.escalate;
  if (kind === 'refuse') return m.decision.refuse;
  if (kind === 'ask') return m.decision.ask;
  if (kind === 'cancelled') return m.decision.cancelled;
  if (kind === 'pending') return m.decision.pending;
  if (kind === 'working') return m.decision.working;
  return kind ?? '';
}

function scopeFor(ruleId: string | undefined, decision: string | undefined, pending: boolean, m: Messages): string {
  if (pending) return m.scope.pending;
  if (decision === 'cancelled') return m.scope.cancelled;
  if (ruleId === 'execute_within_limit' || decision === 'execute') return m.scope.execute;
  if (ruleId?.startsWith('escalate') || decision === 'escalate') return m.scope.escalate;
  if (ruleId?.startsWith('refuse') || decision === 'refuse') return m.scope.refuse;
  if (ruleId?.startsWith('ask') || decision === 'ask') return m.scope.ask;
  return m.scope.cancelled;
}

function reasonFor(
  ruleId: string | undefined,
  m: Messages,
  vars: Record<string, string | number | null | undefined>,
): string {
  if (ruleId === 'execute_within_limit') return fill(m.reasons.execute_within_limit, vars);
  if (ruleId === 'escalate_over_limit') return fill(m.reasons.escalate_over_limit, vars);
  if (ruleId === 'refuse_already_refunded') return fill(m.reasons.refuse_already_refunded, vars);
  if (ruleId === 'refuse_outside_window') return fill(m.reasons.refuse_outside_window, vars);
  if (ruleId === 'escalate_records_disagree') return fill(m.reasons.escalate_records_disagree, vars);
  if (ruleId === 'ask_insufficient_evidence') return fill(m.reasons.ask_insufficient_evidence, vars);
  if (ruleId === 'ask_missing_record') return fill(m.reasons.ask_missing_record, vars);
  if (ruleId) return m.reasons.cancelled;
  return m.reasons.none;
}

function policyView(clause: PolicyClause, locale: LocaleId, m: Messages): PolicyView {
  const title = clause.locales ? pick(clause.locales.title, locale) : clause.title;
  const text = clause.locales ? pick(clause.locales.text, locale) : clause.text;
  const applies = clause.locales ? pick(clause.locales.applies, locale) : clause.text;
  return {
    clauseId: clause.clauseId,
    docId: clause.docId,
    title,
    text,
    applies,
    versionLabel: fill(m.workspace.version, { docId: clause.docId, clauseId: clause.clauseId }),
  };
}

function relevantTools(tools: ToolCallRecord[], orderId: string | null): ToolCallRecord[] {
  return tools.filter((call) => {
    const inputOrder = call.input?.order_id;
    return !(typeof inputOrder === 'string' && orderId && inputOrder !== orderId);
  });
}

function relevantAudit(events: AuditEvent[], orderId: string | null): AuditEvent[] {
  return events.filter((event) => {
    const dataOrder = typeof event.data?.orderId === 'string' ? event.data.orderId : null;
    const input = asRecord(event.input);
    const inputOrder = typeof input?.order_id === 'string' ? input.order_id : null;
    if (dataOrder && orderId && dataOrder !== orderId) return false;
    if (inputOrder && orderId && inputOrder !== orderId) return false;
    return true;
  });
}

function lastOutput(tools: ToolCallRecord[], name: string): Record<string, unknown> | null {
  const call = [...tools].reverse().find((item) => item.tool === name && item.ok);
  return call ? asRecord(call.output) : null;
}

function formatParameters(input: unknown, locale: LocaleId, m: Messages): string | null {
  const record = asRecord(input);
  if (!record) return null;
  const parts: string[] = [];
  if (typeof record.order_id === 'string') parts.push(`${m.preview.order} ${record.order_id}`);
  if (typeof record.amount_eur === 'number') parts.push(`${m.preview.amount} ${formatMoney(record.amount_eur, locale)}`);
  if (record.reason === 'duplicate_charge') parts.push(`${m.preview.reason} ${m.exception.duplicate_charge}`);
  else if (typeof record.reason === 'string' && record.reason.length > 0) parts.push(`${m.preview.reason} ${record.reason}`);
  if (typeof record.charge_id === 'string') parts.push(record.charge_id);
  return parts.length > 0 ? parts.join(' · ') : null;
}

function stepCopy(step: number | null, m: Messages): { title: string | null; detail: string | null } {
  if (step === 1) return { title: m.steps.execute.title, detail: m.steps.execute.detail };
  if (step === 2) return { title: m.steps.escalate.title, detail: m.steps.escalate.detail };
  if (step === 3) return { title: m.steps.lead.title, detail: m.steps.lead.detail };
  if (step === 4) return { title: m.steps.refuse.title, detail: m.steps.refuse.detail };
  if (step === 5) return { title: m.steps.review.title, detail: m.steps.review.detail };
  return { title: null, detail: null };
}

export function presentSession(state: SessionState, locale: LocaleId): SessionView {
  const m = messagesFor(locale);
  const business = demoRegistry.getBusiness(DEMO_BUSINESS_ID);
  const scenario = demoRegistry.getScenario(DEMO_BUSINESS_ID, DEMO_SCENARIO_ID);
  const selected = scenario.demoCases.find((item) => item.id === state.caseId) ?? scenario.demoCases[0];
  const role = business.roles.find((item) => item.id === state.roleId) ?? business.roles[0];
  const actor = business.actors.find((item) => item.roleId === role.id);
  const orderId = selected?.ticket.orderId ?? null;
  const orderLabel = orderId ?? m.scene.noOrder;
  const limit = typeof role.limits.refund_limit_eur === 'number' ? role.limits.refund_limit_eur : null;
  const limitLabel = limit === null ? '' : formatMoney(limit, locale, 'whole');
  const tools = relevantTools(state.tools, orderId);
  const audit = relevantAudit(state.audit, orderId);
  const order = lastOutput(tools, 'get_order');
  const payment = lastOutput(tools, 'get_payment');
  const amountNumber =
    typeof payment?.duplicate === 'object' && payment.duplicate && typeof (payment.duplicate as { amount_eur?: unknown }).amount_eur === 'number'
      ? (payment.duplicate as { amount_eur: number }).amount_eur
      : typeof asRecord(state.proposal?.input)?.amount_eur === 'number'
        ? (asRecord(state.proposal?.input)?.amount_eur as number)
        : caseAmount(selected);
  const amountLabel = typeof amountNumber === 'number' ? formatMoney(amountNumber, locale) : null;
  const roleName = roleTitle(role.id, m);
  const vars = {
    orderId: orderLabel,
    amount: amountLabel ?? '',
    limit: limitLabel,
    role: roleName,
    days: typeof order?.days_since_delivery === 'number' ? order.days_since_delivery : REFUND_WINDOW_DAYS,
  };
  const ruleId = state.result?.ruleId ?? state.workflow?.ruleId;
  const pending = state.phase === 'awaiting_confirmation' && state.proposal !== null;
  const citations =
    state.result && state.result.citations.length > 0
      ? state.result.citations
      : state.proposal && state.proposal.citations.length > 0
        ? state.proposal.citations
        : (audit.find((event) => event.kind === 'policy_retrieval')?.citations ?? []);
  const policies = citations.map((clause) => policyView(clause, locale, m));
  const records = buildRecords(state.phase, order, payment, orderId, selected, locale, m);
  const decision = buildDecision(state.phase, pending, state.result?.decision ?? null, ruleId, m, vars);
  const preview = buildPreview(tools, pending, state.result?.decision, orderLabel, amountLabel, ruleId, decision.reason, locale, m);
  const confirmation = pending && state.proposal ? buildConfirmation(state.proposal, orderLabel, locale, m, ruleId, vars) : null;
  const result = buildResult(state, tools, orderId, orderLabel, amountLabel, locale, m, roleName);
  const step = activeStep(state);
  const copy = stepCopy(step, m);
  const workflowLabel = state.workflow
    ? `${m.workflowStatus[state.workflow.status]} · ${state.workflow.node}`
    : null;

  return {
    caseId: selected.id,
    roleId: role.id,
    orderId,
    orderLabel,
    refundLimitLabel: fill(m.scene.refundLimit, { amount: limitLabel }),
    roleTitle: roleName,
    actorName: actor?.displayName ?? '',
    exceptionLabel: m.exception[selected.exceptionKind],
    amountLabel: caseAmount(selected) === null ? m.cases.amountUnknown : formatMoney(caseAmount(selected) as number, locale),
    summary: pick(selected.locales.blurb, locale),
    customerRequest: pick(selected.locales.employeeMessage, locale),
    records,
    policies,
    decision,
    preview,
    confirmation,
    result,
    trace: state.trace
      .filter((event) => event.step !== 'transition')
      .map((event) => ({
        id: event.id,
        node: event.node,
        label: traceLabel(event.step, event.node, event.tool, event.ok, event.data, m),
        tone: event.ok === false ? 'bad' : event.ok === true ? 'ok' : 'neutral',
      })),
    audit: audit.map((event) => auditRow(event, locale, m, roleName)),
    workflowLabel,
    step,
    stepTitle: copy.title,
    stepDetail: copy.detail,
  };
}

function buildRecords(
  phase: Phase,
  order: Record<string, unknown> | null,
  payment: Record<string, unknown> | null,
  orderId: string | null,
  selected: DemoCase,
  locale: LocaleId,
  m: Messages,
): RecordsView {
  if (!order && !payment) {
    return {
      state: phase === 'running' || phase === 'awaiting_confirmation' ? 'working' : 'empty',
      note: phase === 'running' ? m.workspace.working : null,
      orderStatus: null,
      orderTotal: null,
      delivered: null,
      age: null,
      buyer: null,
      item: null,
      paymentNote: null,
      refundStatus: null,
      charges: [],
    };
  }
  const found = order?.found === true;
  const statusKey = typeof order?.status === 'string' ? order.status : '';
  const status =
    statusKey === 'delivered' ? m.status.delivered : statusKey === 'refunded' ? m.status.refunded : statusKey === 'cancelled' ? m.status.cancelled : m.status.missing;
  const charges = Array.isArray(payment?.charges) ? payment.charges : [];
  const chargeViews: ChargeView[] = charges.flatMap((item) => {
    const charge = asRecord(item);
    if (!charge || typeof charge.charge_id !== 'string') return [];
    const linked = typeof charge.linked_order_id === 'string' ? charge.linked_order_id : '';
    return [
      {
        id: charge.charge_id,
        amount: typeof charge.amount_eur === 'number' ? formatMoney(charge.amount_eur, locale) : '',
        status: charge.status === 'failed' ? m.charge.failed : m.charge.captured,
        linked,
        when: typeof charge.captured_at === 'string' ? formatDateTime(charge.captured_at, locale) : '',
        foreign: Boolean(orderId && linked && linked !== orderId),
      },
    ];
  });
  const duplicate = asRecord(payment?.duplicate);
  const already = payment?.already_refunded === true;
  const refundIds = typeof payment?.refund_ids === 'string' ? payment.refund_ids : '';
  let paymentNote: string | null = null;
  if (payment?.found === false) paymentNote = fill(m.workspace.paymentMissing, { orderId: orderId ?? '' });
  else if (payment?.consistency === 'conflict') {
    const foreign = chargeViews.find((charge) => charge.foreign);
    paymentNote = foreign
      ? fill(m.workspace.conflict, { chargeId: foreign.id, amount: foreign.amount, linked: foreign.linked, orderId: orderId ?? '' })
      : fill(m.workspace.conflictGeneric, { orderId: orderId ?? '' });
  } else if (already) paymentNote = fill(m.workspace.already, { orderId: orderId ?? '', refundIds });
  else if (duplicate?.confirmed === true) {
    paymentNote = fill(m.workspace.duplicate, {
      orderId: orderId ?? '',
      charges: typeof duplicate.charge_ids === 'string' ? duplicate.charge_ids : '',
      amount: typeof duplicate.amount_eur === 'number' ? formatMoney(duplicate.amount_eur, locale) : '',
    });
  } else if (chargeViews.length === 1) paymentNote = fill(m.workspace.single, { orderId: orderId ?? '', amount: chargeViews[0].amount });
  else if (payment) paymentNote = fill(m.workspace.noDuplicate, { orderId: orderId ?? '' });

  return {
    state: 'ready',
    note: phase === 'running' && !payment ? m.workspace.working : null,
    orderStatus: order ? (found ? status : fill(m.workspace.notFound, { orderId: orderId ?? '' })) : null,
    orderTotal: found && typeof order?.total_eur === 'number' ? formatMoney(order.total_eur, locale) : null,
    delivered: found && typeof order?.delivered_at === 'string' ? formatDateTime(order.delivered_at, locale) : null,
    age: found && typeof order?.days_since_delivery === 'number' && typeof order.delivered_at === 'string'
      ? fill(m.workspace.age, { count: order.days_since_delivery, when: formatDateTime(order.delivered_at, locale) })
      : null,
    buyer: found && typeof order?.buyer_ref === 'string' ? order.buyer_ref : null,
    item: found ? pick(selected.locales.itemSummary, locale) : null,
    paymentNote,
    refundStatus: payment ? (already ? `${m.refund.completed}${refundIds ? ` · ${refundIds}` : ''}` : m.refund.none) : null,
    charges: chargeViews,
  };
}

function buildDecision(
  phase: Phase,
  pending: boolean,
  decision: string | null,
  ruleId: string | undefined,
  m: Messages,
  vars: Record<string, string | number | null | undefined>,
): DecisionView {
  if (pending) {
    return { state: 'pending', kind: 'pending', label: m.decision.pending, reason: fill(m.workspace.pendingReason, vars) };
  }
  if (decision) {
    return { state: 'final', kind: decision, label: decisionTitle(decision, m), reason: reasonFor(ruleId, m, vars) };
  }
  if (phase === 'running') return { state: 'working', kind: 'working', label: m.decision.working, reason: m.workspace.working };
  return { state: 'empty', kind: null, label: '', reason: '' };
}

function buildPreview(
  tools: ToolCallRecord[],
  pending: boolean,
  decision: string | undefined,
  orderLabel: string,
  amountLabel: string | null,
  ruleId: string | undefined,
  reason: string,
  locale: LocaleId,
  m: Messages,
): PreviewView {
  if (!pending && !decision) return { state: 'empty', orderId: null, amount: null, reason: '', scope: '' };
  const refund = [...tools].reverse().find((call) => call.tool === 'issue_refund' && call.ok);
  const refundAmount = asRecord(refund?.output)?.amount_eur;
  return {
    state: 'ready',
    orderId: orderLabel,
    amount: typeof refundAmount === 'number' ? formatMoney(refundAmount, locale) : amountLabel,
    reason,
    scope: scopeFor(ruleId, decision, pending, m),
  };
}

function buildConfirmation(
  proposal: ProposedAction,
  orderLabel: string,
  locale: LocaleId,
  m: Messages,
  ruleId: string | undefined,
  vars: Record<string, string | number | null | undefined>,
) {
  const input = asRecord(proposal.input);
  const amount = typeof input?.amount_eur === 'number' ? formatMoney(input.amount_eur, locale) : null;
  const orderId = typeof input?.order_id === 'string' ? input.order_id : orderLabel;
  const clauseIds = proposal.citations.map((clause) => clause.clauseId);
  return {
    orderId,
    amount,
    reason: fill(m.workspace.pendingReason, { ...vars, orderId, amount: amount ?? '' }),
    scope: scopeFor(ruleId, 'execute', true, m),
    clauseLabel: fill(m.workspace.clauses, { ids: clauseIds.join(', ') }),
    binding: approvalBinding(proposal.tool, proposal.input, clauseIds),
  };
}

function buildResult(
  state: SessionState,
  tools: ToolCallRecord[],
  orderId: string | null,
  orderLabel: string,
  amountLabel: string | null,
  locale: LocaleId,
  m: Messages,
  roleName: string,
): ResultView {
  if (state.error) return { state: 'error', detail: m.workspace.error, hint: '' };
  if (state.phase === 'awaiting_confirmation') return { state: 'pending', detail: m.decision.pending, hint: '' };
  if (state.phase === 'running') return { state: 'working', detail: m.workspace.working, hint: '' };
  if (!state.result) return { state: 'empty', detail: '', hint: '' };
  const decision = state.result.decision;
  const refund = asRecord([...tools].reverse().find((call) => call.tool === 'issue_refund' && call.ok)?.output);
  const ticket = asRecord([...tools].reverse().find((call) => call.tool === 'create_ticket' && call.ok)?.output);
  const amount = typeof refund?.amount_eur === 'number' ? formatMoney(refund.amount_eur, locale) : amountLabel ?? '';
  let detail = fill(m.results.generic, { decision: decisionTitle(decision, m) });
  if (decision === 'execute' && typeof refund?.refund_id === 'string') {
    detail = fill(m.results.execute, { refundId: refund.refund_id, amount, orderId: orderLabel });
  } else if (decision === 'escalate' && typeof ticket?.ticket_id === 'string') {
    detail = fill(m.results.escalate, { ticketId: ticket.ticket_id, orderId: orderLabel });
  } else if (decision === 'refuse') detail = fill(m.results.refuse, { orderId: orderLabel });
  else if (decision === 'ask') detail = fill(m.results.ask, { orderId: orderLabel });
  else if (decision === 'cancelled') detail = m.results.cancelled;
  let hint = m.hints.escalate;
  if (decision === 'execute') hint = m.hints.execute;
  else if (decision === 'escalate' && orderId === 'A10288') hint = fill(m.hints.escalateLimit, { role: roleName === messagesFor(locale).roles.agent ? messagesFor(locale).roles.lead : roleName, limit: formatMoney(500, locale, 'whole') });
  else if (decision === 'escalate') hint = m.hints.escalate;
  else if (decision === 'refuse') hint = m.hints.refuse;
  else if (decision === 'ask') hint = m.hints.ask;
  else if (decision === 'cancelled') hint = m.hints.cancelled;
  return { state: 'ready', detail, hint };
}

function traceLabel(
  step: string,
  node: string,
  tool: string | undefined,
  ok: boolean | undefined,
  data: Record<string, unknown> | undefined,
  m: Messages,
): string {
  const toolName = toolTitle(tool, m);
  if (step === 'transition') return fill(m.trace.enter, { node });
  if (step === 'decide') {
    const ruleId = typeof data?.ruleId === 'string' ? data.ruleId : '';
    return ruleId ? fill(m.trace.decide, { ruleId }) : m.trace.decideNone;
  }
  if (step === 'retrieve') {
    const ids = Array.isArray(data?.clauseIds) ? data.clauseIds.filter((item) => typeof item === 'string').join(', ') : '';
    return ids ? fill(m.trace.retrieve, { ids }) : m.trace.retrieveNone;
  }
  if (step === 'timeout_query') return fill(m.audit.timeout, { tool: toolName });
  if (step === 'precheck') return fill(ok === false ? m.audit.precheckBad : m.audit.precheckOk, { tool: toolName });
  if (step === 'recheck') return fill(ok === false ? m.audit.recheckBad : m.audit.recheckOk, { tool: toolName });
  if (step === 'confirm') return fill(m.audit.confirmOk, { name: '', tool: toolName }).replace('  ', ' ').trim();
  if (step === 'tool') return `${toolName} · ${ok === false ? m.tools.error : m.tools.ok}`;
  return node;
}

function auditRow(event: AuditEvent, locale: LocaleId, m: Messages, fallbackRole: string): AuditRow {
  const kindLabel = m.audit.kinds[event.kind];
  const toolName = toolTitle(event.tool, m);
  const role = roleTitle(event.actor.roleId, m) || fallbackRole;
  const when = formatDateTime(event.at, locale);
  let summary: string = event.kind;
  if (event.kind === 'config_pinned') {
    const pinned = asRecord(event.data?.pinned);
    const platform = asRecord(pinned?.platform);
    const business = asRecord(pinned?.business);
    const scenario = asRecord(pinned?.scenario);
    summary = fill(m.audit.config, {
      platform: typeof platform?.version === 'string' ? platform.version : '',
      business: typeof business?.id === 'string' ? business.id : '',
      businessVersion: typeof business?.version === 'string' ? business.version : '',
      scenario: typeof scenario?.id === 'string' ? scenario.id : '',
      scenarioVersion: typeof scenario?.version === 'string' ? scenario.version : '',
    });
  } else if (event.kind === 'session_start') {
    const orderId = typeof event.data?.orderId === 'string' ? event.data.orderId : '';
    summary = orderId
      ? fill(m.audit.session, { name: event.actor.displayName, role, orderId })
      : fill(m.audit.sessionNoOrder, { name: event.actor.displayName, role });
  } else if (event.kind === 'policy_retrieval') {
    const ids = (event.citations ?? []).map((clause) => clause.clauseId).join(', ');
    summary = ids ? fill(m.audit.policy, { ids }) : m.audit.policyNone;
  } else if (event.kind === 'precheck') summary = fill(event.data?.ok === false ? m.audit.precheckBad : m.audit.precheckOk, { tool: toolName });
  else if (event.kind === 'recheck') summary = fill(event.data?.ok === false ? m.audit.recheckBad : m.audit.recheckOk, { tool: toolName });
  else if (event.kind === 'confirmation') {
    summary = fill(event.data?.answer === 'approved' ? m.audit.confirmOk : m.audit.confirmBad, { name: event.actor.displayName, tool: toolName });
  } else if (event.kind === 'tool_call') summary = fill(event.error ? m.audit.toolBad : m.audit.toolOk, { tool: toolName });
  else if (event.kind === 'decision') summary = fill(m.audit.decision, { decision: decisionTitle(event.decision, m) });
  else if (event.kind === 'timeout_query') summary = fill(m.audit.timeout, { tool: toolName });
  else if (event.kind === 'permission_denied') summary = fill(m.audit.denied, { tool: toolName });
  else if (event.kind === 'policy_required') summary = fill(m.audit.policyRequired, { tool: toolName });
  else if (event.kind === 'budget_stop') summary = m.audit.budget;
  const binding = typeof event.data?.binding === 'string' ? event.data.binding : typeof event.data?.approvedBinding === 'string' ? event.data.approvedBinding : null;
  return {
    id: event.id,
    kind: event.kind,
    kindLabel,
    summary,
    meta: fill(m.audit.when, { name: event.actor.displayName, role, when }),
    binding,
    parameters: formatParameters(event.data?.parameters ?? event.input, locale, m),
    idempotencyKey: event.idempotencyKey ?? (typeof event.data?.idempotencyKey === 'string' ? event.data.idempotencyKey : null),
    policies: (event.citations ?? []).map((clause) => policyView(clause, locale, m)),
    open: event.kind === 'decision',
  };
}
