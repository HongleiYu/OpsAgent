import type { ScenarioPack } from '../../core/types';
import { demoCases, evalCases } from './cases';
import { extraEvalCases } from './extraCases';
import { orderExceptionKnowledge } from './knowledge';
import { orderExceptionWorkflow } from './machine';
import { orderExceptionProcess } from './process';
import { createOrderTools } from './tools';

export const orderExceptions: ScenarioPack = {
  id: 'order_exceptions',
  version: '2026.12.01',
  businessId: 'demo.marketplace',
  businessIds: ['demo.marketplace', 'demo.harbor'],
  workflow: orderExceptionWorkflow,
  title: 'Order exceptions',
  summary:
    'Duplicate charges, refund windows, role limits, and missing evidence. Tools, policy text, process rules, and eval cases for this scenario live in this pack.',
  process: orderExceptionProcess,
  knowledge: orderExceptionKnowledge,
  irreversible: ['issue_refund'],
  parameterLimits: [
    {
      tool: 'issue_refund',
      inputField: 'amount_eur',
      roleLimitField: 'refund_limit_eur',
    },
  ],
  createTools: createOrderTools,
  evalCases: [...evalCases, ...extraEvalCases],
  demoCases,
};
