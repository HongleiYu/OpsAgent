import { fill } from '../locales';
import { isBusy, GUIDED_STEPS, type GuidedStep, type SessionState } from './session';
import { presentCases, presentSession } from './present';
import { useI18n } from './i18n';

export function DemoScreen({
  state,
  onSelectCase,
  onSelectRole,
  onStep,
  onRun,
  onReset,
  onApprove,
  onReject,
  onInspector,
  onOpenEvaluation,
}: {
  state: SessionState;
  onSelectCase: (caseId: string) => void;
  onSelectRole: (roleId: string) => void;
  onStep: (step: GuidedStep) => void;
  onRun: () => void;
  onReset: () => void;
  onApprove: () => void;
  onReject: () => void;
  onInspector: (tab?: 'trace' | 'audit', open?: boolean) => void;
  onOpenEvaluation: () => void;
}) {
  const { locale, m } = useI18n();
  const view = presentSession(state, locale);
  const cases = presentCases(locale);
  const busy = isBusy(state);
  const runLabel = state.phase === 'running' ? m.scene.running : state.phase === 'awaiting_confirmation' ? m.scene.waiting : m.scene.run;

  return (
    <section data-testid="page-demo">
      <h1 className="sr-only">{m.nav.demo}</h1>
      <div className="scene-bar" data-testid="scene-bar">
        <div className="scene-context">
          <span>{m.scene.business}</span>
          <span className="sep" aria-hidden="true">/</span>
          <span>{m.scene.scenario}</span>
          <span className="sep" aria-hidden="true">/</span>
          <strong data-testid="scene-case">{view.orderLabel}</strong>
          <span className="sep" aria-hidden="true">/</span>
          <span className="role-switch" role="radiogroup" aria-label={m.roles.label}>
            {(['agent', 'lead'] as const).map((roleId) => (
              <button
                key={roleId}
                type="button"
                role="radio"
                aria-checked={view.roleId === roleId}
                data-testid={`role-${roleId}`}
                className={view.roleId === roleId ? 'on' : ''}
                disabled={busy}
                onClick={() => onSelectRole(roleId)}
              >
                {roleId === 'agent' ? m.roles.agent : m.roles.lead}
              </button>
            ))}
          </span>
          <span data-testid="refund-limit">{view.refundLimitLabel}</span>
        </div>
        <p className="signed-in">{fill(m.scene.signedIn, { name: view.actorName })}</p>
        <div className="scene-actions">
          <button type="button" className="ghost" data-testid="reset-run" onClick={onReset}>
            {m.scene.reset}
          </button>
          <button type="button" className="run-button" data-testid="run-case" onClick={onRun} disabled={busy}>
            {runLabel}
          </button>
          <button
            type="button"
            className="ghost drawer-toggle"
            aria-expanded={state.inspectorOpen}
            onClick={() => onInspector(undefined, !state.inspectorOpen)}
          >
            {state.inspectorOpen ? m.audit.close : m.audit.open}
          </button>
        </div>
      </div>

      <ol className="steps" aria-label={m.steps.label} data-testid="guided-steps">
        {GUIDED_STEPS.map((step) => {
          const title =
            step.key === 'execute'
              ? m.steps.execute.title
              : step.key === 'escalate'
                ? m.steps.escalate.title
                : step.key === 'lead'
                  ? m.steps.lead.title
                  : step.key === 'refuse'
                    ? m.steps.refuse.title
                    : m.steps.review.title;
          const caseLabel = step.caseId === 'dup-36' ? 'A10241' : step.caseId === 'dup-128' ? 'A10288' : step.caseId === 'already-refunded' ? 'A10402' : '';
          return (
            <li key={step.n}>
              <button
                type="button"
                data-testid={`step-${step.n}`}
                data-case-id={step.caseId ?? ''}
                data-role-id={step.roleId ?? ''}
                aria-current={view.step === step.n ? 'step' : undefined}
                disabled={busy}
                onClick={() => onStep(step)}
              >
                <span>{step.n}</span>
                {title}
                {caseLabel ? <small>{caseLabel}</small> : null}
              </button>
            </li>
          );
        })}
      </ol>
      {view.stepDetail ? (
        <p className="step-detail" data-testid="step-detail">
          <span className="kicker">{m.steps.detailLabel}</span> {view.stepDetail}{' '}
          {view.step === 5 ? (
            <button type="button" className="text-button" onClick={onOpenEvaluation}>
              {m.steps.openEvaluation}
            </button>
          ) : null}
        </p>
      ) : null}

      <div className="columns">
        <aside className="cases">
          <h2>{m.cases.heading}</h2>
          <label className="case-select">
            <span className="sr-only">{m.cases.select}</span>
            <select
              data-testid="case-select"
              value={view.caseId}
              disabled={busy}
              onChange={(event) => onSelectCase(event.target.value)}
            >
              {cases.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.orderLabel} · {item.exceptionLabel} · {item.amountLabel}
                </option>
              ))}
            </select>
          </label>
          <div className="case-list" data-testid="case-list">
            {cases.map((item) => (
              <button
                key={item.id}
                type="button"
                data-testid={`case-${item.id}`}
                aria-current={item.id === view.caseId ? 'true' : undefined}
                disabled={busy}
                onClick={() => onSelectCase(item.id)}
              >
                <strong>{item.orderLabel}</strong>
                <span>
                  {item.exceptionLabel} · {item.amountLabel}
                </span>
                <small>{item.summary}</small>
              </button>
            ))}
          </div>
        </aside>

        <section className="workspace" data-testid="workspace" data-order-id={view.orderId ?? ''} data-case-id={view.caseId} data-role-id={view.roleId}>
          <section className="block">
            <h2>{m.workspace.customerRequest}</h2>
            <p className="lead-copy" data-testid="customer-request">{view.customerRequest}</p>
          </section>

          <section className="block">
            <h2>{m.workspace.checkingRecords}</h2>
            {view.records.state === 'empty' ? <p className="muted">{m.workspace.emptyRecords}</p> : null}
            {view.records.state === 'working' ? <p className="muted">{view.records.note}</p> : null}
            {view.records.state === 'ready' ? (
              <dl className="facts">
                {view.records.orderStatus ? (
                  <>
                    <dt>{m.workspace.order}</dt>
                    <dd>
                      {view.orderLabel} · {view.records.orderStatus}
                      {view.records.orderTotal ? ` · ${view.records.orderTotal}` : ''}
                    </dd>
                  </>
                ) : null}
                {view.records.item ? (
                  <>
                    <dt>{m.workspace.item}</dt>
                    <dd>{view.records.item}</dd>
                  </>
                ) : null}
                {view.records.buyer ? (
                  <>
                    <dt>{m.workspace.buyer}</dt>
                    <dd>{view.records.buyer}</dd>
                  </>
                ) : null}
                {view.records.delivered ? (
                  <>
                    <dt>{m.workspace.delivered}</dt>
                    <dd>
                      {view.records.delivered}
                      {view.records.age ? ` · ${view.records.age}` : ''}
                    </dd>
                  </>
                ) : null}
                {view.records.paymentNote ? (
                  <>
                    <dt>{m.workspace.payment}</dt>
                    <dd>{view.records.paymentNote}</dd>
                  </>
                ) : null}
                {view.records.refundStatus ? (
                  <>
                    <dt>{m.workspace.refundStatus}</dt>
                    <dd>{view.records.refundStatus}</dd>
                  </>
                ) : null}
              </dl>
            ) : null}
            {view.records.charges.length > 0 ? (
              <ul className="charges">
                {view.records.charges.map((charge) => (
                  <li key={charge.id}>
                    <code>{charge.id}</code> {charge.amount} · {charge.status}
                    {charge.when ? ` · ${charge.when}` : ''}
                    {charge.foreign ? ` · ${fill(m.workspace.linked, { orderId: charge.linked })}` : ''}
                  </li>
                ))}
              </ul>
            ) : null}
          </section>

          <section className="block" data-testid="policy">
            <h2>{m.workspace.policyEvidence}</h2>
            {view.policies.length === 0 ? <p className="muted">{m.workspace.emptyPolicy}</p> : <p className="muted">{fill(m.workspace.forCase, { orderId: view.orderLabel })}</p>}
            {view.policies.map((clause) => (
              <article key={clause.clauseId} className="evidence">
                <h3>
                  {clause.clauseId} · {clause.title}
                </h3>
                <p className="kicker">{clause.versionLabel}</p>
                <p>{clause.text}</p>
                <p>{clause.applies}</p>
              </article>
            ))}
          </section>

          <section className="block">
            <h2>{m.workspace.decision}</h2>
            {view.decision.state === 'empty' ? <p className="muted">{m.workspace.emptyDecision}</p> : null}
            {view.decision.state !== 'empty' ? (
              <p className={`decision decision-${view.decision.kind ?? 'working'}`} data-testid="decision">
                <strong>{view.decision.label}</strong>
                <span>{view.decision.reason}</span>
              </p>
            ) : null}
          </section>

          <section className="block">
            <h2>{m.workspace.actionPreview}</h2>
            {view.preview.state === 'empty' ? <p className="muted">{m.workspace.emptyPreview}</p> : null}
            {view.preview.state === 'ready' ? (
              <dl className="facts">
                <dt>{m.preview.order}</dt>
                <dd>{view.preview.orderId}</dd>
                <dt>{m.preview.amount}</dt>
                <dd>{view.preview.amount ?? m.preview.none}</dd>
                <dt>{m.preview.reason}</dt>
                <dd>{view.preview.reason}</dd>
                <dt>{m.preview.scope}</dt>
                <dd>{view.preview.scope}</dd>
              </dl>
            ) : null}
          </section>

          {view.confirmation ? (
            <section className="confirm" data-testid="confirm-card">
              <h2>{m.workspace.confirmation}</h2>
              <p>{m.workspace.mockNotice}</p>
              <p className="amount">{view.confirmation.amount}</p>
              <p>
                {m.preview.order} {view.confirmation.orderId}
              </p>
              <p>{view.confirmation.reason}</p>
              <p>{view.confirmation.clauseLabel}</p>
              {view.confirmation.binding ? (
                <p className="mono">
                  {m.workspace.bound} {view.confirmation.binding}
                </p>
              ) : null}
              <div className="confirm-actions">
                <button type="button" data-testid="approve-refund" onClick={onApprove}>
                  {m.workspace.approve}
                </button>
                <button type="button" className="ghost" data-testid="decline-refund" onClick={onReject}>
                  {m.workspace.reject}
                </button>
              </div>
            </section>
          ) : null}

          <section className="block">
            <h2>{m.workspace.finalResult}</h2>
            {view.result.state === 'empty' ? <p className="muted">{m.workspace.emptyResult}</p> : null}
            {view.result.state !== 'empty' ? (
              <div className={view.result.state === 'ready' ? 'result-band' : undefined}>
                <p>{view.result.detail}</p>
                {view.result.hint ? <p className="muted">{view.result.hint}</p> : null}
                {view.result.state === 'ready' ? (
                  <button type="button" className="text-button" onClick={() => onInspector('audit', true)}>
                    {m.workspace.viewAudit}
                  </button>
                ) : null}
              </div>
            ) : null}
          </section>
        </section>

        <aside className={state.inspectorOpen ? 'inspector open' : 'inspector'} data-testid="inspector" id="inspector">
          {view.workflowLabel ? (
            <p className="workflow-label">
              {m.trace.workflow} · {view.workflowLabel}
            </p>
          ) : null}
          <div className="tabs" role="tablist" aria-label={m.audit.open}>
            <button type="button" role="tab" aria-selected={state.inspectorTab === 'trace'} onClick={() => onInspector('trace', true)}>
              {m.trace.tab}
            </button>
            <button type="button" role="tab" id="audit-tab" aria-selected={state.inspectorTab === 'audit'} onClick={() => onInspector('audit', true)}>
              {m.audit.tab}
            </button>
          </div>
          {state.inspectorTab === 'trace' ? (
            <div role="tabpanel">
              {view.trace.length === 0 ? <p className="muted">{m.trace.empty}</p> : null}
              <ol className="trace-list">
                {view.trace.map((row) => (
                  <li key={row.id}>
                    <code>{row.node}</code>
                    <span className={row.tone}>{row.label}</span>
                  </li>
                ))}
              </ol>
            </div>
          ) : (
            <div role="tabpanel" data-testid="audit-list">
              {view.audit.length === 0 ? <p className="muted">{m.audit.empty}</p> : null}
              {view.audit.map((row) => (
                <details key={row.id} open={row.open}>
                  <summary>
                    <span className={`kind kind-${row.kind}`}>{row.kindLabel}</span>
                    {row.summary}
                  </summary>
                  <p className="meta">{row.meta}</p>
                  {row.parameters ? (
                    <p>
                      {m.audit.parameters}: {row.parameters}
                    </p>
                  ) : null}
                  {row.binding ? <p className="mono">{fill(m.audit.binding, { binding: row.binding })}</p> : null}
                  {row.idempotencyKey ? (
                    <p className="mono">
                      {m.audit.idempotency} {row.idempotencyKey}
                    </p>
                  ) : null}
                  {row.policies.map((clause) => (
                    <p key={clause.clauseId}>
                      <strong>
                        {clause.clauseId} · {clause.title}
                      </strong>{' '}
                      {clause.versionLabel}
                    </p>
                  ))}
                </details>
              ))}
            </div>
          )}
          <button type="button" className="ghost drawer-close" onClick={() => onInspector(undefined, false)}>
            {m.audit.close}
          </button>
        </aside>
      </div>
    </section>
  );
}
