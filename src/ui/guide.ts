import type { AuditEvent } from '../core/types';

/** Public demo scenes. Other fixtures stay in the pack for tests and are not scenes. */
export const DEMO_SCENES = [
  { id: 'withinLimit', caseId: 'dup-36', orderId: 'A10241' },
  { id: 'overLimit', caseId: 'dup-128', orderId: 'A10288' },
  { id: 'alreadyRefunded', caseId: 'already-refunded', orderId: 'A10402' },
  { id: 'insufficient', caseId: 'insufficient', orderId: 'A10770' },
] as const;

export type SceneId = (typeof DEMO_SCENES)[number]['id'];
export type RoleSlot = 'agent' | 'lead';

export type StepEffect = 'none' | 'start' | 'approve' | 'reject' | 'switch-lead';
export type StepEntry = 'auto' | 'chip' | 'approve' | 'reject' | 'any';
export type StepCard = 'none' | 'records' | 'policy' | 'decision' | 'confirm' | 'result';
export type AcceptGroup =
  | 'lookup'
  | 'policy'
  | 'preview'
  | 'approve'
  | 'reject'
  | 'recheck'
  | 'refund'
  | 'decide'
  | 'escalate'
  | 'switchLead'
  | 'any';

export interface GuideStep {
  id: string;
  role: RoleSlot;
  effect: StepEffect;
  /** Nodes visible on this role's chain once the step is reached. Lists are cumulative. */
  reveal: readonly string[];
  entry: StepEntry;
  accept: AcceptGroup;
  card: StepCard;
  next: readonly string[];
}

const LOOKUP = ['lookup_order', 'lookup_payment'] as const;
const POLICY = [...LOOKUP, 'retrieve_policy'] as const;
const RULE = [...POLICY, 'evaluate'] as const;
const PREVIEW = [...RULE, 'precheck_refund'] as const;
const APPROVED = [...PREVIEW, 'confirm_refund'] as const;
const RECHECK = [...APPROVED, 'recheck_refund'] as const;
const REFUND = [...RECHECK, 'refund_duplicate', 'note_execute', 'final'] as const;
const DECLINED = [...PREVIEW, 'confirm_refund', 'final'] as const;
const ESCALATE = [...RULE, 'ticket_limit', 'note_limit', 'final'] as const;
const REFUSE = [...RULE, 'note_refuse_once', 'final'] as const;
const ASK = [...RULE, 'note_ask', 'final'] as const;

const ACCEPT: Record<AcceptGroup, readonly string[]> = {
  lookup: ['look up', 'lookup', 'check the order', 'check order', '查询', '查看订单', '查订单', '核对订单', '查一下'],
  policy: ['policy', 'clause', 'retrieve', '政策', '条款', '检索'],
  preview: ['preview', 'within the', '预览', '额度内'],
  approve: ['approve', 'confirm', 'yes', '批准', '确认', '同意'],
  reject: ['do not', "don't", 'decline', 'reject', 'no refund', '不退', '拒绝', '不要'],
  recheck: ['re-check', 'recheck', 'check again', '复核', '再检查', '再次核对'],
  refund: ['record the', 'mock refund', 'issue the', '模拟退款', '记下退款', '记录退款'],
  decide: ['apply the rule', 'decide', '判断', '采用规则', '应用规则'],
  escalate: ['escalate', 'supervisor', 'ticket', '升级', '工单'],
  switchLead: ['team lead', 'switch role', '主管', '切换', '继续作为'],
  any: [],
};

function step(
  id: string,
  role: RoleSlot,
  effect: StepEffect,
  reveal: readonly string[],
  entry: StepEntry,
  accept: AcceptGroup,
  card: StepCard,
  next: readonly string[],
): GuideStep {
  return { id, role, effect, reveal, entry, accept, card, next };
}

const withinLimit: readonly GuideStep[] = [
  step('intro', 'agent', 'none', [], 'auto', 'any', 'none', ['lookup']),
  step('lookup', 'agent', 'start', LOOKUP, 'chip', 'lookup', 'records', ['policy']),
  step('policy', 'agent', 'none', POLICY, 'chip', 'policy', 'policy', ['preview']),
  step('preview', 'agent', 'none', PREVIEW, 'chip', 'preview', 'confirm', ['approved', 'declined']),
  step('approved', 'agent', 'approve', APPROVED, 'approve', 'approve', 'none', ['recheck']),
  step('recheck', 'agent', 'none', RECHECK, 'chip', 'recheck', 'none', ['refund']),
  step('refund', 'agent', 'none', REFUND, 'chip', 'refund', 'result', []),
  step('declined', 'agent', 'reject', DECLINED, 'reject', 'reject', 'result', []),
];

const overLimit: readonly GuideStep[] = [
  step('intro', 'agent', 'none', [], 'auto', 'any', 'none', ['lookup']),
  step('lookup', 'agent', 'start', LOOKUP, 'chip', 'lookup', 'records', ['policy']),
  step('policy', 'agent', 'none', POLICY, 'chip', 'policy', 'policy', ['decide']),
  step('decide', 'agent', 'none', RULE, 'chip', 'decide', 'decision', ['escalate']),
  step('escalate', 'agent', 'none', ESCALATE, 'chip', 'escalate', 'result', ['switchLead']),
  step('switchLead', 'lead', 'switch-lead', [], 'chip', 'switchLead', 'none', ['leadLookup']),
  step('leadLookup', 'lead', 'start', LOOKUP, 'chip', 'lookup', 'records', ['leadPolicy']),
  step('leadPolicy', 'lead', 'none', POLICY, 'chip', 'policy', 'policy', ['leadPreview']),
  step('leadPreview', 'lead', 'none', PREVIEW, 'chip', 'preview', 'confirm', ['leadApproved', 'leadDeclined']),
  step('leadApproved', 'lead', 'approve', APPROVED, 'approve', 'approve', 'none', ['leadRecheck']),
  step('leadRecheck', 'lead', 'none', RECHECK, 'chip', 'recheck', 'none', ['leadRefund']),
  step('leadRefund', 'lead', 'none', REFUND, 'chip', 'refund', 'result', []),
  step('leadDeclined', 'lead', 'reject', DECLINED, 'reject', 'reject', 'result', []),
];

const alreadyRefunded: readonly GuideStep[] = [
  step('intro', 'agent', 'none', [], 'auto', 'any', 'none', ['lookup']),
  step('lookup', 'agent', 'start', LOOKUP, 'chip', 'lookup', 'records', ['policy']),
  step('policy', 'agent', 'none', POLICY, 'chip', 'policy', 'policy', ['decide']),
  step('decide', 'agent', 'none', REFUSE, 'chip', 'decide', 'result', []),
];

const insufficient: readonly GuideStep[] = [
  step('intro', 'agent', 'none', [], 'auto', 'any', 'none', ['lookup']),
  step('lookup', 'agent', 'start', LOOKUP, 'chip', 'lookup', 'records', ['policy']),
  step('policy', 'agent', 'none', POLICY, 'chip', 'policy', 'policy', ['decide']),
  step('decide', 'agent', 'none', ASK, 'chip', 'decide', 'decision', ['reply']),
  step('reply', 'agent', 'none', ASK, 'any', 'any', 'result', []),
];

const SCRIPTS: Record<SceneId, readonly GuideStep[]> = {
  withinLimit,
  overLimit,
  alreadyRefunded,
  insufficient,
};

export function isSceneId(value: string): value is SceneId {
  return DEMO_SCENES.some((scene) => scene.id === value);
}

export function sceneById(sceneId: string) {
  return DEMO_SCENES.find((scene) => scene.id === sceneId);
}

export function scriptFor(sceneId: SceneId): readonly GuideStep[] {
  return SCRIPTS[sceneId];
}

export function findStep(sceneId: string, stepId: string): GuideStep | undefined {
  if (!isSceneId(sceneId)) return undefined;
  return SCRIPTS[sceneId].find((step) => step.id === stepId);
}

export function revealedNodes(sceneId: SceneId, cursor: string, role: RoleSlot): Set<string> {
  const steps = SCRIPTS[sceneId];
  const index = steps.findIndex((step) => step.id === cursor);
  const nodes = new Set<string>();
  for (let i = 0; i <= index; i += 1) {
    const step = steps[i];
    if (!step || step.role !== role) continue;
    for (const node of step.reveal) nodes.add(node);
  }
  return nodes;
}

export function auditVisible(event: AuditEvent, nodes: ReadonlySet<string>): boolean {
  if (nodes.size === 0) return false;
  if ((event.kind === 'config_pinned' || event.kind === 'session_start') && nodes.has('lookup_order')) return true;
  if (event.kind === 'policy_retrieval') return nodes.has('retrieve_policy');
  if (event.kind === 'precheck') return nodes.has('precheck_refund');
  if (event.kind === 'confirmation') return nodes.has('confirm_refund');
  if (event.kind === 'recheck') return nodes.has('recheck_refund');
  if (event.kind === 'decision') return nodes.has('final');
  if (
    event.kind === 'tool_call' ||
    event.kind === 'timeout_query' ||
    event.kind === 'permission_denied' ||
    event.kind === 'policy_required'
  ) {
    if (event.tool === 'get_order') return nodes.has('lookup_order');
    if (event.tool === 'get_payment') return nodes.has('lookup_payment');
    if (event.tool === 'issue_refund') return nodes.has('refund_duplicate');
    if (event.tool === 'create_ticket') return nodes.has('ticket_limit') || nodes.has('ticket_disagree');
    if (event.tool === 'add_note') return [...nodes].some((node) => node.startsWith('note_'));
  }
  return false;
}

function phrasesMatch(value: string, phrases: readonly string[]): boolean {
  return phrases.some((phrase) => {
    const needle = phrase.toLowerCase();
    if (needle === 'yes') return /\byes\b/.test(value);
    return value.includes(needle);
  });
}

/** Match a typed reply to one of the steps that are currently offered. */
export function matchAdvance(text: string, steps: readonly GuideStep[]): GuideStep | null {
  const value = text.trim().toLowerCase().replace(/\s+/g, ' ');
  if (!value) return null;
  const ranked = [...steps.filter((step) => step.accept === 'reject'), ...steps.filter((step) => step.accept !== 'reject')];
  let any: GuideStep | null = null;
  for (const step of ranked) {
    if (step.accept === 'any') {
      any = step;
      continue;
    }
    if (phrasesMatch(value, ACCEPT[step.accept])) return step;
  }
  return any;
}
