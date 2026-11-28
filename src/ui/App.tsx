import { useEffect, useMemo, useRef, useState } from 'react';
import { DEMO_BUSINESS_ID, DEMO_SCENARIO_ID, demoRegistry } from '../demo/catalog';
import { runCase } from '../core/runCase';
import type { EvalCaseResult } from '../eval/runSuite';
import { runEvalSuite } from '../eval/runSuite';
import type { AuditEvent, DemoCase, ProposedAction, RunResult, ToolCallRecord } from '../core/types';

type Phase = 'idle' | 'running' | 'awaiting_confirmation' | 'done';

interface ChatMessage {
  id: string;
  kind: 'system' | 'employee' | 'agent';
  text: string;
}

const TOUR: Array<{ n: number; title: string; caseId: string | null; roleId: string | null; text: string }> = [
  {
    n: 1,
    title: 'Execute',
    caseId: 'dup-36',
    roleId: 'agent',
    text: 'Stay on Frontline agent. Run the €36.50 duplicate and approve the refund.',
  },
  {
    n: 2,
    title: 'Escalate',
    caseId: 'dup-128',
    roleId: 'agent',
    text: 'Run A10288 (€128) as a frontline agent. The €50 limit blocks a direct refund.',
  },
  {
    n: 3,
    title: 'Same case, lead',
    caseId: 'dup-128',
    roleId: 'lead',
    text: 'Switch to Team lead and run A10288 again. €128 is within the €500 limit.',
  },
  {
    n: 4,
    title: 'Refuse',
    caseId: 'already-refunded',
    roleId: 'agent',
    text: 'Run the already-refunded order. The agent cites the clause and does not refund.',
  },
  {
    n: 5,
    title: 'Audit and evals',
    caseId: null,
    roleId: null,
    text: 'Open the decision in the audit, then re-run the eval suite below.',
  },
];

function eurLimit(value: number | undefined): string {
  if (typeof value !== 'number') return 'n/a';
  return `€${value.toFixed(0)}`;
}

function pretty(value: unknown): string {
  if (value === undefined) return '';
  return JSON.stringify(value, null, 2) ?? '';
}

export function App() {
  const business = demoRegistry.getBusiness(DEMO_BUSINESS_ID);
  const scenario = demoRegistry.getScenario(DEMO_BUSINESS_ID, DEMO_SCENARIO_ID);
  const [roleId, setRoleId] = useState('agent');
  const [caseId, setCaseId] = useState('dup-36');
  const [phase, setPhase] = useState<Phase>('idle');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [tools, setTools] = useState<ToolCallRecord[]>([]);
  const [audit, setAudit] = useState<AuditEvent[]>([]);
  const [result, setResult] = useState<RunResult | null>(null);
  const [proposal, setProposal] = useState<ProposedAction | null>(null);
  const [evalNonce, setEvalNonce] = useState(0);
  const [evalStatus, setEvalStatus] = useState<'running' | 'done'>('running');
  const [evalResults, setEvalResults] = useState<EvalCaseResult[]>([]);
  const confirmRef = useRef<((value: 'approved' | 'rejected') => void) | null>(null);
  const messageSeq = useRef(0);
  const logRef = useRef<HTMLDivElement | null>(null);
  const traceRef = useRef<HTMLElement | null>(null);
  const busy = phase === 'running' || phase === 'awaiting_confirmation';

  const selected = useMemo(
    () => scenario.demoCases.find((item) => item.id === caseId) ?? scenario.demoCases[0],
    [scenario.demoCases, caseId],
  );
  const role = business.roles.find((item) => item.id === roleId) ?? business.roles[0];
  const actor = business.actors.find((item) => item.roleId === role.id);

  useEffect(() => {
    let cancelled = false;
    setEvalStatus('running');
    void runEvalSuite(demoRegistry, DEMO_BUSINESS_ID, DEMO_SCENARIO_ID).then((results) => {
      if (cancelled) return;
      setEvalResults(results);
      setEvalStatus('done');
    });
    return () => {
      cancelled = true;
    };
  }, [evalNonce]);

  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight });
  }, [messages, proposal, phase]);

  useEffect(() => {
    if (!traceRef.current) return;
    traceRef.current.scrollTop = traceRef.current.scrollHeight;
  }, [audit, tools]);

  function resetTranscript() {
    setMessages([]);
    setTools([]);
    setAudit([]);
    setResult(null);
    setProposal(null);
    setPhase('idle');
  }

  function selectCase(next: DemoCase) {
    if (busy) return;
    setCaseId(next.id);
    resetTranscript();
  }

  function selectRole(nextRoleId: string) {
    if (busy) return;
    setRoleId(nextRoleId);
    resetTranscript();
  }

  function pushMessage(kind: ChatMessage['kind'], text: string) {
    messageSeq.current += 1;
    const id = `m${messageSeq.current}`;
    setMessages((current) => [...current, { id, kind, text }]);
  }

  async function onRun() {
    if (busy || !selected || !actor) return;
    messageSeq.current = 0;
    setTools([]);
    setAudit([]);
    setResult(null);
    setProposal(null);
    setMessages([
      {
        id: 'm-system',
        kind: 'system',
        text: `Acting as ${actor.displayName} · ${role.title}. Refund limit ${eurLimit(role.limits.refund_limit_eur)}.`,
      },
      { id: 'm-employee', kind: 'employee', text: selected.employeeMessage },
    ]);
    setPhase('running');
    try {
      const run = await runCase({
        registry: demoRegistry,
        businessId: DEMO_BUSINESS_ID,
        scenarioId: DEMO_SCENARIO_ID,
        roleId: role.id,
        ticket: selected.ticket,
        world: selected.world,
        confirmation: {
          request(nextProposal) {
            return new Promise((resolve) => {
              confirmRef.current = resolve;
              setProposal(nextProposal);
              setPhase('awaiting_confirmation');
            });
          },
        },
        onEvent(event) {
          if (event.type === 'agent_message' && event.text) pushMessage('agent', event.text);
          if (event.type === 'tool' && event.record) {
            const record = event.record;
            setTools((current) => [...current, record]);
          }
          if (event.type === 'audit' && event.event) {
            const entry = event.event;
            setAudit((current) => [...current, entry]);
          }
        },
      });
      setResult(run);
      setProposal(null);
      setPhase('done');
    } catch (error) {
      const message = error instanceof Error ? error.message : 'The case stopped unexpectedly.';
      pushMessage('system', message);
      setPhase('done');
    }
  }

  function answer(value: 'approved' | 'rejected') {
    const resolve = confirmRef.current;
    confirmRef.current = null;
    setProposal(null);
    setPhase('running');
    resolve?.(value);
  }

  function onTour(step: (typeof TOUR)[number]) {
    if (busy) return;
    if (step.caseId && step.roleId) {
      setCaseId(step.caseId);
      setRoleId(step.roleId);
      resetTranscript();
    }
    const target = step.n === 5 ? 'audit-panel' : 'workspace';
    document.getElementById(target)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  const passed = evalResults.filter((item) => item.pass).length;

  return (
    <div className="page">
      <header className="top">
        <div className="brand">
          <span className="mark" aria-hidden="true">
            OA
          </span>
          <div>
            <p className="eyebrow">Internal operations demo</p>
            <h1>Ops Agent</h1>
          </div>
        </div>
        <p className="disclaimer">{business.disclaimer} Mock data only. No model credential is requested.</p>
      </header>

      <section className="layers" aria-label="Configuration layers">
        <article>
          <p className="kicker">Core</p>
          <h2>Loop, permissions, audit</h2>
          <p>Plan, call a tool, observe. Confirm irreversible actions. Write an audit. This layer does not change when the company or the scenario changes.</p>
        </article>
        <article>
          <p className="kicker">Business · {business.id}</p>
          <h2>{business.displayName}</h2>
          <p>{business.summary}</p>
        </article>
        <article>
          <p className="kicker">Scenario · {scenario.id}</p>
          <h2>{scenario.title}</h2>
          <p>{scenario.summary}</p>
        </article>
      </section>

      <section className="tour" aria-label="Two minute demo path">
        <div className="section-head">
          <h2>Two-minute path</h2>
          <p>Run an execute, then an escalate, then the same order as a lead, then a refusal. After that, open the audit and re-run evals.</p>
        </div>
        <ol>
          {TOUR.map((step) => {
            const active = step.caseId === caseId && step.roleId === roleId;
            return (
              <li key={step.n}>
                <button type="button" className={active ? 'step active' : 'step'} onClick={() => onTour(step)} disabled={busy}>
                  <span>{step.n}</span>
                  <strong>{step.title}</strong>
                  <small>{step.text}</small>
                </button>
              </li>
            );
          })}
        </ol>
      </section>

      <section className="workspace" id="workspace">
        <aside className="panel cases">
          <h2>Role</h2>
          <div className="roles" role="radiogroup" aria-label="Employee role">
            {business.roles.map((item) => (
              <button
                key={item.id}
                type="button"
                role="radio"
                aria-checked={item.id === role.id}
                data-testid={`role-${item.id}`}
                className={item.id === role.id ? 'role selected' : 'role'}
                disabled={busy}
                onClick={() => selectRole(item.id)}
              >
                <strong>{item.title}</strong>
                <span>Refund limit {eurLimit(item.limits.refund_limit_eur)}</span>
              </button>
            ))}
          </div>
          {actor ? (
            <p className="actor">
              Signed in as <strong>{actor.displayName}</strong>
              <span>{actor.id}</span>
            </p>
          ) : null}

          <h2>Cases</h2>
          <div className="case-list">
            {scenario.demoCases.map((item) => (
              <button
                key={item.id}
                type="button"
                data-testid={`case-${item.id}`}
                className={item.id === selected?.id ? 'case selected' : 'case'}
                disabled={busy}
                onClick={() => selectCase(item)}
              >
                <strong>{item.title}</strong>
                <span>{item.blurb}</span>
              </button>
            ))}
          </div>
        </aside>

        <section className="panel conversation" aria-label="Conversation">
          <div className="panel-bar">
            <h2>Conversation</h2>
            <button type="button" data-testid="run-case" onClick={() => void onRun()} disabled={busy || !selected}>
              {phase === 'running' ? 'Working…' : phase === 'awaiting_confirmation' ? 'Waiting for confirmation' : 'Run case'}
            </button>
          </div>
          {result ? (
            <p className={`decision decision-${result.decision}`} data-testid="decision">
              <strong>{result.decision}</strong>
              <span>{result.ruleId ? `Rule ${result.ruleId}` : result.stopReason}</span>
            </p>
          ) : (
            <p className="hint">
              {selected
                ? `Ticket: “${selected.employeeMessage}”`
                : 'Choose a case.'}
            </p>
          )}
          <div className="log" ref={logRef} aria-live="polite">
            {messages.length === 0 ? (
              <p className="empty">Run the selected case. The agent looks up records, retrieves policy, then executes, escalates, refuses, or asks.</p>
            ) : (
              messages.map((message) => (
                <article key={message.id} className={`bubble ${message.kind}`}>
                  <p className="who">{message.kind === 'employee' ? actor?.displayName ?? 'Employee' : message.kind === 'agent' ? 'Ops Agent' : 'Session'}</p>
                  <p>{message.text}</p>
                </article>
              ))
            )}
            {proposal ? (
              <article className="confirm" data-testid="confirm-card">
                <h3>Confirmation required · {proposal.tool}</h3>
                <p>This action cannot be undone inside the case. It is a mock refund: nothing is sent to a payment network.</p>
                {typeof proposal.input.amount_eur === 'number' ? (
                  <p className="amount">€{proposal.input.amount_eur.toFixed(2)}</p>
                ) : null}
                <ul className="clauses">
                  {proposal.citations.map((clause) => (
                    <li key={clause.clauseId}>
                      <strong>
                        {clause.clauseId} · {clause.title}
                      </strong>
                      <span>{clause.text}</span>
                    </li>
                  ))}
                </ul>
                <div className="confirm-actions">
                  <button type="button" data-testid="approve-refund" onClick={() => answer('approved')}>
                    Approve refund
                  </button>
                  <button type="button" className="ghost" data-testid="decline-refund" onClick={() => answer('rejected')}>
                    Do not refund
                  </button>
                </div>
              </article>
            ) : null}
          </div>
        </section>

        <aside className="panel trace" id="audit-panel" ref={traceRef}>
          <h2>This session</h2>
          <h3>Tool trace</h3>
          {tools.length === 0 ? (
            <p className="empty">No tools called yet.</p>
          ) : (
            <ol className="trace-list">
              {tools.map((call, index) => (
                <li key={`${call.tool}-${index}`}>
                  <div className="trace-top">
                    <strong>{call.tool}</strong>
                    <span className={call.ok ? 'ok' : 'bad'}>{call.ok ? 'ok' : call.error?.code ?? 'error'}</span>
                  </div>
                  <p>{callSummary(call)}</p>
                </li>
              ))}
            </ol>
          )}
          <h3>Audit</h3>
          {audit.length === 0 ? (
            <p className="empty">The audit is written as the case runs: actor, tools, cited clauses, and the decision.</p>
          ) : (
            <div className="audit-list" data-testid="audit-list">
              {audit.map((event) => (
                <details key={event.id} {...(event.kind === 'decision' ? { open: true } : {})}>
                  <summary>
                    <span className={`kind kind-${event.kind}`}>{labelKind(event.kind)}</span>
                    {event.summary}
                  </summary>
                  <p className="meta">
                    {event.actor.displayName} · {event.actor.roleId} · {event.at}
                  </p>
                  {event.idempotencyKey ? <p className="mono">{event.idempotencyKey}</p> : null}
                  {event.decision ? <p className="meta">Decision: {event.decision}</p> : null}
                  {event.citations && event.citations.length > 0 ? (
                    <ul className="clauses">
                      {event.citations.map((clause) => (
                        <li key={clause.clauseId}>
                          <strong>
                            {clause.clauseId} · {clause.title}
                          </strong>
                          <span>{clause.text}</span>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                  {event.input !== undefined ? <pre>{pretty(event.input)}</pre> : null}
                  {event.output !== undefined ? <pre>{pretty(event.output)}</pre> : null}
                  {event.error ? <pre>{pretty(event.error)}</pre> : null}
                </details>
              ))}
            </div>
          )}
        </aside>
      </section>

      <section className="panel evals" id="eval-panel">
        <div className="panel-bar">
          <div>
            <h2>Eval suite</h2>
            <p data-testid="eval-summary">
              {evalStatus === 'running'
                ? 'Running gold cases…'
                : `${passed} of ${evalResults.length} passed. Same checks as the automated test run: execute, escalate, refuse, and ask.`}
            </p>
          </div>
          <button type="button" data-testid="rerun-evals" onClick={() => setEvalNonce((value) => value + 1)} disabled={evalStatus === 'running'}>
            Re-run evals
          </button>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Case</th>
                <th>Role</th>
                <th>Expected</th>
                <th>Actual</th>
                <th>Result</th>
              </tr>
            </thead>
            <tbody>
              {evalResults.map((item) => (
                <tr key={item.evalCase.id}>
                  <td>
                    <strong>{item.evalCase.title}</strong>
                    <span>{item.evalCase.description}</span>
                    {!item.pass ? (
                      <span className="fail-detail">
                        {item.checks
                          .filter((check) => !check.pass)
                          .map((check) => `${check.name}: ${check.detail}`)
                          .join(' · ')}
                      </span>
                    ) : null}
                  </td>
                  <td>{item.evalCase.roleId}</td>
                  <td>{item.evalCase.expected.decision}</td>
                  <td>{item.decision}</td>
                  <td className={item.pass ? 'pass' : 'fail'}>{item.pass ? 'Pass' : 'Fail'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <footer>
        <p>
          Sample Marketplace is fictional. Tools and policy text are synthetic. The planner on this page is deterministic and has no path for a model credential. Add a scenario pack to change the task, or a business config to change roles and limits, without rewriting the loop.
        </p>
      </footer>
    </div>
  );
}

function callSummary(call: ToolCallRecord): string {
  if (!call.ok) return call.error?.message ?? 'The tool failed.';
  if (call.output && typeof call.output === 'object' && 'summary' in call.output) {
    const summary = (call.output as { summary?: unknown }).summary;
    if (typeof summary === 'string' && summary.length > 0) return summary;
  }
  if (call.confirmation === 'approved') return 'Confirmed, then completed.';
  if (call.confirmation === 'rejected') return 'Confirmation declined.';
  return 'Completed.';
}

function labelKind(kind: AuditEvent['kind']): string {
  switch (kind) {
    case 'session_start':
      return 'Session';
    case 'tool_call':
      return 'Tool';
    case 'policy_retrieval':
      return 'Policy';
    case 'confirmation':
      return 'Confirm';
    case 'decision':
      return 'Decision';
    case 'permission_denied':
      return 'Denied';
    case 'policy_required':
      return 'Policy';
    case 'budget_stop':
      return 'Budget';
    default:
      return kind;
  }
}
