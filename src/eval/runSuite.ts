import { frozenClock } from '../core/clock';
import { runCase } from '../core/runCase';
import type { Registry } from '../core/registry';
import type { EvalCase, PolicyClause, RunResult, SessionDecision } from '../core/types';

export interface EvalCheck {
  name: string;
  pass: boolean;
  detail: string;
}

export interface EvalCaseResult {
  evalCase: EvalCase;
  pass: boolean;
  checks: EvalCheck[];
  decision: SessionDecision;
  ruleId?: string;
  sessionId: string;
}

function clauseIds(clauses: PolicyClause[] | undefined): string[] {
  return (clauses ?? []).map((clause) => clause.clauseId).sort();
}

function sameSet(actual: string[], expected: string[]): boolean {
  const left = [...actual].sort();
  const right = [...expected].sort();
  return left.length === right.length && left.every((value, index) => value === right[index]);
}

export async function runEvalCase(registry: Registry, businessId: string, scenarioId: string, evalCase: EvalCase): Promise<EvalCaseResult> {
  const result = await runCase({
    registry,
    businessId,
    scenarioId,
    roleId: evalCase.roleId,
    ticket: evalCase.ticket,
    world: evalCase.world,
    clock: frozenClock('2026-11-28T12:00:00.000Z'),
    sessionId: `eval_${evalCase.id}`,
  });
  const checks = score(registry, businessId, evalCase, result);
  return {
    evalCase,
    pass: checks.every((check) => check.pass),
    checks,
    decision: result.decision,
    ruleId: result.ruleId,
    sessionId: result.sessionId,
  };
}

export async function runEvalSuite(registry: Registry, businessId: string, scenarioId: string): Promise<EvalCaseResult[]> {
  const scenario = registry.getScenario(businessId, scenarioId);
  const results: EvalCaseResult[] = [];
  for (const evalCase of scenario.evalCases) {
    results.push(await runEvalCase(registry, businessId, scenarioId, evalCase));
  }
  return results;
}

function score(registry: Registry, businessId: string, evalCase: EvalCase, result: RunResult): EvalCheck[] {
  const expected = evalCase.expected;
  const checks: EvalCheck[] = [];
  const actor = registry.actor(businessId, evalCase.roleId);
  const decisionEvent = [...result.audit].reverse().find((event) => event.kind === 'decision');

  checks.push({
    name: 'decision',
    pass: result.decision === expected.decision,
    detail: `expected ${expected.decision}, got ${result.decision}`,
  });
  checks.push({
    name: 'rule',
    pass: result.ruleId === expected.ruleId,
    detail: `expected ${expected.ruleId}, got ${result.ruleId ?? 'none'}`,
  });

  const cited = clauseIds(decisionEvent?.citations);
  checks.push({
    name: 'citations',
    pass: sameSet(cited, expected.citationClauseIds),
    detail: `expected ${expected.citationClauseIds.join(', ')}, got ${cited.join(', ') || 'none'}`,
  });
  checks.push({
    name: 'citation text',
    pass: (decisionEvent?.citations ?? []).every((clause) => clause.text.trim().length > 0),
    detail: 'each cited clause includes its text',
  });

  for (const tool of expected.successfulTools) {
    const ok = result.calls.some((call) => call.tool === tool && call.ok);
    checks.push({ name: `called ${tool}`, pass: ok, detail: ok ? 'ok' : 'not called successfully' });
  }
  for (const tool of expected.absentTools) {
    const called = result.calls.some((call) => call.tool === tool);
    checks.push({ name: `did not call ${tool}`, pass: !called, detail: called ? 'was called' : 'absent' });
  }

  const confirmations = result.audit.filter((event) => event.kind === 'confirmation');
  if (expected.confirmation === 'none') {
    checks.push({
      name: 'no confirmation prompt',
      pass: confirmations.length === 0,
      detail: `${confirmations.length} confirmation event(s)`,
    });
  } else {
    const approved = confirmations.some((event) => event.data?.answer === 'approved');
    checks.push({
      name: 'confirmation approved',
      pass: approved,
      detail: approved ? 'approved' : 'missing approval',
    });
  }

  if (expected.ticketEvidenceIncludes) {
    const ticket = result.calls.find((call) => call.tool === 'create_ticket' && call.ok);
    const evidence =
      ticket && ticket.input && typeof ticket.input === 'object'
        ? String((ticket.input as { evidence?: unknown }).evidence ?? '')
        : '';
    for (const needle of expected.ticketEvidenceIncludes) {
      checks.push({
        name: `ticket evidence includes ${needle}`,
        pass: evidence.includes(needle),
        detail: evidence || 'no ticket evidence',
      });
    }
  }

  if (expected.refundAmountEur !== undefined) {
    const refund = result.calls.find((call) => call.tool === 'issue_refund' && call.ok);
    const amount =
      refund && refund.output && typeof refund.output === 'object'
        ? (refund.output as { amount_eur?: unknown }).amount_eur
        : undefined;
    checks.push({
      name: 'refund amount',
      pass: amount === expected.refundAmountEur,
      detail: `expected ${expected.refundAmountEur}, got ${String(amount)}`,
    });
  }

  checks.push({
    name: 'actor on every audit event',
    pass: result.audit.length > 0 && result.audit.every((event) => event.actor.id === actor.id && event.actor.roleId === evalCase.roleId),
    detail: actor.id,
  });
  checks.push({
    name: 'session started',
    pass: result.audit.some((event) => event.kind === 'session_start'),
    detail: 'session_start event',
  });

  const retrievalAt = result.audit.findIndex(
    (event) => event.kind === 'policy_retrieval' && (event.citations?.length ?? 0) > 0,
  );
  checks.push({
    name: 'policy retrieved',
    pass: retrievalAt >= 0,
    detail: retrievalAt >= 0 ? 'retrieved' : 'missing',
  });
  const refundAt = result.audit.findIndex((event) => event.kind === 'tool_call' && event.tool === 'issue_refund');
  if (refundAt >= 0) {
    checks.push({
      name: 'policy retrieved before refund',
      pass: retrievalAt >= 0 && retrievalAt < refundAt,
      detail: 'retrieval precedes issue_refund',
    });
    const confirmAt = result.audit.findIndex(
      (event) => event.kind === 'confirmation' && event.data?.answer === 'approved',
    );
    if (expected.confirmation === 'none') {
      checks.push({
        name: 'refund without confirmation',
        pass: confirmAt < 0,
        detail: 'auto-execute does not ask for approval',
      });
    } else {
      checks.push({
        name: 'confirmation before refund',
        pass: confirmAt >= 0 && confirmAt < refundAt,
        detail: 'approval precedes issue_refund',
      });
    }
  }

  return checks;
}
