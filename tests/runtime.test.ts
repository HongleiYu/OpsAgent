import { describe, expect, it } from 'vitest';
import type { Actor, ToolDefinition } from '../src/core/types';
import { createNativeToolAdapter } from '../src/core/runtime';
import { demoCases } from '../src/scenarios/orderExceptions/cases';
import { createOrderTools } from '../src/scenarios/orderExceptions/tools';
import { AS_OF } from '../src/scenarios/orderExceptions/constants';

const actor: Actor = { id: 'emp.mara.chen', displayName: 'Mara Chen', roleId: 'agent' };

function world(demoId: string) {
  const demo = demoCases.find((item) => item.id === demoId);
  if (!demo) throw new Error(demoId);
  return demo.world;
}

describe('tool runtime', () => {
  it('replays issue_refund for the same idempotency key inside the tool', async () => {
    const tools = createOrderTools(world('dup-36'));
    const paymentTool = tools.find((tool) => tool.name === 'get_payment');
    const refundTool = tools.find((tool) => tool.name === 'issue_refund');
    if (!paymentTool || !refundTool) throw new Error('tools missing');
    const ctx = { idempotencyKey: 'refund-once', actor, now: AS_OF, signal: new AbortController().signal };
    const payment = (await paymentTool.execute({ order_id: 'A10241' }, ctx)) as {
      duplicate: { charge_id: string; amount_eur: number };
    };
    const input = {
      order_id: 'A10241',
      amount_eur: payment.duplicate.amount_eur,
      charge_id: payment.duplicate.charge_id,
      reason: 'duplicate_charge',
    };
    const first = (await refundTool.execute(input, ctx)) as { refund_id: string; replayed: boolean };
    const second = (await refundTool.execute(input, ctx)) as { refund_id: string; replayed: boolean };
    expect(first.replayed).toBe(false);
    expect(second.replayed).toBe(true);
    expect(second.refund_id).toBe(first.refund_id);
  });

  it('replays a successful call from the adapter cache', async () => {
    const adapter = createNativeToolAdapter(createOrderTools(world('dup-36')));
    const lookup = await adapter.call({
      tool: 'get_payment',
      input: { order_id: 'A10241' },
      idempotencyKey: 'pay',
      timeoutMs: 1000,
      actor,
      now: AS_OF,
    });
    const output = lookup.output as { duplicate: { charge_id: string; amount_eur: number } };
    const input = {
      order_id: 'A10241',
      amount_eur: output.duplicate.amount_eur,
      charge_id: output.duplicate.charge_id,
      reason: 'duplicate_charge',
    };
    const request = { tool: 'issue_refund', input, idempotencyKey: 'refund-cache', timeoutMs: 1000, actor, now: AS_OF };
    const first = await adapter.call(request);
    const second = await adapter.call(request);
    expect((first.output as { refund_id: string }).refund_id).toBe((second.output as { refund_id: string }).refund_id);
    expect((second.output as { replayed: boolean }).replayed).toBe(true);
  });

  it('returns a timeout error when a tool exceeds its budget', async () => {
    const slow: ToolDefinition = {
      name: 'slow',
      description: 'Slow tool',
      timeoutMs: 20,
      irreversible: false,
      execute() {
        return new Promise((resolve) => {
          setTimeout(() => resolve({ summary: 'late' }), 200);
        });
      },
    };
    const adapter = createNativeToolAdapter([slow]);
    const result = await adapter.call({
      tool: 'slow',
      input: {},
      idempotencyKey: 'slow-1',
      timeoutMs: 20,
      actor,
      now: AS_OF,
    });
    expect(result.ok).toBe(false);
    expect(result.error?.code).toBe('TIMEOUT');
  });
});
