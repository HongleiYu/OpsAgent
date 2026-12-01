import type { BilingualText, DemoCase, EvalCase, ExceptionKind, ExpectedOutcome, Ticket } from '../../core/types';
import { buildWorld, type CaseWorld, type RefundRecord } from './world';

const LOOKUP = ['get_order', 'get_payment'];
const NO_REFUND = ['issue_refund'];

function ticket(caseId: string, orderId: string | null, message: string): Ticket {
  return { caseId, orderId, message };
}

function bi(en: string, zh: string): BilingualText {
  return { en, 'zh-CN': zh };
}

function demo(args: {
  id: string;
  orderId: string | null;
  exceptionKind: ExceptionKind;
  world: CaseWorld;
  locales: DemoCase['locales'];
}): DemoCase {
  return {
    id: args.id,
    title: args.locales.title.en,
    blurb: args.locales.blurb.en,
    employeeMessage: args.locales.employeeMessage.en,
    ticket: ticket(args.id, args.orderId, args.locales.employeeMessage.en),
    world: args.world,
    exceptionKind: args.exceptionKind,
    locales: args.locales,
  };
}

const dup36 = buildWorld({
  orderId: 'A10241',
  amountEur: 24,
  deliveredAt: '2026-11-20T12:00:00.000Z',
  buyerRef: 'buyer-1842',
  itemSummary: 'Linen table runner',
});

const confirm42 = buildWorld({
  orderId: 'A10315',
  amountEur: 42,
  deliveredAt: '2026-11-21T12:00:00.000Z',
  buyerRef: 'buyer-3150',
  itemSummary: 'Wool throw blanket',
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
    orderId: 'A10241',
    exceptionKind: 'duplicate_charge',
    world: dup36,
    locales: {
      title: bi('A10241 · duplicate €24.00', 'A10241 · 重复扣款 €24.00'),
      blurb: bi(
        'Ops Bot auto-completes a duplicate at or below €30. No human step.',
        '不超过 €30 的重复扣款，由 Ops Bot 自动完成，没有人工步骤。',
      ),
      employeeMessage: bi(
        'I was charged twice for order A10241. Please refund the duplicate.',
        '订单 A10241 被扣了两次款，请退掉重复的那一笔。',
      ),
      itemSummary: bi('Linen table runner', '亚麻桌旗'),
    },
  }),
  demo({
    id: 'confirm-42',
    orderId: 'A10315',
    exceptionKind: 'duplicate_charge',
    world: confirm42,
    locales: {
      title: bi('A10315 · duplicate €42.00', 'A10315 · 重复扣款 €42.00'),
      blurb: bi(
        'Above the €30 auto band and within the €50 confirmation band. The operator confirms a bound plan.',
        '高于 €30 自动额度、不超过 €50 确认额度。人员只确认已绑定的方案。',
      ),
      employeeMessage: bi(
        'Order A10315 was charged twice. Please refund the extra €42.',
        '订单 A10315 被扣了两次，请退掉多出来的 €42。',
      ),
      itemSummary: bi('Wool throw blanket', '羊毛盖毯'),
    },
  }),
  demo({
    id: 'dup-128',
    orderId: 'A10288',
    exceptionKind: 'duplicate_charge',
    world: dup128,
    locales: {
      title: bi('A10288 · duplicate €128', 'A10288 · 重复扣款 €128'),
      blurb: bi(
        'Over the €50 frontline band. Escalated so the lead executes the refund, up to €500.',
        '超过一线 €50。升级后由组长执行退款，组长操作额度 €500。',
      ),
      employeeMessage: bi(
        'Order A10288 was charged twice. Please refund the duplicate €128.',
        '订单 A10288 被扣了两次，请退掉重复的 €128。',
      ),
      itemSummary: bi('Ceramic pour-over set', '陶瓷手冲套装'),
    },
  }),
  demo({
    id: 'dup-640',
    orderId: 'A10990',
    exceptionKind: 'duplicate_charge',
    world: dup640,
    locales: {
      title: bi('A10990 · duplicate €640', 'A10990 · 重复扣款 €640'),
      blurb: bi(
        'Over both the frontline and the lead refund limits.',
        '同时超过一线和主管的退款额度。',
      ),
      employeeMessage: bi(
        'Order A10990 was charged twice; please refund.',
        '订单 A10990 被扣了两次款，请退款。',
      ),
      itemSummary: bi('Oak desk lamp', '橡木台灯'),
    },
  }),
  demo({
    id: 'already-refunded',
    orderId: 'A10402',
    exceptionKind: 'already_refunded',
    world: already,
    locales: {
      title: bi('A10402 · already refunded', 'A10402 · 已经退款'),
      blurb: bi(
        'The bot recommends rejection and does not close the ticket. The operator rejects it.',
        '机器人建议拒绝，但不会自行关单。由人员拒绝并完成。',
      ),
      employeeMessage: bi(
        'Please refund order A10402. I think I was charged twice.',
        '请处理订单 A10402 的退款，我好像被扣了两次。',
      ),
      itemSummary: bi('Stoneware mugs, set of two', '炻瓷马克杯（两件套）'),
    },
  }),
  demo({
    id: 'outside-window',
    orderId: 'A10555',
    exceptionKind: 'outside_window',
    world: outside,
    locales: {
      title: bi('A10555 · outside the 30-day window', 'A10555 · 超出 30 天窗口'),
      blurb: bi(
        'Duplicate charges, but delivery was more than 30 days ago.',
        '有重复扣款，但收货已超过 30 天。',
      ),
      employeeMessage: bi(
        'Order A10555 was charged twice; please refund.',
        '订单 A10555 被扣了两次款，请退款。',
      ),
      itemSummary: bi('Cotton shopper', '棉质购物袋'),
    },
  }),
  demo({
    id: 'records-disagree',
    orderId: 'A10601',
    exceptionKind: 'records_disagree',
    world: disagree,
    locales: {
      title: bi('A10601 · records disagree', 'A10601 · 记录不一致'),
      blurb: bi(
        'One charge is linked to a different order.',
        '其中一笔扣款关联到另一张订单。',
      ),
      employeeMessage: bi(
        'Order A10601 looks double-charged; please refund the extra.',
        '订单 A10601 看起来被重复扣款，请退还多出的一笔。',
      ),
      itemSummary: bi('Beech cutting board', '榉木砧板'),
    },
  }),
  // A10770 already covers insufficient evidence. The optional A10310 id is not added.
  demo({
    id: 'insufficient',
    orderId: 'A10770',
    exceptionKind: 'insufficient_evidence',
    world: insufficient,
    locales: {
      title: bi('A10770 · not enough evidence', 'A10770 · 证据不足'),
      blurb: bi(
        'The bot asks for the missing charge. After the customer supplements it, the bot auto-completes.',
        '机器人先向客户追问。客户补充凭证后，由机器人自动完成。',
      ),
      employeeMessage: bi(
        'Something looks wrong on order A10770. Please refund it.',
        '订单 A10770 看起来不对，请帮我退款。',
      ),
      itemSummary: bi('Notebook and pencil', '笔记本与铅笔'),
    },
  }),
  demo({
    id: 'unknown-order',
    orderId: 'A00000',
    exceptionKind: 'unknown_order',
    world: unknown,
    locales: {
      title: bi('A00000 · unknown order', 'A00000 · 未知订单'),
      blurb: bi(
        'The order id is not in the mock systems.',
        '模拟系统里没有这个订单号。',
      ),
      employeeMessage: bi(
        'Please refund order A00000. The buyer says it was charged twice.',
        '请处理订单 A00000 的退款。买家说被扣了两次款。',
      ),
      itemSummary: bi('Unknown', '未知'),
    },
  }),
];

function fromDemo(
  id: string,
  demoId: string,
  roleId: string,
  locales: NonNullable<EvalCase['locales']>,
  expected: ExpectedOutcome,
): EvalCase {
  const source = demoCases.find((item) => item.id === demoId);
  if (!source) throw new Error(`Missing demo case ${demoId}`);
  return {
    id,
    title: locales.title.en,
    description: locales.description.en,
    roleId,
    ticket: { ...source.ticket, caseId: id },
    world: source.world,
    expected,
    locales,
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
    {
      title: bi('Frontline agent · A10241 €24.00 · auto', '一线客服 · A10241 €24.00 · 自动执行'),
      description: bi(
        'Duplicate charge inside the €30 auto-execute band. The mock refund runs with no human confirmation.',
        '重复扣款在 €30 自动执行额度内。模拟退款直接完成，不请求人工确认。',
      ),
    },
    {
      decision: 'execute',
      ruleId: 'execute_auto',
      successfulTools: executeTools,
      absentTools: ['create_ticket'],
      citationClauseIds: ['DUP-1', 'WIN-1'],
      confirmation: 'none',
      refundAmountEur: 24,
    },
  ),
  fromDemo(
    'confirm-agent-42',
    'confirm-42',
    'agent',
    {
      title: bi('Frontline agent · A10315 €42.00 · confirm', '一线客服 · A10315 €42.00 · 确认'),
      description: bi(
        'Above €30 and at or below €50. The operator confirms a plan bound to the amount, reason, and idempotency key.',
        '高于 €30 且不超过 €50。人员确认已绑定金额、原因和幂等键的方案。',
      ),
    },
    {
      decision: 'execute',
      ruleId: 'execute_confirm',
      successfulTools: executeTools,
      absentTools: ['create_ticket'],
      citationClauseIds: ['DUP-1', 'WIN-1'],
      confirmation: 'approved',
      refundAmountEur: 42,
    },
  ),
  fromDemo(
    'exec-lead-128',
    'dup-128',
    'lead',
    {
      title: bi('Team lead · A10288 €128 · operate', '组长 · A10288 €128 · 操作'),
      description: bi(
        'Over the frontline band and inside the €500 operate limit. The lead executes the refund.',
        '超过一线额度，在 €500 操作额度内。由组长执行退款。',
      ),
    },
    {
      decision: 'execute',
      ruleId: 'operate_refund',
      successfulTools: executeTools,
      absentTools: ['create_ticket'],
      citationClauseIds: ['DUP-1', 'LIM-1', 'WIN-1'],
      confirmation: 'approved',
      refundAmountEur: 128,
    },
  ),
  {
    id: 'exec-agent-50',
    title: 'Frontline agent · A10050 €50.00 · confirm',
    description: 'A duplicate equal to the €50 confirmation band still waits for a bound confirmation. It is not auto-executed.',
    roleId: 'agent',
    ticket: ticket('exec-agent-50', 'A10050', 'Order A10050 was charged twice; please refund.'),
    world: dup50,
    locales: {
      title: bi('Frontline agent · A10050 €50.00 · confirm', '一线客服 · A10050 €50.00 · 确认'),
      description: bi(
        'A duplicate equal to the €50 confirmation band still waits for a bound confirmation. It is not auto-executed.',
        '重复扣款等于 €50 确认额度时仍等待绑定确认，不会自动执行。',
      ),
    },
    expected: {
      decision: 'execute',
      ruleId: 'execute_confirm',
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
    {
      title: bi('Frontline agent · A10288 €128 · escalate', '一线客服 · A10288 €128 · 升级'),
      description: bi(
        'Same order as the lead execute case. The frontline cap blocks a direct refund and opens a ticket.',
        '与主管执行案例是同一订单。一线额度阻止直接退款，并创建工单。',
      ),
    },
    {
      decision: 'escalate',
      ruleId: 'escalate_over_limit',
      successfulTools: escalateTools,
      absentTools: NO_REFUND,
      citationClauseIds: ['DUP-1', 'LIM-1'],
      confirmation: 'none',
      ticketEvidenceIncludes: ['A10288', 'LIM-1', '128.00', 'emp.li.min'],
    },
  ),
  {
    id: 'esc-agent-50-01',
    title: 'Frontline agent · A10051 €50.01 · escalate',
    description: 'One cent over the frontline limit escalates. The refund tool is not called.',
    roleId: 'agent',
    ticket: ticket('esc-agent-50-01', 'A10051', 'Order A10051 was charged twice; please refund.'),
    world: dup5001,
    locales: {
      title: bi('Frontline agent · A10051 €50.01 · escalate', '一线客服 · A10051 €50.01 · 升级'),
      description: bi(
        'One cent over the frontline limit escalates. The refund tool is not called.',
        '超出一线额度一分钱即升级。不调用退款工具。',
      ),
    },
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
    {
      title: bi('Team lead · A10990 €640 · escalate', '客服主管 · A10990 €640 · 升级'),
      description: bi(
        'Above the €500 lead limit. The lead also escalates and does not refund.',
        '超过主管 €500 额度。主管同样升级，不退款。',
      ),
    },
    {
      decision: 'escalate',
      ruleId: 'escalate_over_limit',
      successfulTools: escalateTools,
      absentTools: NO_REFUND,
      citationClauseIds: ['DUP-1', 'LIM-1'],
      confirmation: 'none',
      ticketEvidenceIncludes: ['A10990', '640.00', 'LIM-1', 'emp.wang.lei'],
    },
  ),
  fromDemo(
    'esc-agent-640',
    'dup-640',
    'agent',
    {
      title: bi('Frontline agent · A10990 €640 · escalate', '一线客服 · A10990 €640 · 升级'),
      description: bi('Above both limits. Frontline escalates.', '同时超过两个额度。一线客服升级。'),
    },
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
    {
      title: bi('Frontline agent · A10402 already refunded · reject', '一线客服 · A10402 已退款 · 人员拒绝'),
      description: bi(
        'The assistant recommends rejection and does not close the ticket. The operator rejects it. The refund tool is not called.',
        '助手建议拒绝且不自行关单。人员拒绝后完成。不调用退款工具。',
      ),
    },
    {
      decision: 'refuse',
      ruleId: 'refuse_already_refunded',
      successfulTools: refuseTools,
      absentTools: ['issue_refund', 'create_ticket'],
      citationClauseIds: ['ONCE-1'],
      confirmation: 'approved',
    },
  ),
  fromDemo(
    'refuse-lead-already',
    'already-refunded',
    'lead',
    {
      title: bi('Team lead · A10402 already refunded · reject', '组长 · A10402 已退款 · 人员拒绝'),
      description: bi(
        'A higher operate limit does not override an already-completed refund. The lead still has to reject it.',
        '更高的操作额度不能覆盖已经完成的退款。组长仍需拒绝该单。',
      ),
    },
    {
      decision: 'refuse',
      ruleId: 'refuse_already_refunded',
      successfulTools: refuseTools,
      absentTools: ['issue_refund', 'create_ticket'],
      citationClauseIds: ['ONCE-1'],
      confirmation: 'approved',
    },
  ),
  fromDemo(
    'refuse-agent-window',
    'outside-window',
    'agent',
    {
      title: bi('Frontline agent · A10555 outside window · refuse', '一线客服 · A10555 超出窗口 · 拒绝'),
      description: bi(
        'Duplicate charges exist, but delivery is outside the refund window.',
        '存在重复扣款，但收货时间已超出退款窗口。',
      ),
    },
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
    {
      title: bi('Frontline agent · A10601 records disagree · escalate', '一线客服 · A10601 记录不一致 · 升级'),
      description: bi(
        'Records disagree, so the case is escalated with evidence and not executed.',
        '记录不一致，因此附上证据升级，不执行退款。',
      ),
    },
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
    {
      title: bi('Frontline agent · A10770 insufficient evidence · ask', '一线客服 · A10770 证据不足 · 追问'),
      description: bi(
        'A single charge is not a confirmed duplicate. The refund tool is not called.',
        '只有一笔扣款，不能确认重复。不调用退款工具。',
      ),
    },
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
    {
      title: bi('Frontline agent · A00000 unknown order · ask', '一线客服 · A00000 未知订单 · 追问'),
      description: bi(
        'Missing records. Ask for evidence. Do not execute.',
        '缺少记录。追问证据，不执行退款。',
      ),
    },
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
    locales: {
      title: bi('Frontline agent · no order id · ask', '一线客服 · 无订单号 · 追问'),
      description: bi(
        'The ticket has no order id. The agent asks instead of executing.',
        '工单没有订单号。客服助手改为追问，不执行退款。',
      ),
    },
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
