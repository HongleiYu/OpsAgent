import { daysBetween, eur } from './constants';
import { ToolFailure } from '../../core/runtime';
import type { ToolDefinition } from '../../core/types';
import type { CaseWorld, ChargeRecord, PaymentRecord, RefundRecord } from './world';

interface NoteRecord {
  note_id: string;
  order_id: string;
  text: string;
  created_at: string;
  author_id: string;
}

interface TicketRecord {
  ticket_id: string;
  order_id: string | null;
  queue: string;
  reason: string;
  evidence: string;
  created_at: string;
  opened_by: string;
}

interface Session {
  asOf: string;
  orders: CaseWorld['orders'];
  payments: PaymentRecord[];
  notes: NoteRecord[];
  tickets: TicketRecord[];
  seq: number;
}

interface DuplicateView {
  confirmed: boolean;
  amount_eur: number | null;
  charge_id: string | null;
  charge_ids: string | null;
}

interface PaymentView {
  found: boolean;
  order_id: string | null;
  summary: string;
  consistency: 'ok' | 'conflict' | 'incomplete';
  conflict_reason: string | null;
  already_refunded: boolean;
  refund_ids: string;
  duplicate: DuplicateView;
  duplicate_amount_text: string;
  charges: Array<{
    charge_id: string;
    amount_eur: number;
    currency: 'EUR';
    status: ChargeRecord['status'];
    linked_order_id: string;
    captured_at: string;
  }>;
}

function assertWorld(world: unknown): CaseWorld {
  if (!world || typeof world !== 'object' || !('orders' in world) || !('payments' in world)) {
    throw new Error('order_exceptions tools require a case world.');
  }
  return world as CaseWorld;
}

function nextId(session: Session, prefix: string): string {
  session.seq += 1;
  return `${prefix}_${session.seq}`;
}

function emptyDuplicate(): DuplicateView {
  return { confirmed: false, amount_eur: null, charge_id: null, charge_ids: null };
}

function analyzePayment(session: Session, orderId: string | null): PaymentView {
  if (!orderId) {
    return {
      found: false,
      order_id: null,
      summary: 'No order id was provided, so there is no payment to look up.',
      consistency: 'incomplete',
      conflict_reason: null,
      already_refunded: false,
      refund_ids: '',
      duplicate: emptyDuplicate(),
      duplicate_amount_text: '',
      charges: [],
    };
  }
  const payment = session.payments.find((item) => item.order_id === orderId);
  if (!payment) {
    return {
      found: false,
      order_id: orderId,
      summary: `No payment record for order ${orderId}.`,
      consistency: 'incomplete',
      conflict_reason: null,
      already_refunded: false,
      refund_ids: '',
      duplicate: emptyDuplicate(),
      duplicate_amount_text: '',
      charges: [],
    };
  }

  const completed = payment.refunds.filter((refund) => refund.status === 'completed');
  const already = completed.length > 0;
  const refundedChargeIds = new Set(completed.map((refund) => refund.charge_id));
  const captured = payment.charges.filter((charge) => charge.status === 'captured');
  const foreign = captured.filter((charge) => charge.linked_order_id !== orderId);
  const order = session.orders.find((item) => item.order_id === orderId);

  let consistency: PaymentView['consistency'] = 'ok';
  let conflictReason: string | null = null;
  if (foreign.length > 0) {
    const other = foreign[0];
    consistency = 'conflict';
    conflictReason = `Charge ${other.charge_id} (${eur(other.amount_eur)}) is linked to order ${other.linked_order_id}, not ${orderId}.`;
  } else if (order?.status === 'refunded' && !already) {
    consistency = 'conflict';
    conflictReason = `Order ${orderId} is marked refunded but the payment has no completed refund.`;
  }

  const duplicate = emptyDuplicate();
  if (!already && consistency === 'ok') {
    const groups = new Map<string, ChargeRecord[]>();
    for (const charge of captured) {
      if (charge.linked_order_id !== orderId || refundedChargeIds.has(charge.charge_id)) continue;
      const key = `${charge.amount_eur.toFixed(2)}:${charge.currency}`;
      const list = groups.get(key) ?? [];
      list.push(charge);
      groups.set(key, list);
    }
    for (const group of groups.values()) {
      if (group.length < 2) continue;
      const sorted = [...group].sort((a, b) => a.captured_at.localeCompare(b.captured_at));
      const later = sorted[sorted.length - 1];
      duplicate.confirmed = true;
      duplicate.amount_eur = later.amount_eur;
      duplicate.charge_id = later.charge_id;
      duplicate.charge_ids = sorted.map((charge) => charge.charge_id).join(', ');
      break;
    }
  }

  let summary: string;
  if (consistency === 'conflict') {
    summary = `Payment for ${orderId} conflicts with the order. ${conflictReason}`;
  } else if (already) {
    summary = `Payment for ${orderId} already includes completed refund ${completed.map((refund) => refund.refund_id).join(', ')}.`;
  } else if (duplicate.confirmed && duplicate.amount_eur !== null) {
    summary = `Two captured charges for ${orderId}: ${duplicate.charge_ids} at ${eur(duplicate.amount_eur)} each. Neither has been refunded.`;
  } else {
    const local = captured.filter((charge) => charge.linked_order_id === orderId);
    summary =
      local.length === 1
        ? `Payment for ${orderId} has a single captured charge of ${eur(local[0].amount_eur)}. There is no duplicate.`
        : `Payment for ${orderId} does not show a confirmed duplicate charge.`;
  }

  return {
    found: true,
    order_id: orderId,
    summary,
    consistency,
    conflict_reason: conflictReason,
    already_refunded: already,
    refund_ids: completed.map((refund) => refund.refund_id).join(', '),
    duplicate,
    duplicate_amount_text: duplicate.amount_eur === null ? '' : duplicate.amount_eur.toFixed(2),
    charges: payment.charges.map((charge) => ({
      charge_id: charge.charge_id,
      amount_eur: charge.amount_eur,
      currency: charge.currency,
      status: charge.status,
      linked_order_id: charge.linked_order_id,
      captured_at: charge.captured_at,
    })),
  };
}

function orderOutput(session: Session, orderId: string | null) {
  if (!orderId) {
    return {
      found: false,
      summary: 'No order id was provided.',
      order_id: null,
      status: null,
      total_eur: null,
      currency: null,
      delivered_at: null,
      days_since_delivery: null,
      buyer_ref: null,
      item_summary: null,
    };
  }
  const order = session.orders.find((item) => item.order_id === orderId);
  if (!order) {
    return {
      found: false,
      summary: `No order record for ${orderId}.`,
      order_id: orderId,
      status: null,
      total_eur: null,
      currency: null,
      delivered_at: null,
      days_since_delivery: null,
      buyer_ref: null,
      item_summary: null,
    };
  }
  const days = daysBetween(session.asOf, order.delivered_at);
  return {
    found: true,
    summary: `Order ${order.order_id} is ${order.status}, total ${eur(order.total_eur)}, delivered ${days} days before the case clock, buyer ${order.buyer_ref}. Item: ${order.item_summary}.`,
    order_id: order.order_id,
    status: order.status,
    total_eur: order.total_eur,
    currency: order.currency,
    delivered_at: order.delivered_at,
    days_since_delivery: days,
    buyer_ref: order.buyer_ref,
    item_summary: order.item_summary,
  };
}

function requireString(input: Record<string, unknown>, field: string): string | null {
  const value = input[field];
  if (typeof value !== 'string' || value.length === 0) {
    return `${field} must be a non-empty string.`;
  }
  return null;
}

function findRefundByKey(session: Session, key: string): RefundRecord | undefined {
  for (const payment of session.payments) {
    const found = payment.refunds.find((refund) => refund.idempotency_key === key);
    if (found) return found;
  }
  return undefined;
}

function completedRefundCount(session: Session, orderId: string): number {
  const payment = session.payments.find((item) => item.order_id === orderId);
  return payment?.refunds.filter((refund) => refund.status === 'completed').length ?? 0;
}

export function createOrderTools(world: unknown): ToolDefinition[] {
  const source = assertWorld(world);
  const session: Session = {
    asOf: source.as_of,
    orders: structuredClone(source.orders),
    payments: structuredClone(source.payments),
    notes: [],
    tickets: [],
    seq: 1000,
  };
  const fault = source.fault;
  let paymentReads = 0;
  let uncertainArmed = fault === 'uncertain_result';

  return [
    {
      name: 'get_order',
      description: 'Read the mock order record for an order id.',
      timeoutMs: 1000,
      irreversible: false,
      execute(input) {
        const orderId = typeof input.order_id === 'string' && input.order_id.length > 0 ? input.order_id : null;
        return orderOutput(session, orderId);
      },
    },
    {
      name: 'get_payment',
      description: 'Read mock charges and refunds for an order id.',
      timeoutMs: 1000,
      irreversible: false,
      execute(input) {
        paymentReads += 1;
        const orderId = typeof input.order_id === 'string' && input.order_id.length > 0 ? input.order_id : null;
        if (fault === 'query_timeout' && paymentReads === 1) {
          throw new ToolFailure('TIMEOUT', `Payment lookup for ${orderId ?? 'unknown order'} timed out.`, true);
        }
        if (fault === 'state_change_after_confirm' && paymentReads >= 2 && orderId) {
          const payment = session.payments.find((item) => item.order_id === orderId);
          if (payment && !payment.refunds.some((refund) => refund.status === 'completed')) {
            payment.refunds.push({
              refund_id: 'rfnd_fault_state',
              order_id: orderId,
              charge_id: `ch_${orderId}_2`,
              amount_eur: payment.charges[0]?.amount_eur ?? 0,
              status: 'completed',
              idempotency_key: 'fault:state-change',
              created_at: session.asOf,
            });
          }
        }
        return analyzePayment(session, orderId);
      },
    },
    {
      name: 'add_note',
      description: 'Append an internal note on an order. Does not refund anything.',
      timeoutMs: 1000,
      irreversible: false,
      validate(input) {
        return requireString(input, 'order_id') ?? requireString(input, 'text');
      },
      execute(input, ctx) {
        const orderId = String(input.order_id);
        if (!session.orders.some((order) => order.order_id === orderId)) {
          throw new ToolFailure('NOT_FOUND', `Cannot add a note. No order record for ${orderId}.`, false);
        }
        const note: NoteRecord = {
          note_id: nextId(session, 'note'),
          order_id: orderId,
          text: String(input.text),
          created_at: ctx.now,
          author_id: ctx.actor.id,
        };
        session.notes.push(note);
        return {
          summary: `Note ${note.note_id} saved on order ${orderId}.`,
          ...note,
        };
      },
    },
    {
      name: 'create_ticket',
      description: 'Open a supervisor ticket with the evidence gathered so far.',
      timeoutMs: 1000,
      irreversible: false,
      validate(input) {
        return (
          requireString(input, 'queue') ??
          requireString(input, 'reason') ??
          requireString(input, 'evidence')
        );
      },
      execute(input, ctx) {
        const orderId = typeof input.order_id === 'string' ? input.order_id : null;
        const ticket: TicketRecord = {
          ticket_id: nextId(session, 'tkt'),
          order_id: orderId,
          queue: String(input.queue),
          reason: String(input.reason),
          evidence: String(input.evidence),
          created_at: ctx.now,
          opened_by: ctx.actor.id,
        };
        session.tickets.push(ticket);
        return {
          summary: `Supervisor ticket ${ticket.ticket_id} opened on queue ${ticket.queue}.`,
          ...ticket,
        };
      },
    },
    {
      name: 'issue_refund',
      description: 'Issue a mock refund for one confirmed duplicate charge. Irreversible.',
      timeoutMs: 1000,
      irreversible: true,
      validate(input) {
        const order = requireString(input, 'order_id');
        if (order) return order;
        const charge = requireString(input, 'charge_id');
        if (charge) return charge;
        const reason = requireString(input, 'reason');
        if (reason) return reason;
        if (typeof input.amount_eur !== 'number' || !Number.isFinite(input.amount_eur) || input.amount_eur <= 0) {
          return 'amount_eur must be a positive number.';
        }
        return null;
      },
      execute(input, ctx) {
        const existing = findRefundByKey(session, ctx.idempotencyKey);
        if (existing) {
          return {
            summary: `Mock refund ${existing.refund_id} was already issued for this request.`,
            refund_id: existing.refund_id,
            order_id: existing.order_id,
            charge_id: existing.charge_id,
            amount_eur: existing.amount_eur,
            amount_text: existing.amount_eur.toFixed(2),
            replayed: true,
            refund_count: completedRefundCount(session, existing.order_id),
          };
        }
        if (fault === 'tool_error') {
          throw new ToolFailure('INTERNAL', 'Injected tool error before any refund was written.', false);
        }
        const orderId = String(input.order_id);
        const amount = input.amount_eur;
        const chargeId = String(input.charge_id);
        if (typeof amount !== 'number') {
          throw new ToolFailure('VALIDATION', 'amount_eur must be a number.', false);
        }
        const view = analyzePayment(session, orderId);
        if (!view.found) {
          throw new ToolFailure('NOT_FOUND', `No payment record for order ${orderId}.`, false);
        }
        if (view.already_refunded) {
          throw new ToolFailure('CONFLICT', `Order ${orderId} already has a completed refund.`, false);
        }
        if (!view.duplicate.confirmed || view.duplicate.amount_eur === null || view.duplicate.charge_id === null) {
          throw new ToolFailure('CONFLICT', `No confirmed duplicate charge to refund on order ${orderId}.`, false);
        }
        if (view.duplicate.amount_eur !== amount || view.duplicate.charge_id !== chargeId) {
          throw new ToolFailure(
            'CONFLICT',
            `Refund request does not match the duplicate charge ${view.duplicate.charge_id} of ${eur(view.duplicate.amount_eur)}.`,
            false,
          );
        }
        const payment = session.payments.find((item) => item.order_id === orderId);
        if (!payment) {
          throw new ToolFailure('NOT_FOUND', `No payment record for order ${orderId}.`, false);
        }
        const refund: RefundRecord = {
          refund_id: nextId(session, 'rfnd'),
          order_id: orderId,
          charge_id: chargeId,
          amount_eur: amount,
          status: 'completed',
          idempotency_key: ctx.idempotencyKey,
          created_at: ctx.now,
        };
        payment.refunds.push(refund);
        if (uncertainArmed) {
          uncertainArmed = false;
          throw new ToolFailure('TIMEOUT', 'Refund was written but the response timed out.', true);
        }
        const refundCount = completedRefundCount(session, orderId);
        if (fault === 'duplicate_request') {
          const replay = findRefundByKey(session, ctx.idempotencyKey);
          return {
            summary: `Mock refund ${refund.refund_id} issued for ${eur(amount)} on charge ${chargeId}. A duplicate request returned the same refund.`,
            refund_id: refund.refund_id,
            order_id: orderId,
            charge_id: chargeId,
            amount_eur: amount,
            amount_text: amount.toFixed(2),
            reason: input.reason,
            replayed: false,
            duplicate_replayed: replay?.refund_id === refund.refund_id,
            refund_count: refundCount,
          };
        }
        return {
          summary: `Mock refund ${refund.refund_id} issued for ${eur(amount)} on charge ${chargeId}.`,
          refund_id: refund.refund_id,
          order_id: orderId,
          charge_id: chargeId,
          amount_eur: amount,
          amount_text: amount.toFixed(2),
          reason: input.reason,
          replayed: false,
          refund_count: refundCount,
        };
      },
    },
  ];
}
