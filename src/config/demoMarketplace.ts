import type { BusinessConfig } from '../core/types';

/**
 * V1 sample business. Roles and limits live here so a scenario pack can be
 * reused under another business without editing the agent loop.
 */
export const demoMarketplace: BusinessConfig = {
  id: 'demo.marketplace',
  version: '2026.11.30',
  displayName: 'Sample Marketplace',
  summary:
    'A fictional marketplace used to demonstrate internal order-exception handling. Shared roles and refund limits live in this business config.',
  disclaimer:
    'Synthetic demo business. Not a real company, not a live payment system, and not an official partnership.',
  roles: [
    {
      id: 'agent',
      title: 'Frontline agent',
      description: 'Handles order-exception tickets. May issue a mock refund up to €50.',
      limits: { refund_limit_eur: 50 },
      tools: '*',
    },
    {
      id: 'lead',
      title: 'Team lead',
      description: 'Reviews escalations. May issue a mock refund up to €500.',
      limits: { refund_limit_eur: 500 },
      tools: '*',
    },
  ],
  actors: [
    { id: 'emp.mara.chen', displayName: 'Mara Chen', roleId: 'agent' },
    { id: 'emp.jonas.keller', displayName: 'Jonas Keller', roleId: 'lead' },
  ],
};
