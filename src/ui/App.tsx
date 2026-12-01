import { useEffect, useReducer, useRef, useState } from 'react';
import { DEMO_BUSINESS_ID, DEMO_SCENARIO_ID, demoRegistry } from '../demo/catalog';
import { runCase } from '../core/runCase';
import { runEvalSuite, type EvalCaseResult } from '../eval/runSuite';
import { messagesFor, readStoredLocale, writeStoredLocale, type LocaleId } from '../locales';
import { ArchitecturePage } from './ArchitecturePage';
import { DemoScreen } from './DemoScreen';
import { EvaluationPage } from './EvaluationPage';
import { findStep, sceneById, type RoleSlot } from './guide';
import { I18nProvider } from './i18n';
import { matchAdvance } from './guide';
import { currentHash, pageHref, parseHash, type PageId } from './router';
import { canAdvance, initialSession, reduceSession, type SessionAction } from './session';

export function App(props: { initialLocale?: LocaleId; initialPage?: PageId }) {
  const initialLocale = props.initialLocale;
  const initialPage = props.initialPage;
  const [locale, setLocale] = useState<LocaleId>(initialLocale ?? readStoredLocale());
  const [page, setPage] = useState<PageId>(initialPage ?? parseHash(currentHash()));
  const [session, dispatch] = useReducer(
    (state: ReturnType<typeof initialSession>, action: SessionAction) => reduceSession(state, action),
    undefined,
    initialSession,
  );
  const [evalStatus, setEvalStatus] = useState<'idle' | 'running' | 'done' | 'error'>('idle');
  const [evalResults, setEvalResults] = useState<EvalCaseResult[]>([]);
  const [evalNonce, setEvalNonce] = useState(0);
  const runGen = useRef(0);
  const confirmRef = useRef<((value: 'approved' | 'rejected') => void) | null>(null);
  const m = messagesFor(locale);

  useEffect(() => {
    writeStoredLocale(locale);
    document.documentElement.lang = locale;
    const title = page === 'architecture' ? m.meta.architectureTitle : page === 'evaluation' ? m.meta.evaluationTitle : m.meta.demoTitle;
    document.title = title;
  }, [locale, page, m.meta.architectureTitle, m.meta.demoTitle, m.meta.evaluationTitle]);

  useEffect(() => {
    const onHash = () => setPage(parseHash(currentHash()));
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  useEffect(() => {
    if (page !== 'evaluation') return;
    let cancelled = false;
    setEvalStatus('running');
    void runEvalSuite(demoRegistry, DEMO_BUSINESS_ID, DEMO_SCENARIO_ID)
      .then((results) => {
        if (cancelled) return;
        setEvalResults(results);
        setEvalStatus('done');
      })
      .catch(() => {
        if (!cancelled) setEvalStatus('error');
      });
    return () => {
      cancelled = true;
    };
  }, [page, evalNonce]);

  function go(next: PageId) {
    setPage(next);
    const loc = (globalThis as { location?: { hash: string } }).location;
    if (loc) loc.hash = pageHref(next);
  }

  function abandon() {
    runGen.current += 1;
    const resolve = confirmRef.current;
    confirmRef.current = null;
    resolve?.('rejected');
  }

  async function execute(roleId: RoleSlot) {
    const scene = sceneById(session.sceneId);
    const selected = scene
      ? demoRegistry.getScenario(DEMO_BUSINESS_ID, DEMO_SCENARIO_ID).demoCases.find((item) => item.id === scene.caseId)
      : undefined;
    if (!selected) return;
    const gen = ++runGen.current;
    try {
      const result = await runCase({
        registry: demoRegistry,
        businessId: DEMO_BUSINESS_ID,
        scenarioId: DEMO_SCENARIO_ID,
        roleId,
        ticket: selected.ticket,
        world: selected.world,
        confirmation: {
          request(proposal) {
            return new Promise((resolve) => {
              if (runGen.current !== gen) {
                resolve('rejected');
                return;
              }
              confirmRef.current = resolve;
              dispatch({ type: 'proposal', roleId, proposal });
            });
          },
        },
        onEvent(event) {
          if (runGen.current !== gen) return;
          if (event.type === 'tool' && event.record) dispatch({ type: 'tool', roleId, record: event.record });
          if (event.type === 'audit' && event.event) dispatch({ type: 'audit', roleId, event: event.event });
          if (event.type === 'trace' && event.trace) dispatch({ type: 'trace', roleId, event: event.trace });
          if (event.type === 'workflow' && event.workflow) dispatch({ type: 'workflow', roleId, workflow: event.workflow });
        },
      });
      if (runGen.current !== gen) return;
      dispatch({ type: 'finish', roleId, result });
    } catch {
      if (runGen.current !== gen) return;
      dispatch({ type: 'fail', roleId });
    }
  }

  function answer(value: 'approved' | 'rejected') {
    const resolve = confirmRef.current;
    confirmRef.current = null;
    resolve?.(value);
  }

  function onAdvance(stepId: string, typed?: string) {
    const step = findStep(session.sceneId, stepId);
    if (!step || !canAdvance(session, stepId)) return;
    dispatch({ type: 'advance', stepId, typed });
    if (step.effect === 'approve') answer('approved');
    else if (step.effect === 'reject') answer('rejected');
    else if (step.effect === 'start') void execute(step.role);
  }

  function onType(text: string) {
    const current = findStep(session.sceneId, session.cursor);
    const options = (current?.next ?? [])
      .map((id) => findStep(session.sceneId, id))
      .filter((step): step is NonNullable<typeof step> => Boolean(step))
      .filter((step) => canAdvance(session, step.id));
    const matched = matchAdvance(text, options);
    if (!matched) {
      if (text.trim()) dispatch({ type: 'nudge' });
      return;
    }
    onAdvance(matched.id, text);
  }

  return (
    <I18nProvider locale={locale}>
      <div className="page">
        <header className="nav">
          <a className="brand" href={pageHref('demo')}>
            <span className="mark" aria-hidden="true">
              {m.mark}
            </span>
            <span className="brand-name">{m.brand}</span>
          </a>
          <nav aria-label={m.nav.label}>
            <a href={pageHref('demo')} aria-current={page === 'demo' ? 'page' : undefined} data-testid="nav-demo">
              {m.nav.demo}
            </a>
            <a href={pageHref('architecture')} aria-current={page === 'architecture' ? 'page' : undefined} data-testid="nav-architecture">
              {m.nav.architecture}
            </a>
            <a href={pageHref('evaluation')} aria-current={page === 'evaluation' ? 'page' : undefined} data-testid="nav-evaluation">
              {m.nav.evaluation}
            </a>
          </nav>
          <div className="nav-tools">
            <p className="status-mark" title={m.about.full}>
              {m.about.badge}
            </p>
            <div className="lang" role="group" aria-label={m.lang.label}>
              <button type="button" aria-pressed={locale === 'en'} data-testid="lang-en" onClick={() => setLocale('en')}>
                {m.lang.en}
              </button>
              <span aria-hidden="true">|</span>
              <button type="button" aria-pressed={locale === 'zh-CN'} data-testid="lang-zh" onClick={() => setLocale('zh-CN')}>
                {m.lang.zh}
              </button>
            </div>
            <button
              type="button"
              className="ghost"
              data-testid="restart"
              onClick={() => {
                abandon();
                dispatch({ type: 'restart' });
                go('demo');
              }}
            >
              {m.nav.restart}
            </button>
          </div>
        </header>
        <main>
          {page === 'demo' ? (
            <DemoScreen
              state={session}
              onSelectScene={(sceneId) => {
                abandon();
                dispatch({ type: 'selectScene', sceneId });
              }}
              onAdvance={onAdvance}
              onType={onType}
              onReset={() => {
                abandon();
                dispatch({ type: 'reset' });
              }}
            />
          ) : null}
          {page === 'architecture' ? <ArchitecturePage /> : null}
          {page === 'evaluation' ? (
            <EvaluationPage status={evalStatus} results={evalResults} onRerun={() => setEvalNonce((value) => value + 1)} />
          ) : null}
        </main>
        <footer className="site-footer">
          <p>{m.about.footer}</p>
          <details className="about">
            <summary>{m.about.title}</summary>
            <p>{m.about.body}</p>
          </details>
        </footer>
      </div>
    </I18nProvider>
  );
}
