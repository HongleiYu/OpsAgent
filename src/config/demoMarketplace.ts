import type { BusinessConfig } from '../core/types';

/**
 * V1 sample business. Roles and limits live here so a scenario pack can be
 * reused under another business without editing the agent loop.
 */
export const demoMarketplace: BusinessConfig = {
  id: 'demo.marketplace',
  version: '2026.12.01',
  displayName: 'Sample Marketplace',
  summary:
    'A fictional marketplace used to demonstrate internal order-exception handling. Shared roles and refund limits live in this business config.',
  disclaimer:
    'Synthetic demo business. Not a real company, not a live payment system, and not an official partnership.',
  roles: [
    {
      id: 'agent',
      title: 'Frontline agent',
      description:
        'Handles order-exception tickets. Auto-executes a fully matching mock refund at or below €30, and confirms a bound plan above that up to €50.',
      limits: { refund_auto_execute_eur: 30, refund_confirm_eur: 50, refund_limit_eur: 50 },
      tools: '*',
    },
    {
      id: 'lead',
      title: 'Team lead',
      description: 'Operates escalated mock refunds up to €500. Operating is not a confirmation of a plan the assistant will issue.',
      limits: { refund_auto_execute_eur: 0, refund_confirm_eur: 0, refund_operate_eur: 500, refund_limit_eur: 500 },
      tools: '*',
    },
  ],
  actors: [
    { id: 'emp.li.min', displayName: '李敏', roleId: 'agent' },
    { id: 'emp.wang.lei', displayName: '王磊', roleId: 'lead' },
  ],
};
