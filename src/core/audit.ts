import type { Actor, AuditEvent, AuditSink } from './types';
import type { Clock } from './clock';

export function createSessionAudit(args: { clock: Clock; sessionId: string; actor: Actor }): {
  sink: AuditSink;
  event: (partial: Omit<AuditEvent, 'id' | 'at' | 'sessionId' | 'actor'>) => AuditEvent;
  snapshot: () => AuditEvent[];
} {
  const events: AuditEvent[] = [];
  let sequence = 0;
  const sink: AuditSink = {
    write(event) {
      events.push(event);
    },
    snapshot(sessionId) {
      if (!sessionId || sessionId === args.sessionId) return [...events];
      return [];
    },
  };
  return {
    sink,
    snapshot() {
      return sink.snapshot(args.sessionId);
    },
    event(partial) {
      sequence += 1;
      const event: AuditEvent = {
        ...partial,
        id: `${args.sessionId}_aud_${sequence}`,
        at: args.clock.now(),
        sessionId: args.sessionId,
        actor: args.actor,
      };
      sink.write(event);
      return event;
    },
  };
}
