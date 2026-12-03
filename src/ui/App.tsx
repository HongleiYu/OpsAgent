import { useEffect, useReducer, useRef, useState } from 'react';
import { rememberEvalRun, readEvalHistory, type EvalHistoryEntry } from '../eval/history';
import { runEvaluation, type EvaluationReport } from '../eval/report';
import { messagesFor, readStoredLocale, writeStoredLocale, type LocaleId } from '../locales';
import { ArchitecturePage } from './ArchitecturePage';
import { ConstraintBench } from './ConstraintBench';
import { EvaluationPage } from './EvaluationPage';
import { readPlannerMode } from './plannerMode';
import { I18nProvider } from './i18n';
import { currentHash, pageHref, parseHash, type PageId } from './router';
import { startTaskRun } from './runTasks';
import { Workbench } from './Workbench';
import { initialWorkbench, reduceWorkbench, TASK_ORDER, type LoginId, type OrderId, type TaskActionId, type TaskFilter } from './workbench';

export function App(props: { initialLocale?: LocaleId; initialPage?: PageId }) {
  const [locale, setLocale] = useState<LocaleId>(props.initialLocale ?? readStoredLocale());
  const [page, setPage] = useState<PageId>(props.initialPage ?? parseHash(currentHash()));
  const [workbench, dispatch] = useReducer(reduceWorkbench, undefined, initialWorkbench);
  const [evalStatus, setEvalStatus] = useState<'idle' | 'running' | 'done' | 'error'>('idle');
  const [evalReport, setEvalReport] = useState<EvaluationReport | null>(null);
  const [evalHistory, setEvalHistory] = useState<EvalHistoryEntry[]>(() => readEvalHistory());
  const [evalNonce, setEvalNonce] = useState(0);
  const plannerMode = readPlannerMode();
  const gen = useRef<Partial<Record<OrderId, number>>>({});
  const gates = useRef<Partial<Record<OrderId, (value: 'approved' | 'rejected') => void>>>({});
  const launchRef = useRef<(orderId: OrderId, kind: 'hydrate' | 'replay' | 'supplement') => void>(() => {});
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
    void runEvaluation()
      .then((report) => {
        if (cancelled) return;
        setEvalReport(report);
        setEvalStatus('done');
        const passed = report.results.filter((item) => item.pass).length;
        setEvalHistory(
          rememberEvalRun({
            at: report.at,
            runId: report.runId,
            datasetVersion: report.datasetVersion,
            configVersion: report.businesses.map((item) => `${item.id}@${item.version}`).join(','),
            scenarioVersion: `${report.scenario.id}@${report.scenario.version}`,
            plannerMode: report.plannerMode,
            passed,
            total: report.results.length,
          }),
        );
      })
      .catch(() => {
        if (!cancelled) setEvalStatus('error');
      });
    return () => {
      cancelled = true;
    };
  }, [page, evalNonce]);

  useEffect(() => {
    function launch(orderId: OrderId, kind: 'hydrate' | 'replay' | 'supplement') {
      const generation = (gen.current[orderId] ?? 0) + 1;
      gen.current[orderId] = generation;
      const pending = gates.current[orderId];
      delete gates.current[orderId];
      if (kind !== 'hydrate') pending?.('rejected');
      void startTaskRun({
        orderId,
        kind,
        generation,
        isCurrent: () => gen.current[orderId] === generation,
        dispatch,
        onGate(resolve) {
          gates.current[orderId] = resolve;
        },
      });
    }
    launchRef.current = launch;
    for (const orderId of TASK_ORDER) launch(orderId, 'hydrate');
    return () => {
      for (const orderId of TASK_ORDER) gen.current[orderId] = (gen.current[orderId] ?? 0) + 1;
      for (const resolve of Object.values(gates.current)) resolve?.('rejected');
      gates.current = {};
    };
  }, []);

  function onLogin(login: LoginId) {
    dispatch({ type: 'setLogin', login });
  }

  function onAction(orderId: OrderId, action: TaskActionId) {
    if (action === 'replay') {
      launchRef.current(orderId, 'replay');
      return;
    }
    if (action === 'supplement') {
      launchRef.current(orderId, 'supplement');
      return;
    }
    const resolve = gates.current[orderId];
    if (!resolve) return;
    delete gates.current[orderId];
    dispatch({ type: 'continue', orderId });
    resolve(action === 'decline' ? 'rejected' : 'approved');
  }

  return (
    <I18nProvider locale={locale}>
      <div className="page">
        <header className="nav">
          <a className="brand" href={pageHref('demo')} onClick={() => setPage('demo')}>
            <span className="mark" aria-hidden="true">
              {m.mark}
            </span>
            <span className="brand-name">{m.brand}</span>
          </a>
          <nav aria-label={m.nav.label}>
            <a href={pageHref('demo')} aria-current={page === 'demo' ? 'page' : undefined} data-testid="nav-demo" onClick={() => setPage('demo')}>
              {m.nav.demo}
            </a>
            <a
              href={pageHref('architecture')}
              aria-current={page === 'architecture' ? 'page' : undefined}
              data-testid="nav-architecture"
              onClick={() => setPage('architecture')}
            >
              {m.nav.architecture}
            </a>
            <a
              href={pageHref('evaluation')}
              aria-current={page === 'evaluation' ? 'page' : undefined}
              data-testid="nav-evaluation"
              onClick={() => setPage('evaluation')}
            >
              {m.nav.evaluation}
            </a>
          </nav>
          <div className="nav-tools">
            <p className="planner-pill" data-testid="planner-pill">
              {plannerMode === 'llm' ? m.planner.llm : m.planner.mock}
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
            <div className="login-switch" role="group" aria-label={m.login.label} data-testid="login-switch">
              <button type="button" aria-pressed={workbench.login === 'agent'} data-testid="login-agent" onClick={() => onLogin('agent')}>
                {m.login.agent}
              </button>
              <button type="button" aria-pressed={workbench.login === 'lead'} data-testid="login-lead" onClick={() => onLogin('lead')}>
                {m.login.lead}
              </button>
            </div>
          </div>
        </header>
        <main>
          <div hidden={page !== 'demo'} data-testid="workbench-root">
            <Workbench
              state={workbench}
              onOpen={(orderId) => dispatch({ type: 'open', orderId })}
              onClose={(orderId) => dispatch({ type: 'close', orderId })}
              onFilter={(filter: TaskFilter) => dispatch({ type: 'setFilter', filter })}
              onAction={onAction}
            />
            <ConstraintBench />
          </div>
          {page === 'architecture' ? <ArchitecturePage /> : null}
          {page === 'evaluation' ? (
            <EvaluationPage status={evalStatus} report={evalReport} history={evalHistory} onRerun={() => setEvalNonce((value) => value + 1)} />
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
