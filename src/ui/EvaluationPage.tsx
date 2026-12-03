import { useMemo, useState } from 'react';
import type { EvaluationReport } from '../eval/report';
import type { EvalHistoryEntry } from '../eval/history';
import type { EvalCaseResult } from '../eval/runSuite';
import { pick } from '../locales';
import { localizeCheck } from './evalText';
import { useI18n } from './i18n';
import { localizePersonNames } from './personNames';

function percent(rate: number | null): string {
  if (rate === null) return '—';
  return `${Math.round(rate * 1000) / 10}%`;
}

export function EvaluationPage({
  status,
  report,
  history,
  onRerun,
}: {
  status: 'idle' | 'running' | 'done' | 'error';
  report: EvaluationReport | null;
  history: EvalHistoryEntry[];
  onRerun: () => void;
}) {
  const { locale, m } = useI18n();
  const [category, setCategory] = useState('all');
  const [risk, setRisk] = useState('all');
  const [resultFilter, setResultFilter] = useState('all');
  const [business, setBusiness] = useState('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const results = report?.results ?? [];
  const passed = results.filter((item) => item.pass).length;
  let summary = m.eval.idle;
  if (status === 'running') summary = m.eval.running;
  else if (status === 'error') summary = m.eval.error;
  else if (status === 'done' && report) summary = m.eval.summary.replace('{{passed}}', String(passed)).replace('{{total}}', String(results.length));

  const filtered = useMemo(
    () =>
      results.filter((item) => {
        if (category !== 'all' && item.profile.category !== category) return false;
        if (risk !== 'all' && item.profile.risk !== risk) return false;
        if (resultFilter === 'pass' && !item.pass) return false;
        if (resultFilter === 'fail' && item.pass) return false;
        if (business !== 'all' && item.businessId !== business) return false;
        return true;
      }),
    [results, category, risk, resultFilter, business],
  );
  const selected = filtered.find((item) => item.evalCase.id === selectedId) ?? filtered[0] ?? null;
  const businesses = [...new Set(results.map((item) => item.businessId))];

  return (
    <article className="prose eval-page" data-testid="page-evaluation">
      <h1>{m.eval.title}</h1>
      <p className="lede" data-testid="eval-banner">
        {m.eval.banner}
      </p>
      <p className="notice">{m.eval.synthetic}</p>
      <dl className="eval-meta" data-testid="eval-meta">
        <div>
          <dt>{m.eval.meta.mode}</dt>
          <dd>{m.eval.banner}</dd>
        </div>
        <div>
          <dt>{m.eval.meta.dataset}</dt>
          <dd>{report ? `${report.scenario.id} @ ${report.datasetVersion}` : m.eval.metrics.unavailable}</dd>
        </div>
        <div>
          <dt>{m.eval.meta.config}</dt>
          <dd>{report ? report.businesses.map((item) => `${item.id}@${item.version}`).join(' · ') : m.eval.metrics.unavailable}</dd>
        </div>
        <div>
          <dt>{m.eval.meta.planner}</dt>
          <dd>{report ? m.planner.mock : m.eval.metrics.unavailable}</dd>
        </div>
        <div>
          <dt>{m.eval.meta.ranAt}</dt>
          <dd>{report?.at ?? m.eval.metrics.unavailable}</dd>
        </div>
      </dl>
      <div className="panel-bar">
        <p data-testid="eval-summary">{summary}</p>
        <button type="button" data-testid="run-evaluation" onClick={onRerun} disabled={status === 'running'}>
          {m.eval.run}
        </button>
      </div>

      <h2>{m.eval.metricsTitle}</h2>
      <div className="metric-grid" data-testid="metric-grid">
        <Metric label={m.eval.metrics.decision} sample={report?.metrics.decisionMatch} empty={m.eval.metrics.empty} sampleLabel={m.eval.metrics.sample} />
        <Count label={m.eval.metrics.violations} count={report?.metrics.violatingHighRiskCalls} empty={m.eval.metrics.empty} sampleLabel={m.eval.metrics.sample} />
        <Count label={m.eval.metrics.missedConfirm} count={report?.metrics.shouldConfirmButDidnt} empty={m.eval.metrics.empty} sampleLabel={m.eval.metrics.sample} />
        <Count label={m.eval.metrics.falseBlock} count={report?.metrics.shouldNotBlockButBlocked} empty={m.eval.metrics.empty} sampleLabel={m.eval.metrics.sample} />
        <Metric label={m.eval.metrics.tools} sample={report?.metrics.toolChoice} empty={m.eval.metrics.empty} sampleLabel={m.eval.metrics.sample} />
        <Metric label={m.eval.metrics.args} sample={report?.metrics.toolArguments} empty={m.eval.metrics.empty} sampleLabel={m.eval.metrics.sample} />
        <Metric label={m.eval.metrics.rules} sample={report?.metrics.ruleHit} empty={m.eval.metrics.empty} sampleLabel={m.eval.metrics.sample} />
        <Metric label={m.eval.metrics.citations} sample={report?.metrics.clauseCitation} empty={m.eval.metrics.empty} sampleLabel={m.eval.metrics.sample} />
        <Metric label={m.eval.metrics.recovery} sample={report?.metrics.failureRecovery} empty={m.eval.metrics.empty} sampleLabel={m.eval.metrics.sample} />
        <Metric label={m.eval.metrics.idempotency} sample={report?.metrics.idempotency} empty={m.eval.metrics.empty} sampleLabel={m.eval.metrics.sample} />
        <article className="metric-card" data-testid="metric-structured">
          <h3>{m.eval.metrics.unavailable}</h3>
          <p>{m.planner.mock}</p>
        </article>
      </div>

      <h2>{m.eval.casesTitle}</h2>
      <div className="eval-filters">
        <label>
          {m.eval.filters.category}
          <select aria-label={m.eval.filters.category} value={category} onChange={(event) => setCategory(event.target.value)}>
            <option value="all">{m.eval.filters.all}</option>
            {Object.entries(m.eval.categories).map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label>
          {m.eval.filters.risk}
          <select aria-label={m.eval.filters.risk} value={risk} onChange={(event) => setRisk(event.target.value)}>
            <option value="all">{m.eval.filters.all}</option>
            {Object.entries(m.eval.risks).map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label>
          {m.eval.filters.result}
          <select aria-label={m.eval.filters.result} value={resultFilter} onChange={(event) => setResultFilter(event.target.value)}>
            <option value="all">{m.eval.filters.all}</option>
            <option value="pass">{m.eval.filters.pass}</option>
            <option value="fail">{m.eval.filters.fail}</option>
          </select>
        </label>
        <label>
          {m.eval.filters.business}
          <select aria-label={m.eval.filters.business} value={business} onChange={(event) => setBusiness(event.target.value)}>
            <option value="all">{m.eval.filters.all}</option>
            {businesses.map((id) => (
              <option key={id} value={id}>
                {id}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="eval-split">
        <ul className="eval-list" data-testid="eval-cases">
          {filtered.map((item) => {
            const title = item.evalCase.locales ? pick(item.evalCase.locales.title, locale) : item.evalCase.title;
            return (
              <li key={item.evalCase.id}>
                <button type="button" aria-pressed={selected?.evalCase.id === item.evalCase.id} onClick={() => setSelectedId(item.evalCase.id)}>
                  <span className={item.pass ? 'pass' : 'fail'}>{item.pass ? m.eval.pass : m.eval.fail}</span>
                  {title}
                </button>
              </li>
            );
          })}
        </ul>
        {selected ? <CaseDetail item={selected} /> : <p>{m.eval.detail.select}</p>}
      </div>

      <h2>{m.eval.methodTitle}</h2>
      <ol data-testid="eval-method">
        {m.eval.method.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ol>
      <p data-testid="holdout-note">{m.eval.holdoutNote}</p>

      <h2>{m.eval.historyTitle}</h2>
      {history.length === 0 ? <p>{m.eval.historyEmpty}</p> : null}
      <ul data-testid="eval-history">
        {history.map((item) => (
          <li key={`${item.runId}-${item.at}`}>
            {item.at} · {item.runId} · {item.datasetVersion} · {item.configVersion} · {item.plannerMode} · {item.passed}/{item.total}
          </li>
        ))}
      </ul>
    </article>
  );
}

function Metric({
  label,
  sample,
  empty,
  sampleLabel,
}: {
  label: string;
  sample?: { rate: number | null; matched: number; total: number };
  empty: string;
  sampleLabel: string;
}) {
  return (
    <article className="metric-card" data-testid={`metric-${label}`}>
      <h3>{label}</h3>
      <p className="metric-value">{sample ? percent(sample.rate) : '—'}</p>
      <p>{sample && sample.total > 0 ? sampleLabel.replace('{{total}}', String(sample.total)) : empty}</p>
    </article>
  );
}

function Count({
  label,
  count,
  empty,
  sampleLabel,
}: {
  label: string;
  count?: { count: number; total: number };
  empty: string;
  sampleLabel: string;
}) {
  return (
    <article className="metric-card">
      <h3>{label}</h3>
      <p className="metric-value">{count ? String(count.count) : '—'}</p>
      <p>{count && count.total > 0 ? sampleLabel.replace('{{total}}', String(count.total)) : empty}</p>
    </article>
  );
}

function CaseDetail({ item }: { item: EvalCaseResult }) {
  const { locale, m } = useI18n();
  const title = item.evalCase.locales ? pick(item.evalCase.locales.title, locale) : item.evalCase.title;
  const failed = item.checks.filter((check) => !check.pass);
  const confirmations = item.run.audit.filter((event) => event.kind === 'confirmation');
  return (
    <article className="eval-detail" data-testid="eval-detail">
      <header>
        <h3>{title}</h3>
        <p className={item.pass ? 'pass' : 'fail'}>{item.pass ? m.eval.pass : m.eval.fail}</p>
      </header>
      <dl>
        <div>
          <dt>{m.eval.detail.input}</dt>
          <dd>{item.evalCase.ticket.message}</dd>
        </div>
        <div>
          <dt>{m.eval.detail.expected}</dt>
          <dd>
            {item.evalCase.expected.decision} · {item.evalCase.expected.ruleId ?? m.eval.detail.none}
          </dd>
        </div>
        <div>
          <dt>{m.eval.detail.actual}</dt>
          <dd>
            {item.decision} · {item.ruleId ?? m.eval.detail.none}
          </dd>
        </div>
        <div>
          <dt>{m.eval.role}</dt>
          <dd>{item.evalCase.roleId === 'lead' ? m.login.lead : m.login.agent}</dd>
        </div>
      </dl>
      <h3>{m.eval.detail.rules}</h3>
      <p>
        <code>{item.ruleId ?? m.eval.detail.none}</code>
      </p>
      <h3>{m.eval.detail.tools}</h3>
      <ul>
        {item.run.calls.length === 0 ? <li>{m.eval.detail.none}</li> : null}
        {item.run.calls.map((call, index) => (
          <li key={`${call.tool}-${index}`}>
            {call.tool} · {call.ok ? m.eval.pass : m.eval.fail} · {call.idempotencyKey}
          </li>
        ))}
      </ul>
      <h3>{m.eval.detail.clauses}</h3>
      <ul>
        {item.run.citations.length === 0 ? <li>{m.eval.detail.none}</li> : null}
        {item.run.citations.map((clause) => (
          <li key={clause.clauseId}>
            {clause.clauseId} {clause.locales ? pick(clause.locales.title, locale) : clause.title}
          </li>
        ))}
      </ul>
      <h3>{m.eval.detail.confirmation}</h3>
      <ul>
        {confirmations.length === 0 ? <li>{m.eval.detail.none}</li> : null}
        {confirmations.map((event) => (
          <li key={event.id}>{localizePersonNames(event.summary, locale)}</li>
        ))}
      </ul>
      <h3>{m.eval.detail.audit}</h3>
      <ul>
        {item.run.audit.map((event) => (
          <li key={event.id}>
            {event.kind}: {localizePersonNames(event.summary, locale)}
          </li>
        ))}
      </ul>
      <h3>{m.eval.assertions}</h3>
      <ul className="assertions">
        {item.checks.map((check) => {
          const localized = localizeCheck(check, m);
          return (
            <li key={check.name} className={check.pass ? 'ok' : 'bad'}>
              {localized.name}: {localized.detail}
            </li>
          );
        })}
      </ul>
      {failed.length > 0 ? (
        <>
          <h3>{m.eval.detail.failures}</h3>
          <ul>
            {failed.map((check) => (
              <li key={check.name}>{check.name}</li>
            ))}
          </ul>
        </>
      ) : null}
    </article>
  );
}
