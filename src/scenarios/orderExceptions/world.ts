import { AS_OF } from './constants';

export interface OrderRecord {
  order_id: string;
  status: 'delivered' | 'cancelled' | 'refunded';
  total_eur: number;
  currency: 'EUR';
  delivered_at: string;
  buyer_ref: string;
  item_summary: string;
}

export interface ChargeRecord {
  charge_id: string;
  amount_eur: number;
  currency: 'EUR';
  status: 'captured' | 'failed';
  linked_order_id: string;
  captured_at: string;
}

export interface RefundRecord {
  refund_id: string;
  order_id: string;
  charge_id: string;
  amount_eur: number;
  status: 'completed';
  idempotency_key: string;
  created_at: string;
}

export interface PaymentRecord {
  order_id: string;
  charges: ChargeRecord[];
  refunds: RefundRecord[];
}

export interface CaseWorld {
  as_of: string;
  orders: OrderRecord[];
  payments: PaymentRecord[];
}

export interface WorldSpec {
  orderId: string;
  amountEur: number;
  deliveredAt: string;
  buyerRef: string;
  itemSummary: string;
  orderStatus?: OrderRecord['status'];
  /** When false, the order id is absent from both systems. */
  records?: 'present' | 'missing';
  shape?: 'duplicate' | 'single' | 'linked_elsewhere';
  /** Used when shape is linked_elsewhere. */
  foreignOrderId?: string;
  refunds?: RefundRecord[];
}

function charge(
  orderId: string,
  amountEur: number,
  index: number,
  linkedOrderId: string,
  capturedAt: string,
): ChargeRecord {
  return {
    charge_id: `ch_${orderId}_${index}`,
    amount_eur: amountEur,
    currency: 'EUR',
    status: 'captured',
    linked_order_id: linkedOrderId,
    captured_at: capturedAt,
  };
}

export function buildWorld(spec: WorldSpec): CaseWorld {
  if (spec.records === 'missing') {
    return { as_of: AS_OF, orders: [], payments: [] };
  }
  const capturedA = spec.deliveredAt.replace('T12:', 'T13:');
  const secondCaptured = spec.deliveredAt.replace('T12:00:00', 'T13:04:00');
  const shape = spec.shape ?? 'duplicate';
  const charges: ChargeRecord[] = [
    charge(spec.orderId, spec.amountEur, 1, spec.orderId, capturedA),
  ];
  if (shape === 'duplicate') {
    charges.push(charge(spec.orderId, spec.amountEur, 2, spec.orderId, secondCaptured));
  } else if (shape === 'linked_elsewhere') {
    charges.push(
      charge(spec.orderId, spec.amountEur, 2, spec.foreignOrderId ?? 'A-OTHER', secondCaptured),
    );
  }
  return {
    as_of: AS_OF,
    orders: [
      {
        order_id: spec.orderId,
        status: spec.orderStatus ?? 'delivered',
        total_eur: spec.amountEur,
        currency: 'EUR',
        delivered_at: spec.deliveredAt,
        buyer_ref: spec.buyerRef,
        item_summary: spec.itemSummary,
      },
    ],
    payments: [
      {
        order_id: spec.orderId,
        charges,
        refunds: spec.refunds ?? [],
      },
    ],
  };
}
