import { fill, messagesFor, type LocaleId, type Messages } from '../locales';
import { auditVisible, findStep, revealedNodes, sceneById, scriptFor, type GuideStep, type SceneId } from './guide';
import { presentRun, type SessionView } from './present';
import { canAdvance, type SessionState } from './session';

export interface ChatMessage {
  id: string;
  role: 'assistant' | 'user' | 'customer' | 'system';
  text: string;
  card: GuideStep['card'];
  runRole: 'agent' | 'lead';
}

export interface GuidePrompt {
  chips: { id: string; label: string; enabled: boolean }[];
  approve: { id: string; label: string; enabled: boolean } | null;
  reject: { id: string; label: string; enabled: boolean } | null;
  placeholder: string;
  enabled: boolean;
}

export interface GuideView {
  sceneId: SceneId;
  caseId: string;
  orderId: string;
  purpose: string;
  kicker: string;
  roleId: 'agent' | 'lead';
  roleTitle: string;
  messages: ChatMessage[];
  prompt: GuidePrompt | null;
  done: string | null;
  trace: SessionView['trace'];
  audit: SessionView['audit'];
  workflowLabel: string | null;
  chainCaption: string;
  runs: { agent: SessionView; lead: SessionView };
}

function sceneCopy(sceneId: SceneId, m: Messages): Record<string, string> {
  return m.guide.scenes[sceneId] as unknown as Record<string, string>;
}

function chipLabel(step: GuideStep, m: Messages): string {
  if (step.entry === 'approve') return m.workspace.approve;
  if (step.entry === 'reject') return m.workspace.reject;
  const chips = m.guide.chips as unknown as Record<string, string>;
  return chips[step.id] ?? step.id;
}

function enrich(text: string, card: GuideStep['card'], view: SessionView, m: Messages): string {
  if (card === 'records' && view.records.state !== 'ready') return m.guide.working;
  if (card === 'policy' && view.policies.length === 0) return m.guide.working;
  if (card === 'decision') {
    if (view.decision.state === 'empty' || view.decision.state === 'working') return m.guide.working;
    return `${fill(m.guide.decisionLine, { label: view.decision.label, reason: view.decision.reason })} ${text}`;
  }
  if (card === 'confirm' && !view.confirmation && view.preview.state !== 'ready') return m.guide.working;
  if (card === 'result') {
    if (view.result.state !== 'ready' && view.result.state !== 'error') return m.guide.working;
    return view.result.detail ? `${view.result.detail} ${text}` : text;
  }
  return text;
}

export function presentGuide(state: SessionState, locale: LocaleId): GuideView {
  const m = messagesFor(locale);
  const scene = sceneById(state.sceneId);
  const sceneId = state.sceneId;
  const caseId = scene?.caseId ?? 'dup-36';
  const orderId = scene?.orderId ?? '';
  const copy = sceneCopy(sceneId, m);
  const agentView = presentRun(caseId, 'agent', state.agent, locale);
  const leadView = presentRun(caseId, 'lead', state.lead, locale);
  const current = findStep(sceneId, state.cursor);
  const roleId = current?.role ?? 'agent';
  const activeView = roleId === 'lead' ? leadView : agentView;
  const nodes = revealedNodes(sceneId, state.cursor, roleId);
  const panel = presentRun(caseId, roleId, roleId === 'lead' ? state.lead : state.agent, locale, {
    nodes,
    audit: (event) => auditVisible(event, nodes),
  });
  const identity = roleId === 'lead' ? leadView : agentView;
  const messages: ChatMessage[] = [
    {
      id: 'signed-in',
      role: 'system',
      text: fill(m.guide.signedIn, { name: identity.actorName, role: identity.roleTitle, amount: identity.refundLimitLabel }),
      card: 'none',
      runRole: roleId,
    },
    {
      id: 'flow',
      role: 'assistant',
      text: m.guide.how,
      card: 'none',
      runRole: 'agent',
    },
    {
      id: 'customer',
      role: 'customer',
      text: agentView.customerRequest,
      card: 'none',
      runRole: 'agent',
    },
  ];

  const steps = scriptFor(sceneId);
  const end = steps.findIndex((step) => step.id === state.cursor);
  for (let index = 1; index <= end; index += 1) {
    const step = steps[index];
    if (!step) continue;
    const view = step.role === 'lead' ? leadView : agentView;
    const typed = state.typed[step.id];
    messages.push({
      id: `${step.id}-user`,
      role: 'user',
      text: typed && typed.trim().length > 0 ? typed : chipLabel(step, m),
      card: 'none',
      runRole: step.role,
    });
    let text = copy[step.id] ?? '';
    if (step.id === 'reply' && typed) text = fill(m.guide.noted, { text: typed });
    else text = enrich(text, step.card, view, m);
    messages.push({
      id: `${step.id}-assistant`,
      role: 'assistant',
      text,
      card: step.card,
      runRole: step.role,
    });
  }
  if (state.nudge) {
    messages.push({ id: 'nudge', role: 'assistant', text: m.guide.nudge, card: 'none', runRole: roleId });
  }

  const upcoming = (current?.next ?? [])
    .map((id) => findStep(sceneId, id))
    .filter((step): step is GuideStep => Boolean(step));
  const promptSteps = upcoming.map((step) => ({
    id: step.id,
    label: chipLabel(step, m),
    enabled: canAdvance(state, step.id),
    entry: step.entry,
  }));
  const interactive = promptSteps.filter((step) => step.entry !== 'auto');
  const prompt: GuidePrompt | null =
    interactive.length === 0
      ? null
      : {
          chips: interactive.filter((step) => step.entry === 'chip' || step.entry === 'any'),
          approve: interactive.find((step) => step.entry === 'approve') ?? null,
          reject: interactive.find((step) => step.entry === 'reject') ?? null,
          placeholder: m.guide.placeholder,
          enabled: interactive.some((step) => step.enabled),
        };

  return {
    sceneId,
    caseId,
    orderId,
    purpose: copy.flow,
    kicker: copy.kicker,
    roleId,
    roleTitle: activeView.roleTitle,
    messages,
    prompt,
    done: prompt ? null : state.cursor === 'intro' ? null : m.guide.done,
    trace: panel.trace,
    audit: panel.audit,
    workflowLabel: panel.workflowLabel,
    chainCaption: fill(m.guide.chainCaption, { role: activeView.roleTitle }),
    runs: { agent: agentView, lead: leadView },
  };
}
