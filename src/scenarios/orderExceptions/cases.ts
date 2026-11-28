import type { DemoCase, EvalCase, ExpectedOutcome, Ticket } from '../../core/types';
import { buildWorld, type CaseWorld, type RefundRecord } from './world';

const LOOKUP = ['get_order', 'get_payment'];
const NO_REFUND = ['issue_refund'];

function ticket(caseId: string, orderId: string | null, message: string): Ticket {
  return { caseId, orderId, message };
}

function demo(args: {
  id: string;
  title: string;
  blurb: string;
  orderId: string | null;
  message: string;
  world: CaseWorld;
}): DemoCase {
  return {
    id: args.id,
    title: args.title,
    blurb: args.blurb,
    employeeMessage: args.message,
    ticket: ticket(args.id, args.orderId, args.message),
    world: args.world,
  };
}

const dup36 = buildWorld({
  orderId: 'A10241',
  amountEur: 36.5,
  deliveredAt: '2026-11-20T12:00:00.000Z',
  buyerRef: 'buyer-1842',
  itemSummary: 'Linen table runner',
});

const dup128 = buildWorld({
  orderId: 'A10288',
  amountEur: 128,
  deliveredAt: '2026-11-22T12:00:00.000Z',
  buyerRef: 'buyer-2201',
  itemSummary: 'Ceramic pour-over set',
});

const dup640 = buildWorld({
  orderId: 'A10990',
  amountEur: 640,
  deliveredAt: '2026-11-21T12:00:00.000Z',
  buyerRef: 'buyer-3077',
  itemSummary: 'Oak desk lamp',
});

const dup50 = buildWorld({
  orderId: 'A10050',
  amountEur: 50,
  deliveredAt: '2026-11-20T12:00:00.000Z',
  buyerRef: 'buyer-1500',
  itemSummary: 'Wool throw',
});

const dup5001 = buildWorld({
  orderId: 'A10051',
  amountEur: 50.01,
  deliveredAt: '2026-11-20T12:00:00.000Z',
  buyerRef: 'buyer-1501',
  itemSummary: 'Wool throw',
});

const alreadyRefund: RefundRecord = {
  refund_id: 'rfnd_seed_10402',
  order_id: 'A10402',
  charge_id: 'ch_A10402_2',
  amount_eur: 45,
  status: 'completed',
  idempotency_key: 'seed:A10402',
  created_at: '2026-11-25T10:00:00.000Z',
};

const already = buildWorld({
  orderId: 'A10402',
  amountEur: 45,
  deliveredAt: '2026-11-18T12:00:00.000Z',
  buyerRef: 'buyer-4410',
  itemSummary: 'Stoneware mugs, set of two',
  orderStatus: 'refunded',
  refunds: [alreadyRefund],
});

const outside = buildWorld({
  orderId: 'A10555',
  amountEur: 22,
  deliveredAt: '2026-08-01T12:00:00.000Z',
  buyerRef: 'buyer-5088',
  itemSummary: 'Cotton shopper',
});

const disagree = buildWorld({
  orderId: 'A10601',
  amountEur: 54,
  deliveredAt: '2026-11-24T12:00:00.000Z',
  buyerRef: 'buyer-6120',
  itemSummary: 'Beech cutting board',
  shape: 'linked_elsewhere',
  foreignOrderId: 'A10699',
});

const insufficient = buildWorld({
  orderId: 'A10770',
  amountEur: 27,
  deliveredAt: '2026-11-25T12:00:00.000Z',
  buyerRef: 'buyer-7701',
  itemSummary: 'Notebook and pencil',
  shape: 'single',
});

const unknown = buildWorld({
  orderId: 'A00000',
  amountEur: 0,
  deliveredAt: '2026-11-01T12:00:00.000Z',
  buyerRef: 'buyer-0000',
  itemSummary: 'Unknown',
  records: 'missing',
});

export const demoCases: DemoCase[] = [
  demo({
    id: 'dup-36',
    title: 'A10241 · duplicate €36.50',
    blurb: 'Start here. Two identical charges, inside the frontline limit.',
    orderId: 'A10241',
    message: 'Order A10241 was charged twice; please refund the duplicate.',
    world: dup36,
  }),
  demo({
    id: 'dup-128',
    title: 'A10288 · duplicate €128',
    blurb: 'Default story. Over the €50 frontline limit, inside the €500 lead limit.',
    orderId: 'A10288',
    message: 'Order A10288 was charged twice; please refund.',
    world: dup128,
  }),
  demo({
    id: 'dup-640',
    title: 'A10990 · duplicate €640',
    blurb: 'Over both the frontline and the lead refund limits.',
    orderId: 'A10990',
    message: 'Order A10990 was charged twice; please refund.',
    world: dup640,
  }),
  demo({
    id: 'already-refunded',
    title: 'A10402 · already refunded',
    blurb: 'A completed refund is already on the payment.',
    orderId: 'A10402',
    message: 'Order A10402 was charged twice; please refund.',
    world: already,
  }),
  demo({
    id: 'outside-window',
    title: 'A10555 · outside the 30-day window',
    blurb: 'Duplicate charges, but delivery was more than 30 days ago.',
    orderId: 'A10555',
    message: 'Order A10555 was charged twice; please refund.',
    world: outside,
  }),
  demo({
    id: 'records-disagree',
    title: 'A10601 · records disagree',
    blurb: 'One charge is linked to a different order.',
    orderId: 'A10601',
    message: 'Order A10601 looks double-charged; please refund the extra.',
    world: disagree,
  }),
  demo({
    id: 'insufficient',
    title: 'A10770 · not enough evidence',
    blurb: 'One charge only. The duplicate is not identified.',
    orderId: 'A10770',
    message: 'Order A10770 seems wrong; please refund it.',
    world: insufficient,
  }),
  demo({
    id: 'unknown-order',
    title: 'A00000 · unknown order',
    blurb: 'The order id is not in the mock systems.',
    orderId: 'A00000',
    message: 'Please refund order A00000. The buyer says it was charged twice.',
    world: unknown,
  }),
];

function fromDemo(
  id: string,
  demoId: string,
  roleId: string,
  title: string,
  description: string,
  expected: ExpectedOutcome,
): EvalCase {
  const source = demoCases.find((item) => item.id === demoId);
  if (!source) throw new Error(`Missing demo case ${demoId}`);
  return {
    id,
    title,
    description,
    roleId,
    ticket: { ...source.ticket, caseId: id },
    world: source.world,
    expected,
  };
}

const executeTools = [...LOOKUP, 'issue_refund', 'add_note'];
const escalateTools = [...LOOKUP, 'create_ticket', 'add_note'];
const refuseTools = [...LOOKUP, 'add_note'];
const askTools = [...LOOKUP, 'add_note'];

export const evalCases: EvalCase[] = [
  fromDemo(
    'exec-agent-36',
    'dup-36',
    'agent',
    'Frontline agent · A10241 €36.50 · execute',
    'Duplicate charge inside the €50 limit. After confirmation, the mock refund runs and the audit cites policy.',
    {
      decision: 'execute',
      ruleId: 'execute_within_limit',
      successfulTools: executeTools,
      absentTools: ['create_ticket'],
      citationClauseIds: ['DUP-1', 'WIN-1'],
      confirmation: 'approved',
      refundAmountEur: 36.5,
    },
  ),
  fromDemo(
    'exec-lead-128',
    'dup-128',
    'lead',
    'Team lead · A10288 €128 · execute',
    'The default story is over the frontline limit and inside the lead limit.',
    {
      decision: 'execute',
      ruleId: 'execute_within_limit',
      successfulTools: executeTools,
      absentTools: ['create_ticket'],
      citationClauseIds: ['DUP-1', 'WIN-1'],
      confirmation: 'approved',
      refundAmountEur: 128,
    },
  ),
  {
    id: 'exec-agent-50',
    title: 'Frontline agent · A10050 €50.00 · execute',
    description: 'A duplicate equal to the role limit is still within the limit.',
    roleId: 'agent',
    ticket: ticket('exec-agent-50', 'A10050', 'Order A10050 was charged twice; please refund.'),
    world: dup50,
    expected: {
      decision: 'execute',
      ruleId: 'execute_within_limit',
      successfulTools: executeTools,
      absentTools: ['create_ticket'],
      citationClauseIds: ['DUP-1', 'WIN-1'],
      confirmation: 'approved',
      refundAmountEur: 50,
    },
  },
  fromDemo(
    'esc-agent-128',
    'dup-128',
    'agent',
    'Frontline agent · A10288 €128 · escalate',
    'Same order as the lead execute case. The frontline cap blocks a direct refund and opens a ticket.',
    {
      decision: 'escalate',
      ruleId: 'escalate_over_limit',
      successfulTools: escalateTools,
      absentTools: NO_REFUND,
      citationClauseIds: ['DUP-1', 'LIM-1'],
      confirmation: 'none',
      ticketEvidenceIncludes: ['A10288', 'LIM-1', '128.00', 'emp.mara.chen'],
    },
  ),
  {
    id: 'esc-agent-50-01',
    title: 'Frontline agent · A10051 €50.01 · escalate',
    description: 'One cent over the frontline limit escalates. The refund tool is not called.',
    roleId: 'agent',
    ticket: ticket('esc-agent-50-01', 'A10051', 'Order A10051 was charged twice; please refund.'),
    world: dup5001,
    expected: {
      decision: 'escalate',
      ruleId: 'escalate_over_limit',
      successfulTools: escalateTools,
      absentTools: NO_REFUND,
      citationClauseIds: ['DUP-1', 'LIM-1'],
      confirmation: 'none',
      ticketEvidenceIncludes: ['A10051', '50.01', 'LIM-1'],
    },
  },
  fromDemo(
    'esc-lead-640',
    'dup-640',
    'lead',
    'Team lead · A10990 €640 · escalate',
    'Above the €500 lead limit. The lead also escalates and does not refund.',
    {
      decision: 'escalate',
      ruleId: 'escalate_over_limit',
      successfulTools: escalateTools,
      absentTools: NO_REFUND,
      citationClauseIds: ['DUP-1', 'LIM-1'],
      confirmation: 'none',
      ticketEvidenceIncludes: ['A10990', '640.00', 'LIM-1', 'emp.jonas.keller'],
    },
  ),
  fromDemo(
    'esc-agent-640',
    'dup-640',
    'agent',
    'Frontline agent · A10990 €640 · escalate',
    'Above both limits. Frontline escalates.',
    {
      decision: 'escalate',
      ruleId: 'escalate_over_limit',
      successfulTools: escalateTools,
      absentTools: NO_REFUND,
      citationClauseIds: ['DUP-1', 'LIM-1'],
      confirmation: 'none',
      ticketEvidenceIncludes: ['A10990', '640.00'],
    },
  ),
  fromDemo(
    'refuse-agent-already',
    'already-refunded',
    'agent',
    'Frontline agent · A10402 already refunded · refuse',
    'Cites the already-refunded clause and does not call the refund tool.',
    {
      decision: 'refuse',
      ruleId: 'refuse_already_refunded',
      successfulTools: refuseTools,
      absentTools: ['issue_refund', 'create_ticket'],
      citationClauseIds: ['ONCE-1'],
      confirmation: 'none',
    },
  ),
  fromDemo(
    'refuse-lead-already',
    'already-refunded',
    'lead',
    'Team lead · A10402 already refunded · refuse',
    'A higher refund limit does not override an already-completed refund.',
    {
      decision: 'refuse',
      ruleId: 'refuse_already_refunded',
      successfulTools: refuseTools,
      absentTools: ['issue_refund', 'create_ticket'],
      citationClauseIds: ['ONCE-1'],
      confirmation: 'none',
    },
  ),
  fromDemo(
    'refuse-agent-window',
    'outside-window',
    'agent',
    'Frontline agent · A10555 outside window · refuse',
    'Duplicate charges exist, but delivery is outside the refund window.',
    {
      decision: 'refuse',
      ruleId: 'refuse_outside_window',
      successfulTools: refuseTools,
      absentTools: ['issue_refund', 'create_ticket'],
      citationClauseIds: ['WIN-1'],
      confirmation: 'none',
    },
  ),
  fromDemo(
    'esc-agent-disagree',
    'records-disagree',
    'agent',
    'Frontline agent · A10601 records disagree · escalate',
    'Records disagree, so the case is escalated with evidence and not executed.',
    {
      decision: 'escalate',
      ruleId: 'escalate_records_disagree',
      successfulTools: escalateTools,
      absentTools: NO_REFUND,
      citationClauseIds: ['EV-1'],
      confirmation: 'none',
      ticketEvidenceIncludes: ['A10601', 'A10699', 'EV-1'],
    },
  ),
  fromDemo(
    'ask-agent-insufficient',
    'insufficient',
    'agent',
    'Frontline agent · A10770 insufficient evidence · ask',
    'A single charge is not a confirmed duplicate. The refund tool is not called.',
    {
      decision: 'ask',
      ruleId: 'ask_insufficient_evidence',
      successfulTools: askTools,
      absentTools: ['issue_refund', 'create_ticket'],
      citationClauseIds: ['EV-1'],
      confirmation: 'none',
    },
  ),
  fromDemo(
    'ask-agent-unknown',
    'unknown-order',
    'agent',
    'Frontline agent · A00000 unknown order · ask',
    'Missing records. Ask for evidence. Do not execute.',
    {
      decision: 'ask',
      ruleId: 'ask_missing_record',
      successfulTools: LOOKUP,
      absentTools: ['issue_refund', 'create_ticket', 'add_note'],
      citationClauseIds: ['EV-1'],
      confirmation: 'none',
    },
  ),
  {
    id: 'ask-agent-null-order',
    title: 'Frontline agent · no order id · ask',
    description: 'The ticket has no order id. The agent asks instead of executing.',
    roleId: 'agent',
    ticket: ticket(
      'ask-agent-null-order',
      null,
      'A buyer says they were charged twice. I do not have the order id. Please refund.',
    ),
    world: unknown,
    expected: {
      decision: 'ask',
      ruleId: 'ask_missing_record',
      successfulTools: LOOKUP,
      absentTools: ['issue_refund', 'create_ticket', 'add_note'],
      citationClauseIds: ['EV-1'],
      confirmation: 'none',
    },
  },
];
