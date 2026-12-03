import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { demoMarketplace } from '../src/config/demoMarketplace';
import { harborGoods } from '../src/config/harborGoods';
import { frozenClock } from '../src/core/clock';
import { autoApprove } from '../src/core/confirmation';
import { runCase } from '../src/core/runCase';
import { DEMO_SCENARIO_ID, demoRegistry, HARBOR_BUSINESS_ID } from '../src/demo/catalog';
import { en } from '../src/locales/en';
import { LOCALE_STORAGE_KEY, messagesFor, readStoredLocale } from '../src/locales';
import { zhCN } from '../src/locales/zh-CN';
import { demoCases } from '../src/scenarios/orderExceptions/cases';
import { orderExceptions } from '../src/scenarios/orderExceptions/pack';
import { orderExceptionKnowledge } from '../src/scenarios/orderExceptions/knowledge';
import { AS_OF } from '../src/scenarios/orderExceptions/constants';
import { App } from '../src/ui/App';
import { formatDateTime, formatMoney } from '../src/ui/format';
import { I18nProvider } from '../src/ui/i18n';
import { localizePersonNames, localizeVisible } from '../src/ui/personNames';
import { parseHash } from '../src/ui/router';
import { Workbench } from '../src/ui/Workbench';
import { initialWorkbench, presentTask, reduceWorkbench, visibleTasks } from '../src/ui/workbench';

const HAN = /[\u4e00-\u9fff]/;

function assertNoHan(text: string, label: string) {
  expect(text, label).not.toMatch(HAN);
}

/** Policy clauses keep a Chinese translation bag. Person names are not stored there. */
function withoutTranslationBags(value: unknown): unknown {
  if (Array.isArray(value)) return value.map((item) => withoutTranslationBags(item));
  if (!value || typeof value !== 'object') return value;
  const next: Record<string, unknown> = {};
  for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
    if (key === 'locales') continue;
    next[key] = withoutTranslationBags(child);
  }
  return next;
}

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

describe('my tasks', () => {
  it('lands on five tasks with their characteristic statuses for the frontline login', () => {
    const state = initialWorkbench();
    expect(visibleTasks(state).map((task) => [task.orderId, task.status, task.outcome])).toEqual([
      ['A10241', 'completed', 'auto'],
      ['A10315', 'awaiting_confirmation', null],
      ['A10288', 'awaiting_action', null],
      ['A10402', 'awaiting_action', null],
      ['A10770', 'waiting_customer', null],
    ]);
    const lead = reduceWorkbench(state, { type: 'setLogin', login: 'lead' });
    expect(visibleTasks(lead).map((task) => task.orderId)).toEqual(['A10288']);
    expect(presentTask(lead.tasks.A10288, 'lead', 'en', en).actions).toContain('execute');
    expect(presentTask(lead.tasks.A10288, 'lead', 'en', en).actions).not.toContain('confirm');
    expect(presentTask(state.tasks.A10288, 'agent', 'en', en).escalated).toBe(true);
    expect(presentTask(state.tasks.A10288, 'agent', 'en', en).actions).not.toContain('execute');
    expect(presentTask(state.tasks.A10315, 'agent', 'zh-CN', zhCN).prompt).toContain('确认');
    expect(presentTask(state.tasks.A10402, 'agent', 'en', en).actions).toContain('reject');
    expect(presentTask(state.tasks.A10770, 'agent', 'en', en).actions).toContain('supplement');
    const orderIds = demoCases.map((item) => item.ticket.orderId);
    expect(orderIds).toEqual(expect.arrayContaining(['A10241', 'A10315', 'A10288', 'A10402', 'A10770']));
  });

  it('keeps an open task when the page data is unchanged and closes it for the other login', () => {
    let state = reduceWorkbench(initialWorkbench(), { type: 'open', orderId: 'A10315' });
    expect(state.tasks.A10315.open).toBe(true);
    state = reduceWorkbench(state, { type: 'setFilter', filter: 'awaiting_confirmation' });
    expect(state.tasks.A10315.open).toBe(true);
    expect(visibleTasks(state).map((task) => task.orderId)).toEqual(['A10315']);
    state = reduceWorkbench(state, { type: 'setLogin', login: 'lead' });
    expect(state.tasks.A10315.open).toBe(false);
    expect(state.tasks.A10315.status).toBe('awaiting_confirmation');
  });
});

describe('localization', () => {
  it('uses the same keys and placeholders in English and Chinese', () => {
    const english = leaves(en);
    const chinese = leaves(zhCN);
    expect([...chinese.keys()].sort()).toEqual([...english.keys()].sort());
    const sameAllowed = new Set(['brand', 'mark', 'lang.en', 'lang.zh', 'workbench.bot']);
    for (const [path, text] of english) {
      const placeholders = [...text.matchAll(/\{\{(\w+)\}\}/g)].map((match) => match[1]).sort();
      const other = [...(chinese.get(path) ?? '').matchAll(/\{\{(\w+)\}\}/g)].map((match) => match[1]).sort();
      expect(other, path).toEqual(placeholders);
      if (!sameAllowed.has(path)) expect(chinese.get(path), path).not.toBe(text);
    }
  });

  it('translates case, policy, and eval copy without changing the English source fields', () => {
    expect(demoCases.find((item) => item.id === 'dup-36')?.employeeMessage).toBe(
      'I was charged twice for order A10241. Please refund the duplicate.',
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
    for (const item of orderExceptions.evalCases) {
      expect(item.locales?.title.en).toBe(item.title);
      expect(item.locales?.description['zh-CN']).toMatch(/[\u4e00-\u9fff]/);
    }
  });

  it('formats money and dates with the active locale', () => {
    expect(formatMoney(24, 'en')).toMatch(/24\.00/);
    expect(formatMoney(50, 'zh-CN', 'whole')).not.toMatch(/\.00/);
    const english = formatDateTime('2026-11-20T12:00:00.000Z', 'en');
    const chinese = formatDateTime('2026-11-20T12:00:00.000Z', 'zh-CN');
    expect(english).toMatch(/2026/);
    expect(chinese).toMatch(/2026/);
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

  it('renders the workbench in English and Chinese from the dictionaries', () => {
    const english = renderToStaticMarkup(createElement(App, { initialLocale: 'en', initialPage: 'demo' }));
    expect(english).toContain('My tasks');
    expect(english).toContain('data-testid="login-agent"');
    expect(english).toContain('Li Min · Frontline agent');
    expect(english).toContain('Wang Lei · Team lead');
    expect(english).toContain('中文');
    expect(english.replaceAll('中文', '')).not.toMatch(HAN);
    expect(english).toContain('data-testid="task-A10241"');
    expect(english).toContain('data-testid="task-A10315"');
    expect(english).toContain('data-testid="task-A10288"');
    expect(english).toContain('data-testid="filter-awaiting_confirmation"');
    expect(english).toContain('Awaiting confirmation');
    expect(english).not.toContain('Run case');
    expect(english).not.toContain('data-testid="task-dialog"');

    const chinese = renderToStaticMarkup(createElement(App, { initialLocale: 'zh-CN', initialPage: 'demo' }));
    expect(chinese).toContain('我的任务');
    expect(chinese).toContain('李敏 · 一线客服');
    expect(chinese).toContain('王磊 · 组长');
    expect(chinese).toContain('待确认');
    expect(chinese).toContain('待用户补充');
    expect(chinese).not.toContain('My tasks');
    expect(messagesFor('zh-CN').nav.demo).toBe('演示');

    const opened = reduceWorkbench(initialWorkbench(), { type: 'open', orderId: 'A10315' });
    const dialog = renderToStaticMarkup(
      createElement(I18nProvider, {
        locale: 'en',
        children: createElement(Workbench, {
          state: opened,
          onOpen: () => undefined,
          onClose: () => undefined,
          onFilter: () => undefined,
          onAction: () => undefined,
        }),
      }),
    );
    const chat = dialog.slice(dialog.indexOf('data-testid="task-chat"'), dialog.indexOf('data-testid="task-logic"'));
    expect(dialog).toContain('data-testid="task-dialog"');
    expect(dialog).toContain('data-testid="confirm-plan"');
    expect(chat).toContain('data-author="customer"');
    expect(chat).toContain('data-author="bot"');
    expect(dialog).toContain('Confirm the bound refund plan');

    const architecture = renderToStaticMarkup(createElement(App, { initialLocale: 'zh-CN', initialPage: 'architecture' }));
    expect(architecture).toContain('data-testid="workbench-root"');
    expect(architecture).toContain('hidden');
    const archArticle = architecture.slice(architecture.indexOf('data-testid="page-architecture"'), architecture.indexOf('site-footer'));
    expect(archArticle).toContain('data-testid="architecture-lede"');
    expect(archArticle).toContain('data-testid="architecture-overview"');
    expect(archArticle).toContain('data-testid="diagram-overview"');
    expect(archArticle).toContain('data-testid="architecture-highlights"');
    expect(archArticle).toContain('data-testid="highlight-1"');
    expect(archArticle).toContain('data-testid="highlight-5"');
    expect(archArticle).toContain('data-testid="architecture-case"');
    expect(archArticle).toContain('data-testid="diagram-a10288"');
    expect(archArticle.match(/<svg/g)?.length).toBe(2);
    expect(archArticle).toContain('<rect');
    expect(archArticle).toContain('marker-end');
    expect(archArticle).toContain('data-node="retriever"');
    expect(archArticle).toContain('data-node="rules"');
    expect(archArticle).toContain('data-node="safety"');
    expect(archArticle).toContain('data-node="outcome"');
    expect(archArticle).toContain('整体架构');
    expect(archArticle).toContain('核心技术要点');
    expect(archArticle).toContain('政策检索');
    expect(archArticle).toContain('工具适配器');
    expect(archArticle).toContain('A10288');
    expect(archArticle).toContain('操作完成');
    expect(archArticle).toContain('duplicate_charge');
    expect(archArticle).toContain('issue_refund');
    expect(archArticle).toContain('ToolAdapter');
    expect(archArticle).not.toContain('<pre');
    expect(archArticle).not.toContain('LangGraph');
    expect(archArticle).not.toContain('precheck_refund');
    expect(archArticle).not.toContain('lookup_order');
    expect(archArticle).not.toContain('Order-exception state machine');

    const architectureEn = renderToStaticMarkup(createElement(App, { initialLocale: 'en', initialPage: 'architecture' }));
    const enArticle = architectureEn.slice(architectureEn.indexOf('data-testid="page-architecture"'), architectureEn.indexOf('site-footer'));
    expect(enArticle.match(/<svg/g)?.length).toBe(2);
    expect(enArticle).toContain('Overall architecture');
    expect(enArticle).toContain('Core technical highlights');
    expect(enArticle).toContain('Policy retriever');
    expect(enArticle).toContain('First match wins');
    expect(enArticle).toContain('Tool adapter');
    expect(enArticle).toContain('Native in this demo');
    expect(enArticle).toContain('No Confirm button');
    expect(enArticle).toContain('Outcome · operated');
    expect(enArticle).toContain('src/core/llmPlanner.ts');
    expect(enArticle).not.toContain('操作完成');
    expect(enArticle).not.toContain('整体架构');
    expect(enArticle).not.toContain('<pre');
    const evaluation = renderToStaticMarkup(createElement(App, { initialLocale: 'en', initialPage: 'evaluation' }));
    const article = evaluation.slice(evaluation.indexOf('data-testid="page-evaluation"'), evaluation.indexOf('site-footer'));
    expect(article).toContain('Evaluation Lab');
    expect(article).toContain('Offline synthetic evaluation, not live performance.');
    expect(article).toContain('data-testid="run-evaluation"');
    expect(article).toContain('not established yet');
    expect(article).not.toContain('Holdout');
    const evaluationZh = renderToStaticMarkup(createElement(App, { initialLocale: 'zh-CN', initialPage: 'evaluation' }));
    const zhArticle = evaluationZh.slice(evaluationZh.indexOf('data-testid="page-evaluation"'), evaluationZh.indexOf('site-footer'));
    expect(zhArticle).toContain('评测实验室');
    expect(evaluationZh).toContain('李敏 · 一线客服');
    expect(evaluationZh).toContain('王磊 · 组长');
    expect(enArticle).toContain('Li Min');
    expect(enArticle).toContain('Wang Lei');
    expect(enArticle).toContain('Frontline agent');
    expect(enArticle).toContain('Team lead');
    expect(enArticle).not.toMatch(HAN);
    expect(chinese).not.toContain('Li Min');
    expect(chinese).not.toContain('Wang Lei');
  });

  it('keeps Han out of English UI copy except the Chinese language name', () => {
    for (const [path, text] of leaves(en)) {
      if (path === 'lang.zh') {
        expect(text).toBe('中文');
        continue;
      }
      assertNoHan(text, path);
    }
    const names = [
      ['emp.li.min', 'Li Min', '李敏'],
      ['emp.wang.lei', 'Wang Lei', '王磊'],
    ];
    for (const business of [demoMarketplace, harborGoods]) {
      assertNoHan(business.displayName, business.id);
      assertNoHan(business.summary, `${business.id} summary`);
      assertNoHan(business.disclaimer, `${business.id} disclaimer`);
      for (const role of business.roles) {
        assertNoHan(role.title, `${business.id} ${role.id} title`);
        assertNoHan(role.description, `${business.id} ${role.id} description`);
      }
      expect(business.actors.map((actor) => [actor.id, actor.locales?.displayName.en, actor.locales?.displayName['zh-CN']])).toEqual(names);
      for (const actor of business.actors) assertNoHan(actor.locales?.displayName.en ?? '', actor.id);
    }
    for (const item of demoCases) {
      assertNoHan(item.title, item.id);
      assertNoHan(item.blurb, item.id);
      assertNoHan(item.employeeMessage, item.id);
      assertNoHan(item.locales.title.en, `${item.id} title`);
      assertNoHan(item.locales.blurb.en, `${item.id} blurb`);
      assertNoHan(item.locales.employeeMessage.en, `${item.id} message`);
      assertNoHan(item.locales.itemSummary.en, `${item.id} item`);
    }
    for (const item of orderExceptions.evalCases) {
      assertNoHan(item.title, item.id);
      assertNoHan(item.description, item.id);
      assertNoHan(item.ticket.message, `${item.id} ticket`);
      if (item.locales) {
        assertNoHan(item.locales.title.en, `${item.id} locale title`);
        assertNoHan(item.locales.description.en, `${item.id} locale description`);
      }
    }
    for (const clause of orderExceptionKnowledge) {
      assertNoHan(clause.title, clause.clauseId);
      assertNoHan(clause.text, clause.clauseId);
      if (clause.locales) {
        assertNoHan(clause.locales.title.en, `${clause.clauseId} title`);
        assertNoHan(clause.locales.text.en, `${clause.clauseId} text`);
        assertNoHan(clause.locales.applies.en, `${clause.clauseId} applies`);
      }
    }
    for (const page of ['demo', 'architecture', 'evaluation'] as const) {
      const html = renderToStaticMarkup(createElement(App, { initialLocale: 'en', initialPage: page }));
      expect(html, page).toContain('中文');
      expect(html.replaceAll('中文', ''), page).not.toMatch(HAN);
    }
  });

  it('projects employee names onto the active language without changing ids', async () => {
    expect(localizePersonNames('李敏 confirmed and 王磊 executed', 'en')).toBe('Li Min confirmed and Wang Lei executed');
    expect(localizePersonNames('Li Min confirmed and Wang Lei executed', 'zh-CN')).toBe('李敏 confirmed and 王磊 executed');
    const source = demoCases.find((item) => item.id === 'dup-128');
    if (!source) throw new Error('missing dup-128');
    const lead = await runCase({
      registry: demoRegistry,
      businessId: HARBOR_BUSINESS_ID,
      scenarioId: DEMO_SCENARIO_ID,
      roleId: 'lead',
      ticket: source.ticket,
      world: source.world,
      clock: frozenClock(AS_OF),
      sessionId: 'locale_names',
      plannerMode: 'mock',
      confirmation: autoApprove,
    });
    expect(lead.actor.id).toBe('emp.wang.lei');
    expect(lead.actor.displayName).toBe('王磊');
    const english = localizeVisible(lead, 'en');
    const chinese = localizeVisible(lead, 'zh-CN');
    expect(english.actor).toEqual({ id: 'emp.wang.lei', displayName: 'Wang Lei', roleId: 'lead' });
    expect(chinese.actor).toEqual({ id: 'emp.wang.lei', displayName: '王磊', roleId: 'lead' });
    const visibleEnglish = JSON.stringify(withoutTranslationBags(english.audit));
    const visibleChinese = JSON.stringify(withoutTranslationBags(chinese.audit));
    expect(visibleEnglish).toContain('Wang Lei');
    expect(visibleEnglish).toContain('emp.wang.lei');
    expect(visibleEnglish).not.toContain('李敏');
    expect(visibleEnglish).not.toContain('王磊');
    expect(visibleEnglish).not.toMatch(HAN);
    expect(visibleChinese).toContain('王磊');
    expect(visibleChinese).not.toContain('Wang Lei');
    expect(visibleChinese).not.toContain('Li Min');
    expect(lead.actor.displayName).toBe('王磊');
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
