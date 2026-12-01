import type { AuditEvent, ProposedAction, RunResult, ToolCallRecord, TraceEvent, WorkflowSnapshot } from '../core/types';
import { findStep, isSceneId, type RoleSlot, type SceneId } from './guide';

export type Phase = 'idle' | 'running' | 'awaiting_confirmation' | 'done';

export interface RunSlot {
  phase: Phase;
  tools: ToolCallRecord[];
  audit: AuditEvent[];
  trace: TraceEvent[];
  workflow: WorkflowSnapshot | null;
  result: RunResult | null;
  proposal: ProposedAction | null;
  error: boolean;
}

export interface SessionState {
  sceneId: SceneId;
  cursor: string;
  nudge: boolean;
  typed: Record<string, string>;
  agent: RunSlot;
  lead: RunSlot;
}

export type SessionAction =
  | { type: 'selectScene'; sceneId: string }
  | { type: 'advance'; stepId: string; typed?: string }
  | { type: 'nudge' }
  | { type: 'reset' }
  | { type: 'restart' }
  | { type: 'tool'; roleId: RoleSlot; record: ToolCallRecord }
  | { type: 'audit'; roleId: RoleSlot; event: AuditEvent }
  | { type: 'trace'; roleId: RoleSlot; event: TraceEvent }
  | { type: 'workflow'; roleId: RoleSlot; workflow: WorkflowSnapshot }
  | { type: 'proposal'; roleId: RoleSlot; proposal: ProposedAction }
  | { type: 'finish'; roleId: RoleSlot; result: RunResult }
  | { type: 'fail'; roleId: RoleSlot };

export function emptySlot(): RunSlot {
  return {
    phase: 'idle',
    tools: [],
    audit: [],
    trace: [],
    workflow: null,
    result: null,
    proposal: null,
    error: false,
  };
}

function runningSlot(): RunSlot {
  return { ...emptySlot(), phase: 'running' };
}

function initialFor(sceneId: SceneId): SessionState {
  return {
    sceneId,
    cursor: 'intro',
    nudge: false,
    typed: {},
    agent: emptySlot(),
    lead: emptySlot(),
  };
}

export function initialSession(): SessionState {
  return initialFor('withinLimit');
}

export function isRunning(state: SessionState): boolean {
  return state.agent.phase === 'running' || state.lead.phase === 'running';
}

function slotOf(state: SessionState, role: RoleSlot): RunSlot {
  return role === 'lead' ? state.lead : state.agent;
}

function put(state: SessionState, role: RoleSlot, slot: RunSlot): SessionState {
  return role === 'lead' ? { ...state, lead: slot } : { ...state, agent: slot };
}

function live(slot: RunSlot): boolean {
  return slot.phase === 'running' || slot.phase === 'awaiting_confirmation';
}

export function canAdvance(state: SessionState, stepId: string): boolean {
  const step = findStep(state.sceneId, stepId);
  const current = findStep(state.sceneId, state.cursor);
  if (!step || !current || !current.next.includes(stepId)) return false;
  const slot = slotOf(state, step.role);
  if (slot.phase === 'running') return false;
  if (step.effect === 'start') return slot.phase === 'idle';
  if (step.effect === 'approve' || step.effect === 'reject') {
    return slot.phase === 'awaiting_confirmation' && slot.proposal !== null;
  }
  if (step.effect === 'switch-lead') return state.agent.phase === 'done' && state.lead.phase === 'idle';
  return slot.phase === 'done' || slot.phase === 'awaiting_confirmation';
}

export function reduceSession(state: SessionState, action: SessionAction): SessionState {
  switch (action.type) {
    case 'selectScene': {
      if (!isSceneId(action.sceneId) || action.sceneId === state.sceneId) return state;
      return initialFor(action.sceneId);
    }
    case 'advance': {
      const step = findStep(state.sceneId, action.stepId);
      if (!step || !canAdvance(state, action.stepId)) return state;
      const typed = action.typed ? { ...state.typed, [action.stepId]: action.typed } : state.typed;
      const base: SessionState = { ...state, cursor: step.id, nudge: false, typed };
      if (step.effect === 'start') return put(base, step.role, runningSlot());
      if (step.effect === 'switch-lead') return put(base, 'lead', emptySlot());
      if (step.effect === 'approve' || step.effect === 'reject') {
        const slot = slotOf(base, step.role);
        return put(base, step.role, { ...slot, proposal: null, phase: 'running' });
      }
      return base;
    }
    case 'nudge':
      return { ...state, nudge: true };
    case 'reset':
      return initialFor(state.sceneId);
    case 'restart':
      return initialSession();
    case 'tool':
    case 'audit':
    case 'trace':
    case 'workflow':
    case 'proposal':
    case 'finish':
    case 'fail':
      return reduceRun(state, action);
    default:
      return state;
  }
}

function reduceRun(state: SessionState, action: Exclude<SessionAction, { type: 'selectScene' } | { type: 'advance' } | { type: 'nudge' } | { type: 'reset' } | { type: 'restart' }>): SessionState {
  const role = action.roleId;
  const slot = slotOf(state, role);
  if (action.type === 'finish') {
    if (slot.phase === 'idle') return state;
    return put(state, role, {
      phase: 'done',
      error: false,
      proposal: null,
      result: action.result,
      tools: action.result.calls,
      audit: action.result.audit,
      trace: action.result.trace ?? [],
      workflow: action.result.workflow ?? slot.workflow,
    });
  }
  if (action.type === 'fail') {
    if (slot.phase === 'idle') return state;
    return put(state, role, { ...slot, phase: 'done', error: true, proposal: null });
  }
  if (!live(slot)) return state;
  if (action.type === 'tool') return put(state, role, { ...slot, tools: [...slot.tools, action.record] });
  if (action.type === 'audit') return put(state, role, { ...slot, audit: [...slot.audit, action.event] });
  if (action.type === 'trace') return put(state, role, { ...slot, trace: [...slot.trace, action.event] });
  if (action.type === 'workflow') {
    const awaiting = action.workflow.status === 'awaiting_confirmation' && slot.proposal !== null;
    return put(state, role, {
      ...slot,
      workflow: action.workflow,
      phase: awaiting ? 'awaiting_confirmation' : slot.phase,
    });
  }
  return put(state, role, { ...slot, proposal: action.proposal, phase: 'awaiting_confirmation' });
}
