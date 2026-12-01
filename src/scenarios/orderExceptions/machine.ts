import type { WorkflowDefinition } from '../../core/types';
import { orderExceptionProcess } from './process';

const orderId = { field: 'order_id', from: 'ticket.orderId' } as const;

function refundChain(prefix: string, ruleId: string, mode: 'auto' | 'confirm' | 'operate'): WorkflowDefinition['nodes'] {
  const precheck = mode === 'confirm' ? 'precheck_refund' : `${prefix}_precheck`;
  const gate = mode === 'auto' ? `${prefix}_bind` : mode === 'confirm' ? 'confirm_refund' : `${prefix}_gate`;
  const recheck = mode === 'confirm' ? 'recheck_refund' : `${prefix}_recheck`;
  const refund = mode === 'confirm' ? 'refund_duplicate' : `${prefix}_refund`;
  const note = mode === 'confirm' ? 'note_execute' : `${prefix}_note`;
  return [
    {
      id: precheck,
      type: 'precheck',
      ruleId,
      tool: 'issue_refund',
      next: gate,
      onFail: 'final',
    },
    {
      id: gate,
      type: 'confirm',
      ruleId,
      tool: 'issue_refund',
      next: recheck,
      onReject: 'final',
      mode,
    },
    {
      id: recheck,
      type: 'recheck',
      ruleId,
      tool: 'issue_refund',
      next: refund,
      onFail: 'final',
      reads: [
        { tool: 'get_order', input: [orderId] },
        { tool: 'get_payment', input: [orderId] },
      ],
    },
    {
      id: refund,
      type: 'effect',
      ruleId,
      tool: 'issue_refund',
      next: note,
      phase: 'effect',
      safety: 'cleared',
    },
    {
      id: note,
      type: 'effect',
      ruleId,
      tool: 'add_note',
      next: 'final',
      phase: 'effect',
      safety: 'none',
    },
  ];
}

/**
 * Explicit order-exception state machine.
 * Rule ids still come from the process table; this graph only chooses which
 * allowed node runs next. Retrieval never picks the branch.
 */
export const orderExceptionWorkflow: WorkflowDefinition = {
  id: 'order_exceptions.flow',
  version: '2026.12.01',
  initial: 'lookup_order',
  nodes: [
    {
      id: 'lookup_order',
      type: 'tool',
      tool: 'get_order',
      purpose: 'Looking up the order on this ticket.',
      input: [orderId],
      next: 'lookup_payment',
      phase: 'investigate',
    },
    {
      id: 'lookup_payment',
      type: 'tool',
      tool: 'get_payment',
      purpose: 'Looking up payment records for that order.',
      input: [orderId],
      next: 'retrieve_policy',
      phase: 'investigate',
    },
    {
      id: 'retrieve_policy',
      type: 'retrieve',
      tags: orderExceptionProcess.retrievalTags,
      next: 'evaluate',
    },
    {
      id: 'evaluate',
      type: 'decide',
      branches: {
        ask_missing_record: 'final',
        escalate_records_disagree: 'ticket_disagree',
        refuse_already_refunded: 'reject_once',
        refuse_outside_window: 'note_refuse_window',
        escalate_over_limit: 'ticket_limit',
        execute_auto: 'auto_precheck',
        execute_confirm: 'precheck_refund',
        operate_refund: 'operate_precheck',
        ask_insufficient_evidence: 'note_ask',
      },
      fallback: 'final',
    },
    {
      id: 'ticket_disagree',
      type: 'effect',
      ruleId: 'escalate_records_disagree',
      tool: 'create_ticket',
      next: 'note_disagree',
      phase: 'effect',
      safety: 'none',
    },
    {
      id: 'note_disagree',
      type: 'effect',
      ruleId: 'escalate_records_disagree',
      tool: 'add_note',
      next: 'final',
      phase: 'effect',
      safety: 'none',
    },
    {
      id: 'reject_once',
      type: 'confirm',
      ruleId: 'refuse_already_refunded',
      tool: 'add_note',
      next: 'note_refuse_once',
      onReject: 'final',
      mode: 'reject',
    },
    {
      id: 'note_refuse_once',
      type: 'effect',
      ruleId: 'refuse_already_refunded',
      tool: 'add_note',
      next: 'final',
      phase: 'effect',
      safety: 'none',
    },
    {
      id: 'note_refuse_window',
      type: 'effect',
      ruleId: 'refuse_outside_window',
      tool: 'add_note',
      next: 'final',
      phase: 'effect',
      safety: 'none',
    },
    {
      id: 'ticket_limit',
      type: 'effect',
      ruleId: 'escalate_over_limit',
      tool: 'create_ticket',
      next: 'note_limit',
      phase: 'effect',
      safety: 'none',
    },
    {
      id: 'note_limit',
      type: 'effect',
      ruleId: 'escalate_over_limit',
      tool: 'add_note',
      next: 'final',
      phase: 'effect',
      safety: 'none',
    },
    ...refundChain('auto', 'execute_auto', 'auto'),
    ...refundChain('confirm', 'execute_confirm', 'confirm'),
    ...refundChain('operate', 'operate_refund', 'operate'),
    {
      id: 'note_ask',
      type: 'effect',
      ruleId: 'ask_insufficient_evidence',
      tool: 'add_note',
      next: 'final',
      phase: 'effect',
      safety: 'none',
    },
    { id: 'final', type: 'final' },
  ],
};
