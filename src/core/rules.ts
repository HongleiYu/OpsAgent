import { getPath, renderTemplate, resolveInput } from './path';
import { evaluatePredicate, evaluateWhen, type EvalContext } from './predicates';
import type { DecisionRule, EffectSpec, PlannerView, PolicyClause, ProcessDefinition } from './types';

export function toolOutputs(view: PlannerView): EvalContext['tools'] {
  const tools: EvalContext['tools'] = {};
  for (const call of view.calls) {
    tools[call.tool] = { output: call.output, ok: call.ok };
  }
  return tools;
}

export function templateContext(
  view: PlannerView,
  citations: PolicyClause[],
  decision?: string,
): Record<string, unknown> {
  return {
    ticket: view.ticket,
    role: view.role,
    actor: view.actor,
    tools: toolOutputs(view),
    citation_ids: citations.map((clause) => clause.clauseId).join(', '),
    decision: decision ?? '',
  };
}

export function selectCitations(all: PolicyClause[], tags: string[]): PolicyClause[] {
  return all.filter((clause) => clause.tags.some((tag) => tags.includes(tag)));
}

export interface RuleSelection {
  rule: DecisionRule | null;
  signals: Record<string, boolean>;
  /** Clauses the winning rule cites. Retrieval does not choose the decision. */
  cited: PolicyClause[];
}

/**
 * Authoritative rule pick. Signals come from tool facts and role limits.
 * Retrieved clauses are filtered down to the rule's cite tags afterwards.
 */
export function selectRule(process: ProcessDefinition, view: PlannerView): RuleSelection {
  const signalContext: EvalContext = {
    ticket: view.ticket,
    role: view.role,
    actor: view.actor,
    tools: toolOutputs(view),
    citation_ids: view.citations.map((clause) => clause.clauseId).join(', '),
  };
  const signals: Record<string, boolean> = {};
  for (const signal of process.signals) {
    signals[signal.id] = evaluatePredicate(signal.when, signalContext);
  }
  const rule = process.decisions.find((candidate) => evaluateWhen(candidate.when, signals)) ?? null;
  return {
    rule,
    signals,
    cited: rule ? selectCitations(view.citations, rule.citeTags) : [],
  };
}

export type BuiltEffect =
  | { skipped: true }
  | { skipped: false; missing: string }
  | { skipped: false; input: Record<string, unknown>; purpose: string; proposal?: string };

export function buildEffect(
  effect: EffectSpec,
  view: PlannerView,
  cited: PolicyClause[],
  decision: string,
): BuiltEffect {
  const context = templateContext(view, cited, decision);
  if (effect.skipIf && getPath(context, effect.skipIf.path) === effect.skipIf.equals) {
    return { skipped: true };
  }
  const resolved = resolveInput(effect.input, context);
  if (!resolved.ok) return { skipped: false, missing: resolved.missing };
  return {
    skipped: false,
    input: resolved.input,
    purpose: renderTemplate(effect.purpose, context),
    proposal: effect.proposal ? renderTemplate(effect.proposal, context) : undefined,
  };
}

export function renderDecision(rule: DecisionRule, view: PlannerView, cited: PolicyClause[]): string {
  return renderTemplate(rule.message, templateContext(view, cited, rule.decision));
}
