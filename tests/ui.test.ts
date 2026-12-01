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
import { EvaluationPage } from '../src/ui/EvaluationPage';
import { formatDateTime, formatMoney } from '../src/ui/format';
import { DEMO_SCENES, scriptFor } from '../src/ui/guide';
import { presentGuide } from '../src/ui/presentGuide';
import { parseHash } from '../src/ui/router';
import { I18nProvider } from '../src/ui/i18n';
import { canAdvance, initialSession, reduceSession } from '../src/ui/session';
import { DEMO_BUSINESS_ID, DEMO_SCENARIO_ID, demoRegistry } from '../src/demo/catalog';
import type { EvalCaseResult } from '../src/eval/runSuite';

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

describe('scene selection', () => {
  it('keeps four scenes and leaves the other fixtures off the picker', () => {
    expect(DEMO_SCENES.map((scene) => [scene.orderId, scene.caseId])).toEqual([
      ['A10241', 'dup-36'],
      ['A10288', 'dup-128'],
      ['A10402', 'already-refunded'],
      ['A10770', 'insufficient'],
    ]);
    const sceneOrders = DEMO_SCENES.map((scene) => scene.orderId);
    expect(sceneOrders).not.toContain('A10555');
    expect(sceneOrders).not.toContain('A10293');
    expect(sceneOrders).not.toContain('A10310');
    const packOrders = demoCases.map((item) => item.ticket.orderId);
    expect(packOrders).toContain('A10555');
    expect(packOrders).toContain('A10241');
    for (const scene of DEMO_SCENES) {
      expect(demoCases.some((item) => item.id === scene.caseId)).toBe(true);
    }
    const over = scriptFor('overLimit');
    expect(over.some((step) => step.effect === 'switch-lead' && step.role === 'lead')).toBe(true);
    expect(over.filter((step) => step.id === 'intro')).toHaveLength(1);
  });

  it('resets the conversation and the run when the scene changes', async () => {
    const source = demoCases.find((item) => item.id === 'dup-36');
    if (!source) throw new Error('missing dup-36');
    const result = await runCase({
      registry: demoRegistry,
      businessId: DEMO_BUSINESS_ID,
      scenarioId: DEMO_SCENARIO_ID,
      roleId: 'agent',
      ticket: source.ticket,
      world: source.world,
      clock: frozenClock(AS_OF),
      sessionId: 'ui_dup36',
    });
    let state = reduceSession(initialSession(), { type: 'advance', stepId: 'lookup' });
    state = reduceSession(state, { type: 'finish', roleId: 'agent', result });
    expect(presentGuide(state, 'en').orderId).toBe('A10241');
    expect(presentGuide(state, 'en').trace.length).toBeGreaterThan(0);
    state = reduceSession(state, { type: 'selectScene', sceneId: 'alreadyRefunded' });
    const next = presentGuide(state, 'en');
    expect(next.orderId).toBe('A10402');
    expect(next.trace).toEqual([]);
    expect(next.audit).toEqual([]);
    expect(next.messages.map((message) => message.text).join(' ')).not.toContain('A10241');
    expect(next.purpose).toMatch(/refund tool/i);
    state = reduceSession(state, { type: 'selectScene', sceneId: 'not-a-scene' });
    expect(state.sceneId).toBe('alreadyRefunded');
  });
});

describe('guided steps', () => {
  it('reveals the safety sequence only as the operator takes each step', async () => {
    const source = demoCases.find((item) => item.id === 'dup-36');
    if (!source) throw new Error('missing dup-36');
    const result = await runCase({
      registry: demoRegistry,
      businessId: DEMO_BUSINESS_ID,
      scenarioId: DEMO_SCENARIO_ID,
      roleId: 'agent',
      ticket: source.ticket,
      world: source.world,
      clock: frozenClock(AS_OF),
      sessionId: 'ui_safety',
    });
    let state = reduceSession(initialSession(), { type: 'advance', stepId: 'lookup' });
    expect(state.agent.phase).toBe('running');
    state = reduceSession(state, { type: 'finish', roleId: 'agent', result });
    let view = presentGuide(state, 'en');
    expect(view.trace.map((row) => row.node)).toContain('lookup_order');
    expect(view.trace.map((row) => row.node)).not.toContain('precheck_refund');
    expect(view.trace.map((row) => row.node)).not.toContain('refund_duplicate');
    expect(view.messages.some((message) => message.role === 'user')).toBe(true);
    expect(view.prompt?.chips.map((chip) => chip.id)).toEqual(['policy']);

    state = reduceSession(state, { type: 'advance', stepId: 'policy' });
    state = reduceSession(state, { type: 'advance', stepId: 'preview' });
    view = presentGuide(state, 'en');
    expect(view.trace.map((row) => row.node)).toContain('precheck_refund');
    expect(view.trace.map((row) => row.node)).not.toContain('refund_duplicate');
    expect(view.audit.some((row) => row.kind === 'precheck')).toBe(true);
    expect(view.audit.some((row) => row.kind === 'recheck')).toBe(false);
    expect(view.messages.map((message) => message.text).join(' ')).toMatch(/safety sequence|Approve the preview/);
  });

  it('keeps A10288 as one scene that changes role only when the operator continues', async () => {
    const source = demoCases.find((item) => item.id === 'dup-128');
    if (!source) throw new Error('missing dup-128');
    const result = await runCase({
      registry: demoRegistry,
      businessId: DEMO_BUSINESS_ID,
      scenarioId: DEMO_SCENARIO_ID,
      roleId: 'agent',
      ticket: source.ticket,
      world: source.world,
      clock: frozenClock(AS_OF),
      sessionId: 'ui_128',
    });
    let state = reduceSession(initialSession(), { type: 'selectScene', sceneId: 'overLimit' });
    expect(presentGuide(state, 'en').purpose).toMatch(/not a real authorization/);
    expect(presentGuide(state, 'zh-CN').purpose).toMatch(/不是真实授权/);
    state = reduceSession(state, { type: 'advance', stepId: 'lookup' });
    state = reduceSession(state, { type: 'finish', roleId: 'agent', result });
    state = reduceSession(state, { type: 'advance', stepId: 'policy' });
    state = reduceSession(state, { type: 'advance', stepId: 'decide' });
    state = reduceSession(state, { type: 'advance', stepId: 'escalate' });
    let view = presentGuide(state, 'en');
    expect(view.orderId).toBe('A10288');
    expect(view.roleId).toBe('agent');
    expect(view.trace.map((row) => row.node)).toContain('ticket_limit');
    expect(view.trace.map((row) => row.node)).not.toContain('refund_duplicate');
    expect(result.calls.some((call) => call.tool === 'issue_refund')).toBe(false);
    state = reduceSession(state, { type: 'advance', stepId: 'switchLead' });
    view = presentGuide(state, 'en');
    expect(view.sceneId).toBe('overLimit');
    expect(view.orderId).toBe('A10288');
    expect(view.roleId).toBe('lead');
    expect(view.trace).toEqual([]);
    expect(state.agent.result?.decision).toBe('escalate');
    expect(state.lead.phase).toBe('idle');
    expect(canAdvance(state, 'leadLookup')).toBe(true);
    const leadView = presentGuide(state, 'zh-CN');
    expect(leadView.roleTitle).toBe('客服主管');
    expect(leadView.messages[0]?.text).toContain('Jonas Keller');
    expect(leadView.messages[0]?.text).toContain('客服主管');
    expect(leadView.messages[0]?.text).not.toContain('Mara Chen');
  });

  it('refuses an already-refunded order without calling the refund tool', async () => {
    const source = demoCases.find((item) => item.id === 'already-refunded');
    if (!source) throw new Error('missing already-refunded');
    const result = await runCase({
      registry: demoRegistry,
      businessId: DEMO_BUSINESS_ID,
      scenarioId: DEMO_SCENARIO_ID,
      roleId: 'agent',
      ticket: source.ticket,
      world: source.world,
      clock: frozenClock(AS_OF),
      sessionId: 'ui_refuse',
    });
    let state = reduceSession(initialSession(), { type: 'selectScene', sceneId: 'alreadyRefunded' });
    state = reduceSession(state, { type: 'advance', stepId: 'lookup' });
    state = reduceSession(state, { type: 'finish', roleId: 'agent', result });
    state = reduceSession(state, { type: 'advance', stepId: 'policy' });
    state = reduceSession(state, { type: 'advance', stepId: 'decide' });
    const view = presentGuide(state, 'en');
    expect(view.orderId).toBe('A10402');
    expect(result.decision).toBe('refuse');
    expect(result.calls.some((call) => call.tool === 'issue_refund')).toBe(false);
    expect(view.trace.map((row) => row.node)).not.toContain('refund_duplicate');
    expect(view.runs.agent.retrievedPolicies.map((clause) => clause.clauseId)).toContain('ONCE-1');
    expect(view.done).toBeTruthy();
  });

  it('asks for evidence and does not refund', async () => {
    const source = demoCases.find((item) => item.id === 'insufficient');
    if (!source) throw new Error('missing insufficient');
    const result = await runCase({
      registry: demoRegistry,
      businessId: DEMO_BUSINESS_ID,
      scenarioId: DEMO_SCENARIO_ID,
      roleId: 'agent',
      ticket: source.ticket,
      world: source.world,
      clock: frozenClock(AS_OF),
      sessionId: 'ui_ask',
    });
    let state = reduceSession(initialSession(), { type: 'selectScene', sceneId: 'insufficient' });
    state = reduceSession(state, { type: 'advance', stepId: 'lookup' });
    state = reduceSession(state, { type: 'finish', roleId: 'agent', result });
    state = reduceSession(state, { type: 'advance', stepId: 'policy' });
    state = reduceSession(state, { type: 'advance', stepId: 'decide' });
    state = reduceSession(state, { type: 'advance', stepId: 'reply', typed: 'ch_missing' });
    const view = presentGuide(state, 'en');
    expect(result.decision).toBe('ask');
    expect(result.calls.some((call) => call.tool === 'issue_refund')).toBe(false);
    expect(view.messages.map((message) => message.text).join(' ')).toContain('ch_missing');
    expect(view.messages.map((message) => message.text).join(' ')).toMatch(/no refund/i);
  });

  it('ignores tool events that arrive after the run was cleared', () => {
    const state = reduceSession(initialSession(), {
      type: 'tool',
      roleId: 'agent',
      record: {
        tool: 'get_order',
        input: { order_id: 'A00000' },
        idempotencyKey: 'stale',
        ok: true,
        elapsedMs: 0,
        confirmation: 'not_required',
        output: { order_id: 'A00000', found: false },
      },
    });
    expect(state.agent.tools).toEqual([]);
    expect(presentGuide(state, 'en').orderId).toBe('A10241');
  });
});

describe('localization', () => {
  it('uses the same keys and placeholders in English and Chinese', () => {
    const english = leaves(en);
    const chinese = leaves(zhCN);
    expect([...chinese.keys()].sort()).toEqual([...english.keys()].sort());
    const sameAllowed = new Set(['brand', 'mark', 'lang.en', 'lang.zh']);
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

  it('renders the chat and trace layout in English and Chinese', () => {
    const english = renderToStaticMarkup(createElement(App, { initialLocale: 'en', initialPage: 'demo' }));
    expect(english).toContain('data-testid="chat-panel"');
    expect(english).toContain('data-testid="trace-panel"');
    expect(english).toContain('data-layout="chat-trace"');
    expect(english).toContain('data-testid="scene-picker"');
    expect(english).toContain('Restart demo');
    expect(english).toContain('Simulation · Mock data');
    expect(english).toContain('data-testid="scene-withinLimit"');
    expect(english).toContain('data-testid="scene-overLimit"');
    expect(english).toContain('data-testid="scene-alreadyRefunded"');
    expect(english).toContain('data-testid="scene-insufficient"');
    expect(english).toContain('Look up the order');
    expect(english).toContain('irreversible-action safety sequence');
    expect(english).toContain('A10241');
    expect(english).toContain('A10288');
    expect(english).toContain('A10402');
    expect(english).toContain('A10770');
    expect(english).not.toContain('A10555');
    expect(english).not.toContain('data-testid="case-list"');
    expect(english).not.toContain('A00000');

    const chinese = renderToStaticMarkup(createElement(App, { initialLocale: 'zh-CN', initialPage: 'demo' }));
    expect(chinese).toContain('重新开始演示');
    expect(chinese).toContain('模拟 · 合成数据');
    expect(chinese).not.toContain('Restart demo');
    expect(chinese).not.toContain('Look up the order');
    expect(chinese).toContain('查询这笔订单');
    expect(chinese).toContain('不可逆动作的安全顺序');
    expect(chinese).toContain('订单 A10241 被扣了两次款');
    expect(chinese).not.toContain('A10555');
    expect(messagesFor('zh-CN').nav.demo).toBe('演示');
  });

  it('renders architecture as a diagram and flow, with later work as a note', () => {
    const english = renderToStaticMarkup(createElement(App, { initialLocale: 'en', initialPage: 'architecture' }));
    expect(english).toContain('Background and design philosophy');
    expect(english).toContain('data-testid="architecture-diagram"');
    expect(english).toContain('data-testid="flow-decision"');
    expect(english).toContain('data-testid="flow-safety"');
    expect(english).toContain('data-testid="tech-points"');
    expect(english).toContain('Versioned config overlay');
    expect(english).toContain('TypeScript state machine');
    expect(english).toContain('Retrieval versus structured rules');
    expect(english).toContain('Separated trace, audit, workflow, and conversation');
    expect(english).toContain('precheck_refund');
    expect(english).toContain('recheck_refund');
    expect(english).toContain('data-testid="later-note"');
    expect(english).toContain('LangGraph');
    expect(english).not.toContain('A10241');
    expect(english).not.toContain('A10555');

    const chinese = renderToStaticMarkup(createElement(App, { initialLocale: 'zh-CN', initialPage: 'architecture' }));
    expect(chinese).toContain('背景与设计原则');
    expect(chinese).toContain('预检');
    expect(chinese).toContain('precheck_refund');
    expect(chinese).toContain('recheck_refund');
    expect(chinese).toContain('LangGraph');
    expect(chinese).not.toContain('Background and design philosophy');
    expect(chinese).not.toContain('Order-exception state machine');
    expect(chinese).not.toContain('A10555');
  });

  it('explains evaluation without listing every case', () => {
    const extra = {
      id: 'refuse-agent-window',
      title: 'Frontline agent · A10555 outside window · refuse',
      description: 'Outside the window.',
      roleId: 'agent',
      ticket: { caseId: 'refuse-agent-window', orderId: 'A10555', message: 'refund' },
      world: {},
      expected: {
        decision: 'refuse' as const,
        ruleId: 'refuse_outside_window',
        successfulTools: [],
        absentTools: ['issue_refund'],
        citationClauseIds: [],
        confirmation: 'none' as const,
      },
      locales: {
        title: { en: 'Frontline agent · A10555 outside window · refuse', 'zh-CN': '一线客服 · A10555 超出窗口 · 拒绝' },
        description: { en: 'Outside the window.', 'zh-CN': '超出窗口。' },
      },
    };
    const sample = (id: string, roleId: string, decision: 'escalate' | 'execute'): EvalCaseResult => ({
      evalCase: {
        ...extra,
        id,
        roleId,
        title: id,
        expected: { ...extra.expected, decision },
        locales: {
          title: { en: `A10288 ${roleId}`, 'zh-CN': `A10288 ${roleId === 'lead' ? '主管' : '一线'}` },
          description: extra.locales.description,
        },
      },
      pass: true,
      checks: [],
      decision,
      sessionId: id,
    });
    const results = [
      sample('exec-lead-128', 'lead', 'execute'),
      sample('esc-agent-128', 'agent', 'escalate'),
      { evalCase: extra, pass: true, checks: [], decision: 'refuse' as const, sessionId: 'window' },
    ];
    const english = renderToStaticMarkup(
      createElement(I18nProvider, {
        locale: 'en',
        children: createElement(EvaluationPage, { status: 'done', results, onRerun: () => undefined }),
      }),
    );
    expect(english).toContain('data-testid="eval-standards"');
    expect(english).toContain('data-testid="eval-splits"');
    expect(english).toContain('data-testid="eval-loop"');
    expect(english).toContain('data-testid="eval-example"');
    expect(english).toContain('data-testid="eval-synthetic"');
    expect(english).toContain('A10288');
    expect(english).toContain('data-testid="eval-example-esc-agent-128"');
    expect(english).toContain('data-testid="eval-example-exec-lead-128"');
    expect(english).not.toContain('A10555');
    expect(english).not.toContain('A10050');
    expect(english).not.toContain('A10990');
    expect(english.match(/data-testid="eval-split"/g)?.length).toBe(4);
    expect(english).toContain('Mock result');

    const chinese = renderToStaticMarkup(createElement(App, { initialLocale: 'zh-CN', initialPage: 'evaluation' }));
    expect(chinese).toContain('评测标准');
    expect(chinese).toContain('数据划分');
    expect(chinese).toContain('用数据自动迭代');
    expect(chinese).toContain('A10288');
    expect(chinese).toContain('合成');
    expect(chinese).not.toContain('Evaluation standards');
    expect(chinese).not.toContain('A10555');
    expect(chinese).not.toContain('A10241');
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
