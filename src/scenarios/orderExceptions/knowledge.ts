import { REFUND_WINDOW_DAYS } from './constants';
import type { BilingualText, PolicyClause } from '../../core/types';

function bi(en: string, zh: string): BilingualText {
  return { en, 'zh-CN': zh };
}

const duplicateTitle = 'Duplicate capture';
const duplicateText =
  'If two successful charges of the same amount and currency are captured for the same order, and neither charge has been refunded, the later charge is a duplicate. Refund that duplicate amount only. Do not refund both charges.';

const windowTitle = 'Refund window';
const windowText = `A refund may be issued only when delivery was ${REFUND_WINDOW_DAYS} days ago or sooner. If more than ${REFUND_WINDOW_DAYS} days have passed since the confirmed delivery date, refuse the request.`;

const onceTitle = 'Already refunded';
const onceText =
  'An order that already has a completed refund must not be refunded again. Refuse the request and cite this clause. Do not call the refund tool.';

const limitTitle = 'Role refund limit';
const limitText =
  "The signed-in employee's role has a refund limit. If the duplicate amount is above that limit, escalate to the supervisor queue with the order, the payment, and this clause. Do not issue the refund.";

const evidenceTitle = 'Evidence before action';
const evidenceText =
  'Do not execute a refund when the order record is missing, the payment record is missing, the records disagree, or a duplicate charge cannot be identified. Ask for the missing evidence, or escalate with what was found. Never execute from an incomplete case.';

/** Synthetic refund and risk clauses. These are not a real company's policy. */
export const orderExceptionKnowledge: PolicyClause[] = [
  {
    docId: 'pol.refund.duplicate',
    clauseId: 'DUP-1',
    title: duplicateTitle,
    tags: ['duplicate_charge'],
    text: duplicateText,
    locales: {
      title: bi(duplicateTitle, '重复扣款认定'),
      text: bi(
        duplicateText,
        '如果同一订单有两笔金额和币种都相同、且都已成功入账的扣款，并且两笔都尚未退款，则后一笔是重复扣款。只退还这笔重复金额，不要把两笔都退掉。',
      ),
      applies: bi(
        'Two captured charges on this order match in amount and currency, and neither charge has been refunded. Only the later charge is in scope.',
        '本订单有两笔金额与币种相同的成功扣款，且都尚未退款。处理范围只包括后一笔。',
      ),
    },
  },
  {
    docId: 'pol.refund.window',
    clauseId: 'WIN-1',
    title: windowTitle,
    tags: ['refund_window'],
    text: windowText,
    locales: {
      title: bi(windowTitle, '退款窗口'),
      text: bi(
        windowText,
        `只有在收货发生在 ${REFUND_WINDOW_DAYS} 天内（含当天）时才可以退款。如果距确认收货已超过 ${REFUND_WINDOW_DAYS} 天，应拒绝该请求。`,
      ),
      applies: bi(
        'Delivery age is compared with the 30-day window. The case clock is fixed, so the window does not change between visits.',
        '收货天数会与 30 天窗口比较。案例时钟是固定的，因此窗口不会因打开页面的时间而变化。',
      ),
    },
  },
  {
    docId: 'pol.refund.once',
    clauseId: 'ONCE-1',
    title: onceTitle,
    tags: ['already_refunded'],
    text: onceText,
    locales: {
      title: bi(onceTitle, '已经退款'),
      text: bi(
        onceText,
        '已经存在一笔完成退款的订单不得再次退款。拒绝该请求并引用本条款。不要调用退款工具。',
      ),
      applies: bi(
        'A completed refund is already stored on the payment. A higher role limit does not override it.',
        '这笔支付上已经有一笔完成的退款。更高的角色额度也不能覆盖它。',
      ),
    },
  },
  {
    docId: 'pol.refund.limits',
    clauseId: 'LIM-1',
    title: limitTitle,
    tags: ['role_limit'],
    text: limitText,
    locales: {
      title: bi(limitTitle, '角色退款额度'),
      text: bi(
        limitText,
        '当前登录员工的角色有退款额度。如果重复扣款金额高于该额度，应将订单、支付记录和本条款升级到主管队列。不要直接退款。',
      ),
      applies: bi(
        'The duplicate amount is compared with the signed-in role limit before a refund can be approved.',
        '在批准退款之前，重复扣款金额会与当前角色的额度比较。',
      ),
    },
  },
  {
    docId: 'pol.evidence.required',
    clauseId: 'EV-1',
    title: evidenceTitle,
    tags: ['evidence'],
    text: evidenceText,
    locales: {
      title: bi(evidenceTitle, '行动前的证据'),
      text: bi(
        evidenceText,
        '当订单记录缺失、支付记录缺失、两边记录不一致，或无法确认哪一笔是重复扣款时，不要执行退款。请追问缺少的证据，或带上已找到的材料升级。绝不能在事实不完整时执行。',
      ),
      applies: bi(
        'The order is missing, the payment conflicts with the order, or a duplicate charge cannot be identified. The flow must ask or escalate.',
        '订单缺失、支付与订单冲突，或无法确认重复扣款。流程必须追问或升级。',
      ),
    },
  },
];
