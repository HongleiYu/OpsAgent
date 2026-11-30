import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { frozenClock } from '../src/core/clock';
import { runCase } from '../src/core/runCase';
import { en } from '../src/locales/en';
import { LOCALE_STORAGE_KEY, messagesFor, readStoredLocale } from '../src/locales';
import { zhCN } from '../src/locales/zh-CN';
import { demoCases, evalCases } from '../src/scenarios/orderExceptions/cases';
import { AS_OF } from '../src/scenarios/orderExceptions/constants';
import { orderExceptionKnowledge } from '../src/scenarios/orderExceptions/knowledge';
import { App } from '../src/ui/App';
import { formatDateTime, formatMoney } from '../src/ui/format';
import { presentSession } from '../src/ui/present';
import { parseHash } from '../src/ui/router';
import { GUIDED_STEPS, initialSession, reduceSession } from '../src/ui/session';
import { DEMO_BUSINESS_ID, DEMO_SCENARIO_ID, demoRegistry } from '../src/demo/catalog';

const caseIds = demoCases.map((item) => item.id);

function leaves(value: unknown, prefix = ''): Map<string, string> {
  const out = new Map<string, string>();
  if (typeof value === 'string') {
    out.set(prefix, value);
    return out;
  }
  if (Array.isArray(value)) {
    value.forEach((item, index) => {
      for (const [path, text] of leaves(item, `${prefix}.${index}`)) out.set(path, text);
    });
    return out;
  }
  if (value && typeof value === 'object') {
    for (const [key, child] of Object.entries(value)) {
      const next = prefix ? `${prefix}.${key}` : key;
      for (const [path, text] of leaves(child, next)) out.set(path, text);
    }
  }
  return out;
}

describe('guided demo', () => {
  it('maps the five steps onto existing cases and roles', () => {
    expect(GUIDED_STEPS.map((step) => [step.caseId, step.roleId])).toEqual([
      ['dup-36', 'agent'],
      ['dup-128', 'agent'],
      ['dup-128', 'lead'],
      ['already-refunded', 'agent'],
      [null, null],
    ]);
    const orderIds = demoCases.map((item) => item.ticket.orderId);
    expect(orderIds).toContain('A10241');
    expect(orderIds).toContain('A10288');
    expect(orderIds).toContain('A10402');
    expect(orderIds).toContain('A10555');
    expect(orderIds).toContain('A10770');
    expect(orderIds).not.toContain('A10293');
    expect(orderIds).not.toContain('A10310');
    for (const step of GUIDED_STEPS) {
      if (step.caseId) expect(caseIds).toContain(step.caseId);
    }
  });

  it('switches the case and role together and clears the previous run', () => {
    let state = reduceSession(initialSession(), { type: 'applyStep', step: GUIDED_STEPS[1] }, caseIds);
    expect(state.caseId).toBe('dup-128');
    expect(state.roleId).toBe('agent');
    expect(presentSession(state, 'en').orderId).toBe('A10288');
    state = reduceSession(state, { type: 'applyStep', step: GUIDED_STEPS[2] }, caseIds);
    const lead = presentSession(state, 'en');
    expect(lead.orderId).toBe('A10288');
    expect(lead.roleId).toBe('lead');
    expect(lead.refundLimitLabel).toMatch(/500/);
    expect(presentSession(state, 'zh-CN').roleTitle).toBe('客服主管');
    state = reduceSession(state, { type: 'applyStep', step: GUIDED_STEPS[3] }, caseIds);
    expect(presentSession(state, 'en').orderId).toBe('A10402');
    expect(presentSession(state, 'en').orderId).not.toBe('A10288');
  });
});

describe('selected case is the only case on screen', () => {
  it('drops another case from the workspace, trace, and audit', async () => {
    const result = await runCase({
      registry: demoRegistry,
      businessId: DEMO_BUSINESS_ID,
      scenarioId: DEMO_SCENARIO_ID,
      roleId: 'agent',
      ticket: demoCases[0].ticket,
      world: demoCases[0].world,
      clock: frozenClock(AS_OF),
      sessionId: 'ui_dup36',
    });
    let state = reduceSession(initialSession(), { type: 'start' }, caseIds);
    state = reduceSession(state, { type: 'finish', result }, caseIds);
    const english = presentSession(state, 'en');
    const chinese = presentSession(state, 'zh-CN');
    expect(english.orderId).toBe('A10241');
    expect(english.customerRequest).toContain('A10241');
    expect(english.audit.some((row) => row.kind === 'config_pinned')).toBe(true);
    expect(english.audit.some((row) => row.kind === 'precheck')).toBe(true);
    expect(english.audit.some((row) => row.kind === 'recheck')).toBe(true);
    expect(english.trace.some((row) => row.node === 'recheck_refund')).toBe(true);
    expect(chinese.policies.some((clause) => clause.clauseId === 'DUP-1')).toBe(true);
    expect(chinese.policies.map((clause) => clause.text).join(' ')).not.toContain('If two successful charges');
    expect(chinese.customerRequest).not.toContain('was charged twice');

    state = reduceSession(state, { type: 'selectCase', caseId: 'unknown-order' }, caseIds);
    const unknown = presentSession(state, 'en');
    expect(unknown.orderId).toBe('A00000');
    expect(unknown.audit).toEqual([]);
    expect(unknown.trace).toEqual([]);
    expect(unknown.policies).toEqual([]);

    state = reduceSession(state, { type: 'selectCase', caseId: 'dup-36' }, caseIds);
    const back = JSON.stringify(presentSession(state, 'en'));
    expect(back).toContain('A10241');
    expect(back).not.toContain('A00000');
  });

  it('ignores tool events that arrive after the run was cleared', () => {
    const state = reduceSession(
      initialSession(),
      {
        type: 'tool',
        record: {
          tool: 'get_order',
          input: { order_id: 'A00000' },
          idempotencyKey: 'stale',
          ok: true,
          elapsedMs: 0,
          confirmation: 'not_required',
          output: { order_id: 'A00000', found: false },
        },
      },
      caseIds,
    );
    expect(state.tools).toEqual([]);
    expect(presentSession(state, 'en').orderId).toBe('A10241');
  });
});

describe('localization', () => {
  it('uses the same keys and placeholders in English and Chinese', () => {
    const english = leaves(en);
    const chinese = leaves(zhCN);
    expect([...chinese.keys()].sort()).toEqual([...english.keys()].sort());
    const sameAllowed = new Set(['brand', 'mark', 'lang.en', 'lang.zh', 'architecture.example']);
    for (const [path, text] of english) {
      const placeholders = [...text.matchAll(/\{\{(\w+)\}\}/g)].map((match) => match[1]).sort();
      const other = [...(chinese.get(path) ?? '').matchAll(/\{\{(\w+)\}\}/g)].map((match) => match[1]).sort();
      expect(other, path).toEqual(placeholders);
      if (!sameAllowed.has(path)) expect(chinese.get(path), path).not.toBe(text);
    }
  });

  it('translates case, policy, and eval copy without changing the English source fields', () => {
    expect(demoCases.find((item) => item.id === 'dup-36')?.employeeMessage).toBe(
      'Order A10241 was charged twice; please refund the duplicate.',
    );
    for (const item of demoCases) {
      expect(item.locales.title.en).toBe(item.title);
      expect(item.locales.employeeMessage.en).toBe(item.employeeMessage);
      expect(item.locales.blurb['zh-CN']).toMatch(/[\u4e00-\u9fff]/);
      expect(item.locales.itemSummary['zh-CN']).toMatch(/[\u4e00-\u9fff]/);
    }
    for (const clause of orderExceptionKnowledge) {
      expect(clause.locales?.title.en).toBe(clause.title);
      expect(clause.locales?.text.en).toBe(clause.text);
      expect(clause.locales?.text['zh-CN']).toMatch(/[\u4e00-\u9fff]/);
      expect(clause.locales?.applies['zh-CN']).toMatch(/[\u4e00-\u9fff]/);
    }
    for (const item of evalCases) {
      expect(item.locales?.title.en).toBe(item.title);
      expect(item.locales?.description['zh-CN']).toMatch(/[\u4e00-\u9fff]/);
    }
  });

  it('formats money and dates with the active locale', () => {
    expect(formatMoney(36.5, 'en')).toMatch(/36\.50/);
    expect(formatMoney(50, 'zh-CN', 'whole')).not.toMatch(/\.00/);
    const english = formatDateTime('2026-11-20T12:00:00.000Z', 'en');
    const chinese = formatDateTime('2026-11-20T12:00:00.000Z', 'zh-CN');
    expect(english).toMatch(/2026/);
    expect(english).toMatch(/20/);
    expect(chinese).toMatch(/2026/);
    expect(chinese).toMatch(/20/);
    expect(chinese).not.toBe(english);
  });

  it('defaults to English and can restore a stored choice', () => {
    expect(readStoredLocale()).toBe('en');
    const memory = new Map<string, string>();
    const previous = globalThis.localStorage;
    globalThis.localStorage = {
      getItem: (key: string) => memory.get(key) ?? null,
      setItem: (key: string, value: string) => {
        memory.set(key, value);
      },
      removeItem: (key: string) => {
        memory.delete(key);
      },
      clear: () => memory.clear(),
      key: () => null,
      length: 0,
    } as Storage;
    globalThis.localStorage.setItem(LOCALE_STORAGE_KEY, 'zh-CN');
    expect(readStoredLocale()).toBe('zh-CN');
    globalThis.localStorage = previous;
  });

  it('renders the demo in English and Chinese from the dictionaries', () => {
    const english = renderToStaticMarkup(createElement(App, { initialLocale: 'en', initialPage: 'demo' }));
    const workspace = english.slice(english.indexOf('data-testid="workspace"'), english.indexOf('data-testid="inspector"'));
    expect(english).toContain('Run case');
    expect(english).toContain('Restart demo');
    expect(english).toContain('Simulation · Mock data');
    expect(workspace).toContain('A10241');
    expect(workspace).not.toContain('A00000');
    expect(english).toContain('data-case-id="already-refunded"');
    expect(english).toContain('data-role-id="lead"');

    const chinese = renderToStaticMarkup(createElement(App, { initialLocale: 'zh-CN', initialPage: 'demo' }));
    expect(chinese).toContain('运行案例');
    expect(chinese).toContain('重新开始演示');
    expect(chinese).toContain('模拟 · 合成数据');
    expect(chinese).not.toContain('Run case');
    expect(chinese).not.toContain('Restart demo');
    expect(chinese).toContain('订单 A10241 被扣了两次款');
    expect(messagesFor('zh-CN').nav.demo).toBe('演示');

    const architecture = renderToStaticMarkup(createElement(App, { initialLocale: 'zh-CN', initialPage: 'architecture' }));
    expect(architecture).toContain('预检');
    expect(architecture).toContain('precheck_refund');
    expect(architecture).toContain('recheck_refund');
    expect(architecture).not.toContain('Order-exception state machine');
    expect(architecture).toContain('LangGraph');
  });
});

describe('hash routes', () => {
  it('keeps the demo as the default and accepts the three pages', () => {
    expect(parseHash('')).toBe('demo');
    expect(parseHash('#/')).toBe('demo');
    expect(parseHash('#/demo')).toBe('demo');
    expect(parseHash('#/demos/order-exceptions')).toBe('demo');
    expect(parseHash('#/architecture')).toBe('architecture');
    expect(parseHash('#/evaluation')).toBe('evaluation');
    expect(parseHash('#/missing')).toBe('demo');
  });
});
