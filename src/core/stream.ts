import type { AuditEvent, RunResult, TraceEvent } from './types';

export type StreamKind =
  | 'plan'
  | 'tool_request'
  | 'tool_result'
  | 'rule_hit'
  | 'permission_check'
  | 'waiting_for_confirmation'
  | 'recheck'
  | 'execute'
  | 'failure'
  | 'recovery'
  | 'audit';

export interface StreamEvent {
  id: string;
  kind: StreamKind;
  summary: string;
  ok?: boolean;
}

function fromTrace(event: TraceEvent): StreamEvent | null {
  if (event.step === 'decide') {
    return { id: event.id, kind: 'rule_hit', summary: event.summary, ok: Boolean(event.data?.ruleId) };
  }
  if (event.step === 'precheck') {
    return { id: event.id, kind: 'permission_check', summary: event.summary, ok: event.ok };
  }
  if (event.step === 'confirm') {
    return { id: event.id, kind: 'waiting_for_confirmation', summary: event.summary, ok: event.ok };
  }
  if (event.step === 'recheck') {
    return { id: event.id, kind: 'recheck', summary: event.summary, ok: event.ok };
  }
  if (event.step === 'timeout_query') {
    return { id: event.id, kind: 'recovery', summary: event.summary, ok: false };
  }
  if (event.step === 'tool') {
    const phase = event.data?.phase;
    if (phase === 'request') {
      return { id: event.id, kind: 'tool_request', summary: event.summary, ok: undefined };
    }
    const replayed =
      event.ok === true && typeof event.data?.replayed === 'boolean' ? event.data.replayed : false;
    if (replayed) {
      return { id: event.id, kind: 'recovery', summary: event.summary, ok: true };
    }
    if (event.tool === 'issue_refund' && event.ok) {
      return { id: event.id, kind: 'execute', summary: event.summary, ok: true };
    }
    if (event.ok === false) {
      return { id: event.id, kind: 'failure', summary: event.summary, ok: false };
    }
    return { id: event.id, kind: 'tool_result', summary: event.summary, ok: event.ok };
  }
  return null;
}

function fromAudit(event: AuditEvent): StreamEvent | null {
  if (event.kind === 'plan') return { id: event.id, kind: 'plan', summary: event.summary, ok: !event.error };
  if (event.kind === 'permission_denied') return { id: event.id, kind: 'permission_check', summary: event.summary, ok: false };
  if (event.kind === 'confirmation') {
    return { id: event.id, kind: 'waiting_for_confirmation', summary: event.summary, ok: event.data?.answer === 'approved' };
  }
  if (event.kind === 'recheck') return { id: event.id, kind: 'recheck', summary: event.summary, ok: event.data?.ok === true };
  if (event.kind === 'timeout_query') return { id: event.id, kind: 'recovery', summary: event.summary, ok: false };
  if (event.kind === 'tool_call' && event.tool === 'issue_refund' && !event.error) {
    return { id: event.id, kind: 'execute', summary: event.summary, ok: true };
  }
  if (event.error || event.kind === 'budget_stop') return { id: event.id, kind: 'failure', summary: event.summary, ok: false };
  return { id: event.id, kind: 'audit', summary: event.summary };
}

/** Key steps for one run, derived from the trace and the audit. Nothing is invented. */
export function projectStream(args: { trace?: TraceEvent[]; audit?: AuditEvent[] }): StreamEvent[] {
  const events: StreamEvent[] = [];
  for (const event of args.trace ?? []) {
    const projected = fromTrace(event);
    if (projected) events.push(projected);
  }
  if (events.length === 0) {
    for (const event of args.audit ?? []) {
      const projected = fromAudit(event);
      if (projected) events.push(projected);
    }
  } else {
    for (const event of args.audit ?? []) {
      if (event.kind === 'plan' || event.kind === 'decision' || event.kind === 'config_pinned') {
        const projected = fromAudit(event);
        if (projected) events.push(projected);
      }
    }
  }
  return events;
}

export function projectRunStream(result: Pick<RunResult, 'trace' | 'audit'>): StreamEvent[] {
  return projectStream({ trace: result.trace, audit: result.audit });
}
