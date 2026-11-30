import type { AuditEvent, ProposedAction, RunResult, ToolCallRecord, TraceEvent, WorkflowSnapshot } from '../core/types';

export const GUIDED_STEPS = [
  { n: 1, key: 'execute', caseId: 'dup-36', roleId: 'agent' },
  { n: 2, key: 'escalate', caseId: 'dup-128', roleId: 'agent' },
  { n: 3, key: 'lead', caseId: 'dup-128', roleId: 'lead' },
  { n: 4, key: 'refuse', caseId: 'already-refunded', roleId: 'agent' },
  { n: 5, key: 'review', caseId: null, roleId: null },
] as const;

export type GuidedStep = (typeof GUIDED_STEPS)[number];

export type Phase = 'idle' | 'running' | 'awaiting_confirmation' | 'done';

export interface SessionState {
  caseId: string;
  roleId: string;
  phase: Phase;
  tools: ToolCallRecord[];
  audit: AuditEvent[];
  trace: TraceEvent[];
  workflow: WorkflowSnapshot | null;
  result: RunResult | null;
  proposal: ProposedAction | null;
  error: boolean;
  focusStep: number | null;
  inspectorTab: 'trace' | 'audit';
  inspectorOpen: boolean;
}

export type SessionAction =
  | { type: 'selectCase'; caseId: string }
  | { type: 'selectRole'; roleId: string }
  | { type: 'applyStep'; step: GuidedStep }
  | { type: 'reset' }
  | { type: 'restart' }
  | { type: 'start' }
  | { type: 'tool'; record: ToolCallRecord }
  | { type: 'audit'; event: AuditEvent }
  | { type: 'trace'; event: TraceEvent }
  | { type: 'workflow'; workflow: WorkflowSnapshot }
  | { type: 'proposal'; proposal: ProposedAction }
  | { type: 'confirmSent' }
  | { type: 'finish'; result: RunResult }
  | { type: 'fail' }
  | { type: 'inspector'; tab?: 'trace' | 'audit'; open?: boolean };

export function initialSession(): SessionState {
  return {
    caseId: 'dup-36',
    roleId: 'agent',
    phase: 'idle',
    tools: [],
    audit: [],
    trace: [],
    workflow: null,
    result: null,
    proposal: null,
    error: false,
    focusStep: null,
    inspectorTab: 'trace',
    inspectorOpen: false,
  };
}

export function isBusy(state: SessionState): boolean {
  return state.phase === 'running' || state.phase === 'awaiting_confirmation';
}

function cleared(state: SessionState): SessionState {
  return {
    ...state,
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

function live(state: SessionState): boolean {
  return state.phase === 'running' || state.phase === 'awaiting_confirmation';
}

export function reduceSession(state: SessionState, action: SessionAction, knownCaseIds: readonly string[]): SessionState {
  switch (action.type) {
    case 'selectCase':
      if (!knownCaseIds.includes(action.caseId) || action.caseId === state.caseId) return state;
      return { ...cleared(state), caseId: action.caseId, focusStep: null };
    case 'selectRole':
      if (action.roleId === state.roleId) return state;
      return { ...cleared(state), roleId: action.roleId, focusStep: null };
    case 'applyStep':
      if (action.step.n === 5) {
        return { ...state, focusStep: 5, inspectorTab: 'audit', inspectorOpen: true };
      }
      if (!action.step.caseId || !action.step.roleId) return state;
      return {
        ...cleared(state),
        caseId: action.step.caseId,
        roleId: action.step.roleId,
        focusStep: null,
        inspectorTab: 'trace',
        inspectorOpen: false,
      };
    case 'reset':
      return cleared(state);
    case 'restart':
      return initialSession();
    case 'start':
      return { ...cleared(state), phase: 'running' };
    case 'tool':
      if (!live(state)) return state;
      return { ...state, tools: [...state.tools, action.record] };
    case 'audit':
      if (!live(state)) return state;
      return { ...state, audit: [...state.audit, action.event] };
    case 'trace':
      if (!live(state)) return state;
      return { ...state, trace: [...state.trace, action.event] };
    case 'workflow':
      if (!live(state)) return state;
      return {
        ...state,
        workflow: action.workflow,
        phase: action.workflow.status === 'awaiting_confirmation' ? 'awaiting_confirmation' : state.phase,
      };
    case 'proposal':
      if (!live(state)) return state;
      return { ...state, proposal: action.proposal, phase: 'awaiting_confirmation' };
    case 'confirmSent':
      return { ...state, proposal: null, phase: 'running' };
    case 'finish':
      if (state.phase === 'idle') return state;
      return {
        ...state,
        phase: 'done',
        error: false,
        proposal: null,
        result: action.result,
        tools: action.result.calls,
        audit: action.result.audit,
        trace: action.result.trace ?? [],
        workflow: action.result.workflow ?? state.workflow,
      };
    case 'fail':
      return { ...state, phase: 'done', error: true, proposal: null };
    case 'inspector':
      return {
        ...state,
        inspectorTab: action.tab ?? state.inspectorTab,
        inspectorOpen: action.open ?? state.inspectorOpen,
      };
    default:
      return state;
  }
}

export function activeStep(state: SessionState): number | null {
  if (state.focusStep === 5) return 5;
  const match = GUIDED_STEPS.find((step) => step.caseId === state.caseId && step.roleId === state.roleId);
  return match ? match.n : null;
}
