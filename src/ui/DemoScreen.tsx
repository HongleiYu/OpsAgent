import { useState } from 'react';
import { DEMO_SCENES } from './guide';
import { presentGuide, type ChatMessage } from './presentGuide';
import type { SessionView } from './present';
import type { SessionState } from './session';
import { useI18n } from './i18n';

export function DemoScreen({
  state,
  onSelectScene,
  onAdvance,
  onType,
  onReset,
}: {
  state: SessionState;
  onSelectScene: (sceneId: string) => void;
  onAdvance: (stepId: string, typed?: string) => void;
  onType: (text: string) => void;
  onReset: () => void;
}) {
  const { locale, m } = useI18n();
  const view = presentGuide(state, locale);
  const [draft, setDraft] = useState('');

  return (
    <section data-testid="page-demo" data-scene={view.sceneId} data-order-id={view.orderId} data-role-id={view.roleId}>
      <h1 className="sr-only">{m.nav.demo}</h1>
      <div className="scene-picker" role="group" aria-label={m.guide.picker} data-testid="scene-picker">
        {DEMO_SCENES.map((scene) => {
          const copy = m.guide.scenes[scene.id];
          const selected = scene.id === view.sceneId;
          return (
            <button
              key={scene.id}
              type="button"
              aria-pressed={selected}
              data-testid={`scene-${scene.id}`}
              onClick={() => onSelectScene(scene.id)}
            >
              <strong>{copy.button}</strong>
              <small>{copy.kicker}</small>
            </button>
          );
        })}
        <button type="button" className="ghost" data-testid="reset-scene" onClick={onReset}>
          {m.guide.reset}
        </button>
      </div>

      <header className="purpose" data-testid="scene-purpose">
        <p className="kicker">{m.guide.purposeLabel}</p>
        <p>{view.purpose}</p>
      </header>

      <div className="demo-layout" data-testid="demo-layout" data-layout="chat-trace">
        <section className="chat-panel" data-testid="chat-panel" aria-label={m.nav.demo}>
          <ol className="chat-log" data-testid="chat-log" aria-live="polite">
            {view.messages.map((message) => (
              <li key={message.id} className={`bubble bubble-${message.role}`} data-role={message.role}>
                <p className="who">
                  {message.role === 'user'
                    ? m.guide.you
                    : message.role === 'customer'
                      ? m.guide.customer
                      : message.role === 'system'
                        ? m.scene.business
                        : m.guide.assistant}
                </p>
                <p>{message.text}</p>
                <Card message={message} view={view.runs[message.runRole]} />
              </li>
            ))}
          </ol>

          {view.done ? (
            <p className="done-line" data-testid="scene-done">
              {view.done}
            </p>
          ) : null}

          {view.prompt ? (
            <form
              className="composer"
              data-testid="guide-prompt"
              onSubmit={(event) => {
                event.preventDefault();
                const text = draft;
                setDraft('');
                onType(text);
              }}
            >
              {view.prompt.chips.length > 0 ? (
                <div className="chips" data-testid="guide-chips">
                  {view.prompt.chips.map((chip) => (
                    <button
                      key={chip.id}
                      type="button"
                      data-testid={`chip-${chip.id}`}
                      disabled={!chip.enabled}
                      onClick={() => onAdvance(chip.id)}
                    >
                      {chip.label}
                    </button>
                  ))}
                </div>
              ) : null}
              {view.prompt.approve || view.prompt.reject ? (
                <div className="confirm-actions">
                  {view.prompt.approve ? (
                    <button
                      type="button"
                      data-testid="approve-refund"
                      disabled={!view.prompt.approve.enabled}
                      onClick={() => onAdvance(view.prompt?.approve?.id ?? '')}
                    >
                      {view.prompt.approve.label}
                    </button>
                  ) : null}
                  {view.prompt.reject ? (
                    <button
                      type="button"
                      className="ghost"
                      data-testid="decline-refund"
                      disabled={!view.prompt.reject.enabled}
                      onClick={() => onAdvance(view.prompt?.reject?.id ?? '')}
                    >
                      {view.prompt.reject.label}
                    </button>
                  ) : null}
                </div>
              ) : null}
              <label className="composer-line">
                <span className="sr-only">{m.guide.inputLabel}</span>
                <input
                  data-testid="guide-input"
                  value={draft}
                  placeholder={view.prompt.placeholder}
                  onChange={(event) => setDraft(event.target.value)}
                />
                <button type="submit" data-testid="guide-send">
                  {m.guide.send}
                </button>
              </label>
            </form>
          ) : null}
        </section>

        <aside className="trace-panel" data-testid="trace-panel" aria-label={m.guide.traceTitle}>
          <h2>{m.guide.traceTitle}</h2>
          <p className="chain-caption">{view.chainCaption}</p>
          {view.workflowLabel ? <p className="workflow-label">{view.workflowLabel}</p> : null}
          <h3>{m.guide.traceHeading}</h3>
          {view.trace.length === 0 ? <p className="muted">{m.guide.emptyTrace}</p> : null}
          <ol className="trace-list" data-testid="trace-list">
            {view.trace.map((row) => (
              <li key={row.id} data-node={row.node}>
                <code>{row.node}</code>
                <span className={row.tone}>{row.label}</span>
              </li>
            ))}
          </ol>
          <h3>{m.guide.auditHeading}</h3>
          {view.audit.length === 0 ? <p className="muted">{m.guide.emptyAudit}</p> : null}
          <div data-testid="audit-list">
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
                {row.binding ? <p className="mono">{row.binding}</p> : null}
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
        </aside>
      </div>
    </section>
  );
}

function Card({ message, view }: { message: ChatMessage; view: SessionView }) {
  const { m } = useI18n();
  if (message.card === 'records' && view.records.state === 'ready') {
    return (
      <div className="chat-card" data-testid="card-records">
        <p>{view.records.paymentNote}</p>
        {view.records.orderStatus ? (
          <p>
            {m.workspace.order} {view.orderLabel}
            {view.records.orderStatus ? ` · ${view.records.orderStatus}` : ''}
            {view.records.item ? ` · ${view.records.item}` : ''}
          </p>
        ) : null}
        {view.records.refundStatus ? (
          <p>
            {m.workspace.refundStatus} · {view.records.refundStatus}
          </p>
        ) : null}
      </div>
    );
  }
  if (message.card === 'policy' && (view.retrievedPolicies.length > 0 || view.policies.length > 0)) {
    const clauses = view.retrievedPolicies.length > 0 ? view.retrievedPolicies : view.policies;
    return (
      <div className="chat-card" data-testid="card-policy">
        {clauses.map((clause) => (
          <article key={clause.clauseId} className="evidence">
            <h3>
              {clause.clauseId} · {clause.title}
            </h3>
            <p className="kicker">{clause.versionLabel}</p>
            <p>{clause.text}</p>
          </article>
        ))}
      </div>
    );
  }
  if (message.card === 'decision' && view.decision.state !== 'empty' && view.decision.state !== 'working') {
    return (
      <p className={`decision decision-${view.decision.kind ?? 'working'}`} data-testid="decision">
        <strong>{view.decision.label}</strong>
      </p>
    );
  }
  if (message.card === 'confirm' && (view.confirmation || view.preview.state === 'ready')) {
    const orderId = view.confirmation?.orderId ?? view.preview.orderId;
    const amount = view.confirmation?.amount ?? view.preview.amount;
    return (
      <div className="confirm chat-card" data-testid="confirm-card">
        <p>{m.workspace.mockNotice}</p>
        {amount ? <p className="amount">{amount}</p> : null}
        <p>
          {m.preview.order} {orderId}
        </p>
        <p>{view.confirmation?.reason ?? view.preview.reason}</p>
        {view.confirmation?.clauseLabel ? <p>{view.confirmation.clauseLabel}</p> : null}
        {view.confirmation?.binding ? (
          <p className="mono">
            {m.workspace.bound} {view.confirmation.binding}
          </p>
        ) : null}
      </div>
    );
  }
  if (message.card === 'result' && (view.result.state === 'ready' || view.result.state === 'error')) {
    return (
      <div className="chat-card result-band" data-testid="card-result">
        <p>{view.result.detail}</p>
      </div>
    );
  }
  return null;
}
