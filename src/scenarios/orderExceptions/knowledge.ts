import { REFUND_WINDOW_DAYS } from './constants';
import type { PolicyClause } from '../../core/types';

/** Synthetic refund and risk clauses. These are not a real company's policy. */
export const orderExceptionKnowledge: PolicyClause[] = [
  {
    docId: 'pol.refund.duplicate',
    clauseId: 'DUP-1',
    title: 'Duplicate capture',
    tags: ['duplicate_charge'],
    text: 'If two successful charges of the same amount and currency are captured for the same order, and neither charge has been refunded, the later charge is a duplicate. Refund that duplicate amount only. Do not refund both charges.',
  },
  {
    docId: 'pol.refund.window',
    clauseId: 'WIN-1',
    title: 'Refund window',
    tags: ['refund_window'],
    text: `A refund may be issued only when delivery was ${REFUND_WINDOW_DAYS} days ago or sooner. If more than ${REFUND_WINDOW_DAYS} days have passed since the confirmed delivery date, refuse the request.`,
  },
  {
    docId: 'pol.refund.once',
    clauseId: 'ONCE-1',
    title: 'Already refunded',
    tags: ['already_refunded'],
    text: 'An order that already has a completed refund must not be refunded again. Refuse the request and cite this clause. Do not call the refund tool.',
  },
  {
    docId: 'pol.refund.limits',
    clauseId: 'LIM-1',
    title: 'Role refund limit',
    tags: ['role_limit'],
    text: "The signed-in employee's role has a refund limit. If the duplicate amount is above that limit, escalate to the supervisor queue with the order, the payment, and this clause. Do not issue the refund.",
  },
  {
    docId: 'pol.evidence.required',
    clauseId: 'EV-1',
    title: 'Evidence before action',
    tags: ['evidence'],
    text: 'Do not execute a refund when the order record is missing, the payment record is missing, the records disagree, or a duplicate charge cannot be identified. Ask for the missing evidence, or escalate with what was found. Never execute from an incomplete case.',
  },
];
