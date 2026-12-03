import type { Actor } from '../core/types';

/** Shared employees. `displayName` stays the engine record; `locales` is what the UI shows. */
export const liMin: Actor = {
  id: 'emp.li.min',
  displayName: '李敏',
  roleId: 'agent',
  locales: { displayName: { en: 'Li Min', 'zh-CN': '李敏' } },
};

export const wangLei: Actor = {
  id: 'emp.wang.lei',
  displayName: '王磊',
  roleId: 'lead',
  locales: { displayName: { en: 'Wang Lei', 'zh-CN': '王磊' } },
};

export const demoActors: readonly Actor[] = [liMin, wangLei];
