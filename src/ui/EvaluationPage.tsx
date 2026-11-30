import type { EvalCaseResult } from '../eval/runSuite';
import { pick, type LocaleId } from '../locales';
import { localizeCheck } from './evalText';
import { useI18n } from './i18n';

function roleLabel(roleId: string, agent: string, lead: string): string {
  if (roleId === 'agent') return agent;
  if (roleId === 'lead') return lead;
  return roleId;
}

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
  const passed = results.filter((item) => item.pass).length;
  const labels: Record<string, string> = {
    execute: m.decision.execute,
    escalate: m.decision.escalate,
    refuse: m.decision.refuse,
    ask: m.decision.ask,
    cancelled: m.decision.cancelled,
  };
  let summary = m.eval.idle;
  if (status === 'running') summary = m.eval.running;
  else if (status === 'error') summary = m.eval.error;
  else if (status === 'done') summary = m.eval.summary.replace('{{passed}}', String(passed)).replace('{{total}}', String(results.length));

  return (
    <article className="prose eval-page" data-testid="page-evaluation">
      <h1>{m.eval.title}</h1>
      <p className="lede">{m.eval.lede}</p>
      <div className="panel-bar">
        <p data-testid="eval-summary">{summary}</p>
        <button type="button" data-testid="rerun-evals" onClick={onRerun} disabled={status === 'running'}>
          {m.eval.rerun}
        </button>
      </div>
      <div className="eval-list">
        {results.map((item) => (
          <EvalRow key={item.evalCase.id} item={item} locale={locale} labels={labels} roleAgent={m.roles.agent} roleLead={m.roles.lead} />
        ))}
      </div>
    </article>
  );
}

function EvalRow({
  item,
  locale,
  labels,
  roleAgent,
  roleLead,
}: {
  item: EvalCaseResult;
  locale: LocaleId;
  labels: Record<string, string>;
  roleAgent: string;
  roleLead: string;
}) {
  const { m } = useI18n();
  const title = item.evalCase.locales ? pick(item.evalCase.locales.title, locale) : item.evalCase.title;
  const description = item.evalCase.locales ? pick(item.evalCase.locales.description, locale) : item.evalCase.description;
  const failed = item.checks.filter((check) => !check.pass).map((check) => localizeCheck(check, m));
  return (
    <article className={item.pass ? 'eval-row pass-row' : 'eval-row fail-row'} data-testid={`eval-${item.evalCase.id}`} data-pass={item.pass ? 'true' : 'false'}>
      <header>
        <h2>{title}</h2>
        <p className={item.pass ? 'pass' : 'fail'}>{item.pass ? m.eval.pass : m.eval.fail}</p>
      </header>
      <p>{description}</p>
      <dl>
        <div>
          <dt>{m.eval.role}</dt>
          <dd>
            {roleLabel(item.evalCase.roleId, roleAgent, roleLead)} <code>{item.evalCase.roleId}</code>
          </dd>
        </div>
        <div>
          <dt>{m.eval.expected}</dt>
          <dd data-decision={item.evalCase.expected.decision}>{decisionLabel(item.evalCase.expected.decision, labels)}</dd>
        </div>
        <div>
          <dt>{m.eval.actual}</dt>
          <dd data-decision={item.decision}>{decisionLabel(item.decision, labels)}</dd>
        </div>
        <div>
          <dt>{m.checks.rule}</dt>
          <dd>
            <code>{item.evalCase.expected.ruleId}</code>
          </dd>
        </div>
      </dl>
      <h3>{m.eval.assertions}</h3>
      <ul className="assertions">
        {item.evalCase.expected.successfulTools.map((tool) => {
          const ok = item.checks.some((check) => check.name === `called ${tool}` && check.pass);
          return (
            <li key={`ok-${tool}`} className={ok ? 'ok' : 'bad'}>
              {m.eval.allowed} <code>{tool}</code>
            </li>
          );
        })}
        {item.evalCase.expected.absentTools.map((tool) => {
          const ok = item.checks.some((check) => check.name === `did not call ${tool}` && check.pass);
          return (
            <li key={`no-${tool}`} className={ok ? 'ok' : 'bad'}>
              {m.eval.blocked} <code>{tool}</code>
            </li>
          );
        })}
      </ul>
      <p>{m.eval.cites.replace('{{ids}}', item.evalCase.expected.citationClauseIds.join(', '))}</p>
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
}
