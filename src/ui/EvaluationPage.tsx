import type { EvalCaseResult } from '../eval/runSuite';
import { fill, pick } from '../locales';
import { localizeCheck } from './evalText';
import { useI18n } from './i18n';

const EXAMPLE_ORDER = ['esc-agent-128', 'exec-lead-128'] as const;

function decisionLabel(kind: string, labels: Record<string, string>): string {
  return labels[kind] ?? kind;
}

export function EvaluationPage({
  status,
  results,
  onRerun,
}: {
  status: 'idle' | 'running' | 'done' | 'error';
  results: EvalCaseResult[];
  onRerun: () => void;
}) {
  const { locale, m } = useI18n();
  const labels: Record<string, string> = {
    execute: m.decision.execute,
    escalate: m.decision.escalate,
    refuse: m.decision.refuse,
    ask: m.decision.ask,
    cancelled: m.decision.cancelled,
  };
  const sample = EXAMPLE_ORDER.flatMap((id) => {
    const item = results.find((result) => result.evalCase.id === id);
    return item ? [item] : [];
  });
  const passed = sample.filter((item) => item.pass).length;
  let sampleStatus = m.eval.sampleIdle;
  if (status === 'running') sampleStatus = m.eval.running;
  else if (status === 'error') sampleStatus = m.eval.error;
  else if (status === 'done') sampleStatus = fill(m.eval.sampleSummary, { passed: String(passed), total: String(sample.length) });

  return (
    <article className="prose eval-page" data-testid="page-evaluation">
      <h1>{m.eval.title}</h1>
      <p className="lede">{m.eval.lede}</p>

      <section data-testid="eval-standards">
        <h2>{m.eval.standardsTitle}</h2>
        <p>{m.eval.standardsIntro}</p>
        <ul className="stack-list">
          {m.eval.standards.map((item) => (
            <li key={item.name}>
              <strong>{item.name}</strong> {item.body}
            </li>
          ))}
        </ul>
        <h3>{m.eval.criticalTitle}</h3>
        <ul>
          {m.eval.critical.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </section>

      <section data-testid="eval-splits">
        <h2>{m.eval.splitsTitle}</h2>
        <p>{m.eval.splitsIntro}</p>
        <div className="split-grid">
          {m.eval.splits.map((split) => (
            <article key={split.name} data-testid="eval-split">
              <h3>{split.name}</h3>
              <p>{split.use}</p>
              <p className="muted">{split.boundary}</p>
            </article>
          ))}
        </div>
      </section>

      <section data-testid="eval-loop">
        <h2>{m.eval.loopTitle}</h2>
        <p>{m.eval.loopIntro}</p>
        <ol className="flow">
          {m.eval.loop.map((step, index) => (
            <li key={step.name}>
              <span className="flow-index">{index + 1}</span>
              <strong>{step.name}</strong>
              <span>{step.body}</span>
            </li>
          ))}
        </ol>
      </section>

      <section data-testid="eval-example">
        <h2>{m.eval.exampleTitle}</h2>
        <p>{m.eval.exampleIntro}</p>
        <h3>{m.eval.specTitle}</h3>
        <p>{m.eval.specBody}</p>
        <h3>{m.eval.scoreTitle}</h3>
        <p>{m.eval.scoreBody}</p>
        <h3>{m.eval.failureTitle}</h3>
        <p>{m.eval.failureBody}</p>

        <div className="panel-bar">
          <p data-testid="eval-sample">{sampleStatus}</p>
          <button type="button" data-testid="rerun-evals" onClick={onRerun} disabled={status === 'running'}>
            {m.eval.rerun}
          </button>
        </div>
        <p data-testid="eval-synthetic">{m.eval.sampleNote}</p>
        <p>{m.eval.notListed}</p>
        <div className="example-rows">
          {sample.map((item) => {
            const title = item.evalCase.locales ? pick(item.evalCase.locales.title, locale) : item.evalCase.title;
            const failed = item.checks.filter((check) => !check.pass).map((check) => localizeCheck(check, m));
            const role = item.evalCase.roleId === 'lead' ? m.roles.lead : m.roles.agent;
            return (
              <article key={item.evalCase.id} className="eval-example" data-testid={`eval-example-${item.evalCase.id}`} data-pass={item.pass ? 'true' : 'false'}>
                <header>
                  <h3>{title}</h3>
                  <p className={item.pass ? 'pass' : 'fail'}>{item.pass ? m.eval.pass : m.eval.fail}</p>
                </header>
                <p>
                  {m.eval.role} {role}
                </p>
                <p>
                  {m.eval.expected} {decisionLabel(item.evalCase.expected.decision, labels)}
                  {' · '}
                  {m.eval.actual} {decisionLabel(item.decision, labels)}
                </p>
                {failed.length > 0 ? (
                  <ul className="fail-list">
                    {failed.map((check) => (
                      <li key={check.name}>
                        {check.name}: {check.detail}
                      </li>
                    ))}
                  </ul>
                ) : null}
              </article>
            );
          })}
        </div>
      </section>
    </article>
  );
}
