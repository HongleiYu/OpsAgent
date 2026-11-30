import { renderTemplate, resolveInput } from './path';
import { buildEffect, renderDecision, selectRule, templateContext } from './rules';
import type { Planner, PlannerView, PolicyClause, ProcessDefinition, SessionDecision } from './types';

export { templateContext } from './rules';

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

      const selection = selectRule(process, view);
      if (!selection.rule) {
        return final(
          'ask',
          'No process rule matched this case. I will not execute an action.',
          baseCitations,
          'no_rule',
        );
      }

      const cited = selection.cited;
      const rule = selection.rule;

      for (const effect of rule.effects) {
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
        const built = buildEffect(effect, view, cited, rule.decision);
        if (built.skipped) continue;
        if (!('input' in built)) {
          return final(
            'ask',
            `I will not call ${effect.tool} because ${built.missing} is missing. The evidence is incomplete.`,
            cited,
            rule.id,
          );
        }
        return {
          type: 'call_tool',
          tool: effect.tool,
          input: built.input,
          purpose: built.purpose,
          proposalMessage: built.proposal,
          citations: cited,
        };
      }

      return final(rule.decision, renderDecision(rule, view, cited), cited, rule.id);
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
