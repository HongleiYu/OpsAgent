import type { EvalCaseResult } from '../eval/runSuite';
import { pick } from '../locales';
import { localizeCheck } from './evalText';
import { useI18n } from './i18n';
import { EXAMPLE_EVAL_ID } from './workbench';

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
  const passed = results.filter((item) => item.pass).length;
  const example = results.find((item) => item.evalCase.id === EXAMPLE_EVAL_ID) ?? null;
  let summary = m.eval.idle;
  if (status === 'running') summary = m.eval.running;
  else if (status === 'error') summary = m.eval.error;
  else if (status === 'done') summary = m.eval.summary.replace('{{passed}}', String(passed)).replace('{{total}}', String(results.length));
  const title = example?.evalCase.locales ? pick(example.evalCase.locales.title, locale) : m.eval.exampleTitle;
  const failed = example ? example.checks.filter((check) => !check.pass) : [];

  return (
    <article className="prose eval-page" data-testid="page-evaluation">
      <h1>{m.eval.title}</h1>
      <p className="lede">{m.eval.lede}</p>
      <p className="notice">{m.eval.synthetic}</p>

      <h2>{m.eval.standardsTitle}</h2>
      <ul>
        {m.eval.standards.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>

      <h2>{m.eval.splitsTitle}</h2>
      <dl className="stack">
        {m.eval.splits.map((row) => (
          <div key={row.name}>
            <dt>{row.name}</dt>
            <dd>{row.body}</dd>
          </div>
        ))}
      </dl>

      <h2>{m.eval.iterationTitle}</h2>
      <ol>
        {m.eval.iteration.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ol>

      <h2>{m.eval.exampleTitle}</h2>
      <p>{m.eval.exampleBody}</p>
      <div className="panel-bar">
        <p data-testid="eval-summary">{summary}</p>
        <button type="button" data-testid="rerun-evals" onClick={onRerun} disabled={status === 'running'}>
          {m.eval.rerun}
        </button>
      </div>
      {example ? (
        <article className={example.pass ? 'eval-row pass-row' : 'eval-row fail-row'} data-testid="eval-example" data-pass={example.pass ? 'true' : 'false'}>
          <header>
            <h3>{title}</h3>
            <p className={example.pass ? 'pass' : 'fail'}>{example.pass ? m.eval.pass : m.eval.fail}</p>
          </header>
          <dl>
            <div>
              <dt>{m.eval.role}</dt>
              <dd>{m.login.agent}</dd>
            </div>
            <div>
              <dt>{m.eval.expected}</dt>
              <dd>{m.decision.execute}</dd>
            </div>
            <div>
              <dt>{m.eval.actual}</dt>
              <dd data-decision={example.decision}>{example.decision === 'execute' ? m.decision.execute : example.decision}</dd>
            </div>
            <div>
              <dt>{m.checks.rule}</dt>
              <dd>
                <code>{example.ruleId ?? example.evalCase.expected.ruleId}</code>
              </dd>
            </div>
          </dl>
          <h3>{m.eval.assertions}</h3>
          <ul className="assertions">
            {example.checks.map((check) => {
              const localized = localizeCheck(check, m);
              return (
                <li key={check.name} className={check.pass ? 'ok' : 'bad'}>
                  {localized.name}
                </li>
              );
            })}
          </ul>
          {failed.length > 0 ? <p className="fail">{m.eval.fail}</p> : null}
        </article>
      ) : (
        <p data-testid="eval-example">{m.eval.examplePending}</p>
      )}
    </article>
  );
}
