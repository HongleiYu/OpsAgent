import { getPath, renderTemplate, resolveInput } from './path';
import { evaluatePredicate, evaluateWhen, type EvalContext } from './predicates';
import type { Planner, PlannerView, PolicyClause, ProcessDefinition, SessionDecision } from './types';

function toolOutputs(view: PlannerView): EvalContext['tools'] {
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

function evalContext(view: PlannerView, citations: PolicyClause[]): EvalContext {
  return {
    ticket: view.ticket,
    role: view.role,
    actor: view.actor,
    tools: toolOutputs(view),
    citation_ids: citations.map((clause) => clause.clauseId).join(', '),
  };
}

function selectCitations(all: PolicyClause[], tags: string[]): PolicyClause[] {
  return all.filter((clause) => clause.tags.some((tag) => tags.includes(tag)));
}

function lastAttemptFailed(view: PlannerView, tool: string): boolean {
  const attempts = view.calls.filter((call) => call.tool === tool);
  if (attempts.length === 0) return false;
  return !attempts.some((call) => call.ok);
}

/**
 * Deterministic planner. It walks the scenario process: investigate, retrieve
 * policy, then the first matching decision rule. It does not special-case
 * refunds; those rules are data on the pack.
 */
export function createMockPlanner(process: ProcessDefinition): Planner {
  return {
    id: 'mock.policy',
    async next(view) {
      const baseCitations = view.citations;
      const context = templateContext(view, baseCitations);

      for (const step of process.investigate) {
        const already = view.calls.some((call) => call.tool === step.tool);
        if (already) continue;
        const resolved = resolveInput(step.input, context);
        if (!resolved.ok) {
          return final('ask', `I could not look up records because ${resolved.missing} is missing.`, [], 'missing_input');
        }
        return {
          type: 'call_tool',
          tool: step.tool,
          input: resolved.input,
          purpose: renderTemplate(step.purpose, context),
          citations: [],
        };
      }

      if (!view.retrieved) {
        return {
          type: 'retrieve_policy',
          query: view.ticket.message,
          tags: process.retrievalTags,
        };
      }

      const signals: Record<string, boolean> = {};
      const signalContext = evalContext(view, baseCitations);
      for (const signal of process.signals) {
        signals[signal.id] = evaluatePredicate(signal.when, signalContext);
      }

      const rule = process.decisions.find((candidate) => evaluateWhen(candidate.when, signals));
      if (!rule) {
        return final(
          'ask',
          'No process rule matched this case. I will not execute an action.',
          baseCitations,
          'no_rule',
        );
      }

      const cited = selectCitations(baseCitations, rule.citeTags);
      const withDecision = templateContext(view, cited, rule.decision);

      for (const effect of rule.effects) {
        if (effect.skipIf && getPath(withDecision, effect.skipIf.path) === effect.skipIf.equals) {
          continue;
        }
        if (view.confirmations[effect.tool] === 'rejected') {
          return final(
            'cancelled',
            `Confirmation was declined for ${effect.tool}. The action was not executed.`,
            cited,
            rule.id,
          );
        }
        const succeeded = view.calls.some((call) => call.tool === effect.tool && call.ok);
        if (succeeded) continue;
        if (lastAttemptFailed(view, effect.tool)) {
          const failed = [...view.calls].reverse().find((call) => call.tool === effect.tool);
          return final(
            'cancelled',
            `${effect.tool} did not run. ${failed?.error?.message ?? 'The tool returned an error.'}`,
            cited,
            rule.id,
          );
        }
        const resolved = resolveInput(effect.input, withDecision);
        if (!resolved.ok) {
          return final(
            'ask',
            `I will not call ${effect.tool} because ${resolved.missing} is missing. The evidence is incomplete.`,
            cited,
            rule.id,
          );
        }
        return {
          type: 'call_tool',
          tool: effect.tool,
          input: resolved.input,
          purpose: renderTemplate(effect.purpose, withDecision),
          proposalMessage: effect.proposal ? renderTemplate(effect.proposal, withDecision) : undefined,
          citations: cited,
        };
      }

      return final(rule.decision, renderTemplate(rule.message, withDecision), cited, rule.id);
    },
  };
}

function final(
  decision: SessionDecision,
  message: string,
  citations: PolicyClause[],
  ruleId: string,
): {
  type: 'final';
  decision: SessionDecision;
  message: string;
  citations: PolicyClause[];
  ruleId: string;
} {
  return { type: 'final', decision, message, citations, ruleId };
}
