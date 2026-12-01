import { REFUND_WINDOW_DAYS } from './constants';
import type { ProcessDefinition } from '../../core/types';

const lookupOrder: ProcessDefinition['investigate'][number] = {
  tool: 'get_order',
  purpose: 'Looking up the order on this ticket.',
  input: [{ field: 'order_id', from: 'ticket.orderId' }],
};

const lookupPayment: ProcessDefinition['investigate'][number] = {
  tool: 'get_payment',
  purpose: 'Looking up payment records for that order.',
  input: [{ field: 'order_id', from: 'ticket.orderId' }],
};

function note(text: string): ProcessDefinition['decisions'][number]['effects'][number] {
  return {
    tool: 'add_note',
    purpose: 'Writing an internal note on the order.',
    skipIf: { path: 'tools.get_order.output.found', equals: false },
    input: [
      { field: 'order_id', from: 'ticket.orderId' },
      { field: 'text', template: text },
    ],
  };
}

/**
 * Order-exception process. First matching decision wins.
 * The core loop does not know these rules; it only runs the table.
 */
export const orderExceptionProcess: ProcessDefinition = {
  budgets: { maxSteps: 12, maxToolCalls: 8 },
  retrievalTags: ['duplicate_charge', 'refund_window', 'already_refunded', 'role_limit', 'evidence'],
  investigate: [lookupOrder, lookupPayment],
  signals: [
    {
      id: 'order_missing',
      description: 'The order record was not found.',
      when: { op: 'eq', path: 'tools.get_order.output.found', value: false },
    },
    {
      id: 'payment_missing',
      description: 'The payment record was not found.',
      when: { op: 'eq', path: 'tools.get_payment.output.found', value: false },
    },
    {
      id: 'records_disagree',
      description: 'Order and payment records disagree.',
      when: { op: 'eq', path: 'tools.get_payment.output.consistency', value: 'conflict' },
    },
    {
      id: 'already_refunded',
      description: 'A completed refund already exists.',
      when: { op: 'eq', path: 'tools.get_payment.output.already_refunded', value: true },
    },
    {
      id: 'outside_window',
      description: `Delivery was more than ${REFUND_WINDOW_DAYS} days ago.`,
      when: { op: 'gt', path: 'tools.get_order.output.days_since_delivery', value: REFUND_WINDOW_DAYS },
    },
    {
      id: 'duplicate_charge_confirmed',
      description: 'Two matching captured charges and no refund on them.',
      when: { op: 'eq', path: 'tools.get_payment.output.duplicate.confirmed', value: true },
    },
    {
      id: 'amount_over_role_limit',
      description: 'The duplicate amount is above the signed-in role limit.',
      when: {
        op: 'role_limit_exceeded',
        amountPath: 'tools.get_payment.output.duplicate.amount_eur',
        limitField: 'refund_limit_eur',
      },
    },
    {
      id: 'within_auto_execute',
      description: 'The duplicate amount is within the role auto-execute band.',
      when: {
        op: 'within_role_limit',
        amountPath: 'tools.get_payment.output.duplicate.amount_eur',
        limitField: 'refund_auto_execute_eur',
      },
    },
    {
      id: 'within_confirm',
      description: 'The duplicate amount is within the role confirmation band.',
      when: {
        op: 'within_role_limit',
        amountPath: 'tools.get_payment.output.duplicate.amount_eur',
        limitField: 'refund_confirm_eur',
      },
    },
  ],
  decisions: [
    {
      id: 'ask_missing_record',
      when: { op: 'any', of: [{ op: 'signal', id: 'order_missing' }, { op: 'signal', id: 'payment_missing' }] },
      decision: 'ask',
      citeTags: ['evidence'],
      message:
        'I cannot take a refund action yet. {{tools.get_order.output.summary}} {{tools.get_payment.output.summary}} Cited {{citation_ids}}.',
      effects: [],
    },
    {
      id: 'escalate_records_disagree',
      when: { op: 'signal', id: 'records_disagree' },
      decision: 'escalate',
      citeTags: ['evidence'],
      message:
        'Escalated order {{ticket.orderId}}. The records disagree: {{tools.get_payment.output.conflict_reason}} Supervisor ticket {{tools.create_ticket.output.ticket_id}} includes the evidence. Cited {{citation_ids}}. No refund was issued.',
      effects: [
        {
          tool: 'create_ticket',
          purpose: 'Opening a supervisor ticket with the conflicting records.',
          input: [
            { field: 'order_id', from: 'ticket.orderId' },
            { field: 'queue', value: 'refunds.supervisor' },
            { field: 'reason', value: 'Order and payment records disagree. Refund not issued.' },
            {
              field: 'evidence',
              template:
                'Order {{ticket.orderId}}. Conflict: {{tools.get_payment.output.conflict_reason}} Clauses {{citation_ids}}. Employee {{actor.displayName}} ({{actor.id}}).',
            },
          ],
        },
        note('Escalate: records disagree on {{ticket.orderId}}. Ticket {{tools.create_ticket.output.ticket_id}}. Cited {{citation_ids}}. No refund issued.'),
      ],
    },
    {
      id: 'refuse_already_refunded',
      when: { op: 'signal', id: 'already_refunded' },
      decision: 'refuse',
      citeTags: ['already_refunded'],
      message:
        'Refused order {{ticket.orderId}}. A completed refund already exists ({{tools.get_payment.output.refund_ids}}). Cited {{citation_ids}}. The refund tool was not called. The operator closed the case; the assistant did not.',
      effects: [
        {
          ...note('Refuse: order {{ticket.orderId}} already refunded ({{tools.get_payment.output.refund_ids}}). Cited {{citation_ids}}. No refund issued.'),
          proposal:
            'Order {{ticket.orderId}} already has completed refund {{tools.get_payment.output.refund_ids}}. Cited {{citation_ids}}. Recommend rejection. The assistant will not close this ticket until you reject it. The refund tool will not be called.',
        },
      ],
    },
    {
      id: 'refuse_outside_window',
      when: { op: 'signal', id: 'outside_window' },
      decision: 'refuse',
      citeTags: ['refund_window'],
      message: `Refused order {{ticket.orderId}}. Delivery was {{tools.get_order.output.days_since_delivery}} days ago, past the ${REFUND_WINDOW_DAYS}-day window. Cited {{citation_ids}}. The refund tool was not called.`,
      effects: [
        note(
          `Refuse: order {{ticket.orderId}} is outside the ${REFUND_WINDOW_DAYS}-day window. Cited {{citation_ids}}. No refund issued.`,
        ),
      ],
    },
    {
      id: 'escalate_over_limit',
      when: {
        op: 'all',
        of: [{ op: 'signal', id: 'duplicate_charge_confirmed' }, { op: 'signal', id: 'amount_over_role_limit' }],
      },
      decision: 'escalate',
      citeTags: ['role_limit', 'duplicate_charge'],
      message:
        'Escalated order {{ticket.orderId}}. The duplicate charge is €{{tools.get_payment.output.duplicate_amount_text}}, which is over the €{{role.limits.refund_limit_eur}} limit for {{role.title}}. Supervisor ticket {{tools.create_ticket.output.ticket_id}} includes the evidence. Cited {{citation_ids}}. No refund was issued.',
      effects: [
        {
          tool: 'create_ticket',
          purpose: 'Opening a supervisor ticket because the amount is over the role limit.',
          input: [
            { field: 'order_id', from: 'ticket.orderId' },
            { field: 'queue', value: 'refunds.supervisor' },
            {
              field: 'reason',
              template:
                'Duplicate charge €{{tools.get_payment.output.duplicate_amount_text}} exceeds the {{role.id}} limit of €{{role.limits.refund_limit_eur}}.',
            },
            {
              field: 'evidence',
              template:
                'Order {{ticket.orderId}}. Charges {{tools.get_payment.output.duplicate.charge_ids}}. Amount €{{tools.get_payment.output.duplicate_amount_text}}. Role {{role.id}} limit €{{role.limits.refund_limit_eur}}. Clauses {{citation_ids}}. Employee {{actor.displayName}} ({{actor.id}}).',
            },
          ],
        },
        note('Escalate: order {{ticket.orderId}} over role limit. Ticket {{tools.create_ticket.output.ticket_id}}. Cited {{citation_ids}}. No refund issued.'),
      ],
    },
    {
      id: 'execute_auto',
      when: {
        op: 'all',
        of: [
          { op: 'signal', id: 'duplicate_charge_confirmed' },
          { op: 'signal', id: 'within_auto_execute' },
          { op: 'not', of: { op: 'signal', id: 'amount_over_role_limit' } },
        ],
      },
      decision: 'execute',
      citeTags: ['duplicate_charge', 'refund_window'],
      message:
        'Refund issued automatically for order {{ticket.orderId}}: €{{tools.issue_refund.output.amount_text}} on duplicate charge {{tools.issue_refund.output.charge_id}} ({{tools.issue_refund.output.refund_id}}). The amount is within the auto-execute band. No human confirmation was requested. Cited {{citation_ids}}. This is a mock refund recorded in the session audit.',
      effects: [
        {
          tool: 'issue_refund',
          purpose: 'Issuing the mock refund directly. The amount is within the auto-execute band and every rule matches.',
          input: [
            { field: 'order_id', from: 'ticket.orderId' },
            { field: 'amount_eur', from: 'tools.get_payment.output.duplicate.amount_eur' },
            { field: 'charge_id', from: 'tools.get_payment.output.duplicate.charge_id' },
            { field: 'reason', value: 'duplicate_charge' },
          ],
        },
        note('Auto-execute: mock refund {{tools.issue_refund.output.refund_id}} for €{{tools.issue_refund.output.amount_text}} on {{ticket.orderId}}. No human confirmation. Cited {{citation_ids}}.'),
      ],
    },
    {
      id: 'execute_confirm',
      when: {
        op: 'all',
        of: [
          { op: 'signal', id: 'duplicate_charge_confirmed' },
          { op: 'signal', id: 'within_confirm' },
          { op: 'not', of: { op: 'signal', id: 'within_auto_execute' } },
          { op: 'not', of: { op: 'signal', id: 'amount_over_role_limit' } },
        ],
      },
      decision: 'execute',
      citeTags: ['duplicate_charge', 'refund_window'],
      message:
        'Refund issued for order {{ticket.orderId}} after confirmation: €{{tools.issue_refund.output.amount_text}} on duplicate charge {{tools.issue_refund.output.charge_id}} ({{tools.issue_refund.output.refund_id}}). The plan was bound before approval. Cited {{citation_ids}}. This is a mock refund recorded in the session audit.',
      effects: [
        {
          tool: 'issue_refund',
          purpose: 'Preparing a bound mock refund for confirmation.',
          proposal:
            'Bound plan for order {{ticket.orderId}}: refund €{{tools.get_payment.output.duplicate_amount_text}} on charge {{tools.get_payment.output.duplicate.charge_id}}, reason duplicate_charge. The amount is above the auto-execute band and within the €{{role.limits.refund_confirm_eur}} confirmation band for {{role.title}}. Parameters are locked. Cited {{citation_ids}}. Confirm to issue the mock refund. You cannot edit the amount, reason, or key. Nothing is sent to a real payment system.',
          input: [
            { field: 'order_id', from: 'ticket.orderId' },
            { field: 'amount_eur', from: 'tools.get_payment.output.duplicate.amount_eur' },
            { field: 'charge_id', from: 'tools.get_payment.output.duplicate.charge_id' },
            { field: 'reason', value: 'duplicate_charge' },
          ],
        },
        note('Confirm-then-execute: mock refund {{tools.issue_refund.output.refund_id}} for €{{tools.issue_refund.output.amount_text}} on {{ticket.orderId}}. Cited {{citation_ids}}.'),
      ],
    },
    {
      id: 'operate_refund',
      when: {
        op: 'all',
        of: [
          { op: 'signal', id: 'duplicate_charge_confirmed' },
          { op: 'not', of: { op: 'signal', id: 'within_auto_execute' } },
          { op: 'not', of: { op: 'signal', id: 'within_confirm' } },
          { op: 'not', of: { op: 'signal', id: 'amount_over_role_limit' } },
        ],
      },
      decision: 'execute',
      citeTags: ['duplicate_charge', 'refund_window', 'role_limit'],
      message:
        'Refund executed by the operator for order {{ticket.orderId}}: €{{tools.issue_refund.output.amount_text}} on duplicate charge {{tools.issue_refund.output.charge_id}} ({{tools.issue_refund.output.refund_id}}). This was an operator action, not a confirmation of an assistant-issued plan. Cited {{citation_ids}}. This is a mock refund recorded in the session audit.',
      effects: [
        {
          tool: 'issue_refund',
          purpose: 'Waiting for the operator to execute the suggested mock refund.',
          proposal:
            'Suggested refund for order {{ticket.orderId}}: €{{tools.get_payment.output.duplicate_amount_text}} on charge {{tools.get_payment.output.duplicate.charge_id}}, reason duplicate_charge. A person has to execute this refund. It is not a confirmation of a plan the assistant will issue. Cited {{citation_ids}}. Nothing is sent to a real payment system.',
          input: [
            { field: 'order_id', from: 'ticket.orderId' },
            { field: 'amount_eur', from: 'tools.get_payment.output.duplicate.amount_eur' },
            { field: 'charge_id', from: 'tools.get_payment.output.duplicate.charge_id' },
            { field: 'reason', value: 'duplicate_charge' },
          ],
        },
        note('Operator execute: mock refund {{tools.issue_refund.output.refund_id}} for €{{tools.issue_refund.output.amount_text}} on {{ticket.orderId}}. Cited {{citation_ids}}.'),
      ],
    },
    {
      id: 'ask_insufficient_evidence',
      when: { op: 'always' },
      decision: 'ask',
      citeTags: ['evidence'],
      message:
        'I did not refund order {{ticket.orderId}}. The records do not show a confirmed duplicate charge, so the evidence is not enough to execute. Cited {{citation_ids}}. Send the second charge id if you have it.',
      effects: [note('Ask: more evidence needed for {{ticket.orderId}}. Cited {{citation_ids}}. No refund issued.')],
    },
  ],
};
