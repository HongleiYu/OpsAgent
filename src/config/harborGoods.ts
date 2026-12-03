import type { BusinessConfig } from '../core/types';

/**
 * Second fictional business. It reuses the order_exceptions pack with tighter
 * refund bands so the same case can take a different path. All figures are synthetic.
 */
export const harborGoods: BusinessConfig = {
  id: 'demo.harbor',
  version: '2026.12.03',
  displayName: 'Harbor Goods',
  summary:
    'A fictional outlet desk used to show that one scenario pack follows the business refund bands. Nothing here is a live shop.',
  disclaimer:
    'Synthetic demo business. Not a real company, not a live payment system, and not an official partnership.',
  roles: [
    {
      id: 'agent',
      title: 'Frontline agent',
      description:
        'Auto-executes a fully matching mock refund at or below €10, and confirms a bound plan above that up to €40.',
      limits: { refund_auto_execute_eur: 10, refund_confirm_eur: 40, refund_limit_eur: 40 },
      tools: '*',
    },
    {
      id: 'lead',
      title: 'Team lead',
      description: 'Operates escalated mock refunds up to €200. Operating is not a confirmation of a plan the assistant will issue.',
      limits: { refund_auto_execute_eur: 0, refund_confirm_eur: 0, refund_operate_eur: 200, refund_limit_eur: 200 },
      tools: '*',
    },
  ],
  actors: [
    { id: 'emp.li.min', displayName: '李敏', roleId: 'agent' },
    { id: 'emp.wang.lei', displayName: '王磊', roleId: 'lead' },
  ],
};
