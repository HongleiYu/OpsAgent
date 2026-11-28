import { describe, expect, it } from 'vitest';
import { authorize } from '../src/core/permissions';
import { createPolicyRetriever } from '../src/core/rag';
import { orderExceptionKnowledge } from '../src/scenarios/orderExceptions/knowledge';
import { demoMarketplace } from '../src/config/demoMarketplace';
import { orderExceptions } from '../src/scenarios/orderExceptions/pack';

describe('permissions', () => {
  const role = demoMarketplace.roles.find((item) => item.id === 'agent');
  if (!role) throw new Error('missing agent role');
  const limits = orderExceptions.parameterLimits;

  it('allows a refund at the role cap', () => {
    expect(
      authorize({
        role,
        toolName: 'issue_refund',
        input: { amount_eur: 50 },
        knownTools: ['issue_refund'],
        limits,
      }).allowed,
    ).toBe(true);
  });

  it('blocks a refund above the role cap before the tool runs', () => {
    const result = authorize({
      role,
      toolName: 'issue_refund',
      input: { amount_eur: 50.01 },
      knownTools: ['issue_refund'],
      limits,
    });
    expect(result.allowed).toBe(false);
  });

  it('blocks a tool the role is not granted', () => {
    const result = authorize({
      role: { ...role, tools: ['get_order'] },
      toolName: 'issue_refund',
      input: { amount_eur: 10 },
      knownTools: ['get_order', 'issue_refund'],
      limits,
    });
    expect(result.allowed).toBe(false);
  });
});

describe('policy retrieval', () => {
  const retriever = createPolicyRetriever(orderExceptionKnowledge);

  it('returns clauses for the requested tags in source order', async () => {
    const clauses = await retriever.retrieve({ tags: ['already_refunded', 'duplicate_charge'] });
    expect(clauses.map((clause) => clause.clauseId)).toEqual(['DUP-1', 'ONCE-1']);
  });

  it('ranks a text query when no tags are given', async () => {
    const clauses = await retriever.retrieve({ text: 'outside the delivery window' });
    expect(clauses[0]?.clauseId).toBe('WIN-1');
    expect(clauses[0]?.text.length).toBeGreaterThan(20);
  });
});
