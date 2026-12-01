import { useEffect, useRef } from 'react';
import type { OrderId, TaskActionId, TaskFilter, WorkbenchState } from './workbench';
import { presentTask, visibleTasks } from './workbench';
import { useI18n } from './i18n';

const FILTERS: TaskFilter[] = ['all', 'in_progress', 'awaiting_confirmation', 'awaiting_action', 'waiting_customer', 'completed'];

export function Workbench({
  state,
  onOpen,
  onClose,
  onFilter,
  onAction,
}: {
  state: WorkbenchState;
  onOpen: (orderId: OrderId) => void;
  onClose: (orderId: OrderId) => void;
  onFilter: (filter: TaskFilter) => void;
  onAction: (orderId: OrderId, action: TaskActionId) => void;
}) {
  const { locale, m } = useI18n();
  const scrollRef = useRef<HTMLDivElement>(null);
  const rows = visibleTasks(state).map((task) => presentTask(task, state.login, locale, m));
  const open = (Object.values(state.tasks).find((task) => task.open) ?? null);
  const dialog = open ? presentTask(open, state.login, locale, m) : null;
  useEffect(() => {
    const scroller = scrollRef.current;
    const latest = scroller?.querySelector('[data-testid="task-chat"] article:last-child');
    latest?.scrollIntoView({ block: 'nearest' });
  }, [dialog?.orderId, dialog?.status, dialog?.messages.length]);

  const actionLabel: Record<TaskActionId, string> = {
    confirm: m.workbench.confirm,
    execute: m.workbench.execute,
    reject: m.workbench.reject,
    supplement: m.workbench.supplement,
    replay: m.workbench.replay,
  };

  return (
    <section data-testid="page-demo" data-login={state.login}>
      <header className="task-head">
        <div>
          <h1 data-testid="my-tasks">{m.workbench.heading}</h1>
          <p className="task-hint">{state.login === 'lead' ? m.workbench.leadHint : m.workbench.hint}</p>
        </div>
      </header>
      <div className="filters" role="group" aria-label={m.workbench.filters.label}>
        {FILTERS.map((filter) => (
          <button
            key={filter}
            type="button"
            data-testid={`filter-${filter}`}
            aria-pressed={state.filter === filter}
            onClick={() => onFilter(filter)}
          >
            {m.workbench.filters[filter]}
          </button>
        ))}
      </div>
      {rows.length === 0 ? <p className="muted">{m.workbench.empty}</p> : null}
      <table className="task-table" data-testid="task-table">
        <thead>
          <tr>
            <th>{m.workbench.columns.id}</th>
            <th>{m.workbench.columns.customer}</th>
            <th>{m.workbench.columns.type}</th>
            <th>{m.workbench.columns.status}</th>
            <th>{m.workbench.columns.updated}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr
              key={row.orderId}
              data-testid={`task-${row.orderId}`}
              data-status={row.status}
              data-outcome={row.outcomeLabel ? state.tasks[row.orderId].outcome ?? '' : ''}
              tabIndex={0}
              onClick={() => onOpen(row.orderId)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  onOpen(row.orderId);
                }
              }}
            >
              <td>
                <strong>{row.orderId}</strong>
                <small>{row.flow}</small>
              </td>
              <td>{row.orderLabel}</td>
              <td>{row.typeLabel}</td>
              <td>
                <span className={`status-pill status-${row.status}`}>{row.statusLabel}</span>
                {row.outcomeLabel ? <small className="outcome">{row.outcomeLabel}</small> : null}
              </td>
              <td>{row.updatedLabel}</td>
            </tr>
          ))}
        </tbody>
      </table>

      {dialog ? (
        <div className="modal-backdrop" onMouseDown={() => onClose(dialog.orderId)}>
          <div
            className="task-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="task-dialog-title"
            data-testid="task-dialog"
            data-order-id={dialog.orderId}
            data-status={dialog.status}
            onMouseDown={(event) => event.stopPropagation()}
          >
            <header className="dialog-head">
              <div>
                <p className="flow-line">{dialog.flow}</p>
                <h2 id="task-dialog-title">
                  {dialog.orderId} · {dialog.customer}
                </h2>
                <p>
                  <span className={`status-pill status-${dialog.status}`}>{dialog.statusLabel}</span>
                  {dialog.outcomeLabel ? <span className="outcome"> {dialog.outcomeLabel}</span> : null}
                </p>
              </div>
              <button type="button" className="ghost" data-testid="close-task" onClick={() => onClose(dialog.orderId)}>
                {m.workbench.close}
              </button>
            </header>
            {dialog.escalated ? (
              <p className="escalated" data-testid="escalated-note">
                {m.workbench.escalated}
              </p>
            ) : null}
            <div className="dialog-scroll" ref={scrollRef}>
            <ol className="flow-track" aria-label={m.workbench.logic.flow}>
              {dialog.flowSteps.map((step, index) => (
                <li key={`${step.label}-${index}`} data-state={step.state}>
                  {step.label}
                </li>
              ))}
            </ol>
            <div className="dialog-grid">
              <div className="chat-frame" data-testid="task-chat">
                {dialog.messages.map((message) => (
                  <article key={message.id} className={`bubble ${message.side}`} data-author={message.author}>
                    <p className="who">{message.name}</p>
                    <p>{message.text}</p>
                  </article>
                ))}
              </div>
              <aside className="logic-panel" data-testid="task-logic">
                <h3>{m.workbench.logic.title}</h3>
                <dl>
                  {dialog.logic.map((row) => (
                    <div key={row.label}>
                      <dt>{row.label}</dt>
                      <dd>{row.value}</dd>
                    </div>
                  ))}
                </dl>
                <p className="rag-note">{m.workbench.logic.rag}</p>
              </aside>
            </div>
            </div>
            <footer className="dialog-footer">
              <p className="next-prompt" data-testid="next-prompt">
                {dialog.prompt}
              </p>
              <div className="dialog-actions">
                {dialog.actions.map((action) => (
                  <button
                    key={action}
                    type="button"
                    className={action === 'replay' ? 'ghost' : 'run-button'}
                    data-testid={
                      action === 'confirm' ? 'confirm-plan' : action === 'execute' ? 'execute-refund' : action === 'reject' ? 'reject-case' : action === 'supplement' ? 'supplement-evidence' : 'replay-task'
                    }
                    onClick={() => onAction(dialog.orderId, action)}
                  >
                    {actionLabel[action]}
                  </button>
                ))}
              </div>
            </footer>
          </div>
        </div>
      ) : null}
    </section>
  );
}
