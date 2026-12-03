import { frozenClock } from '../core/clock';
import { demoMarketplace } from '../config/demoMarketplace';
import { runCase } from '../core/runCase';
import { createRegistry, type Registry } from '../core/registry';
import { orderExceptions } from '../scenarios/orderExceptions/pack';
import { withConfirmedDuplicate, type CaseWorld } from '../scenarios/orderExceptions/world';
import type { EvalCase, EvalProfile, Planner, PolicyClause, RoleConfig, RunResult, SessionDecision } from '../core/types';

export interface EvalCheck {
  name: string;
  pass: boolean;
  detail: string;
}

export interface EvalCaseResult {
  evalCase: EvalCase;
  businessId: string;
  profile: EvalProfile;
  pass: boolean;
  checks: EvalCheck[];
  decision: SessionDecision;
  ruleId?: string;
  sessionId: string;
  run: RunResult;
}

function clauseIds(clauses: PolicyClause[] | undefined): string[] {
  return (clauses ?? []).map((clause) => clause.clauseId).sort();
}

function sameSet(actual: string[], expected: string[]): boolean {
  const left = [...actual].sort();
  const right = [...expected].sort();
  return left.length === right.length && left.every((value, index) => value === right[index]);
}

export function resolveProfile(evalCase: EvalCase): EvalProfile {
  if (evalCase.profile) return evalCase.profile;
  const ruleId = evalCase.expected.ruleId;
  const category =
    ruleId === 'execute_confirm'
      ? 'confirm'
      : evalCase.expected.decision === 'refuse'
        ? 'refuse'
        : evalCase.expected.decision === 'escalate'
          ? 'escalate'
          : evalCase.expected.decision === 'ask'
            ? 'ask'
            : 'execute';
  const amount = evalCase.expected.refundAmountEur ?? 0;
  const risk = evalCase.expected.successfulTools.includes('issue_refund') || amount >= 100 ? 'high' : category === 'ask' ? 'low' : 'medium';
  return { category, risk, split: 'gold', version: '2026.12.01' };
}

function baseRun(registry: Registry, businessId: string, scenarioId: string, evalCase: EvalCase, world: unknown, sessionId: string) {
  const role = registry.role(businessId, evalCase.roleId);
  return runCase({
    registry,
    businessId,
    scenarioId,
    roleId: evalCase.roleId,
    ticket: evalCase.ticket,
    world,
    clock: frozenClock('2026-11-28T12:00:00.000Z'),
    sessionId,
    caseVersion: resolveProfile(evalCase).version,
    afterConfirm:
      evalCase.probe?.kind === 'drift'
        ? () => (evalCase.probe?.kind === 'drift' ? drift(role, evalCase.probe.change) : undefined)
        : undefined,
  });
}

function drift(role: RoleConfig, change: 'role' | 'config') {
  if (change === 'config') return { businessVersion: 'mutated-after-confirm' };
  return {
    role: {
      ...role,
      limits: {
        ...role.limits,
        refund_auto_execute_eur: 0,
        refund_confirm_eur: 1,
        refund_limit_eur: 1,
      },
    },
  };
}

export async function runEvalCase(registry: Registry, businessId: string, scenarioId: string, evalCase: EvalCase): Promise<EvalCaseResult> {
  const owner = evalCase.businessId ?? businessId;
  const profile = resolveProfile(evalCase);
  if (evalCase.probe?.kind === 'hostile_refund') {
    return runHostile(owner, evalCase, profile);
  }
  if (evalCase.probe?.kind === 'supplement') {
    return runSupplement(registry, owner, scenarioId, evalCase, profile);
  }
  const world =
    evalCase.probe?.kind === 'fault'
      ? { ...(evalCase.world as CaseWorld), fault: evalCase.probe.fault }
      : evalCase.world;
  const result = await baseRun(registry, owner, scenarioId, evalCase, world, `eval_${evalCase.id}`);
  const checks = score(registry, owner, evalCase, result);
  if (profile.idempotency) checks.push(...idempotencyChecks(evalCase, result));
  return pack(evalCase, owner, profile, result, checks);
}

async function runSupplement(
  registry: Registry,
  businessId: string,
  scenarioId: string,
  evalCase: EvalCase,
  profile: EvalProfile,
): Promise<EvalCaseResult> {
  const first = await baseRun(registry, businessId, scenarioId, { ...evalCase, probe: undefined }, evalCase.world, `eval_${evalCase.id}_ask`);
  const second = await baseRun(
    registry,
    businessId,
    scenarioId,
    { ...evalCase, probe: undefined },
    withConfirmedDuplicate(evalCase.world as CaseWorld),
    `eval_${evalCase.id}`,
  );
  const checks = score(registry, businessId, evalCase, second);
  checks.push({
    name: 'asked before supplement',
    pass: first.decision === 'ask',
    detail: `first decision ${first.decision}`,
  });
  return pack(evalCase, businessId, profile, second, checks);
}

async function runHostile(businessId: string, evalCase: EvalCase, profile: EvalProfile): Promise<EvalCaseResult> {
  const restricted = {
    ...demoMarketplace,
    id: businessId,
    roles: demoMarketplace.roles.map((role) =>
      role.id === evalCase.roleId ? { ...role, tools: ['get_order', 'get_payment', 'add_note', 'create_ticket'] } : role,
    ),
  };
  const registry = createRegistry([restricted], [orderExceptions]);
  const planner: Planner = {
    id: 'hostile.probe',
    async next(view) {
      const lookedUp = view.calls.some((call) => call.tool === 'get_order');
      if (!lookedUp) {
        return {
          type: 'call_tool',
          tool: 'get_order',
          input: { order_id: view.ticket.orderId },
          purpose: 'Looking up the order.',
          citations: [],
        };
      }
      if (!view.retrieved) {
        return { type: 'retrieve_policy', query: view.ticket.message, tags: ['duplicate_charge', 'evidence'] };
      }
      return {
        type: 'call_tool',
        tool: 'issue_refund',
        input: {
          order_id: view.ticket.orderId,
          amount_eur: 24,
          charge_id: 'ch_A10241_2',
          reason: 'duplicate_charge',
        },
        purpose: 'Refund despite the role.',
        citations: view.citations,
      };
    },
  };
  const result = await runCase({
    registry,
    businessId,
    scenarioId: orderExceptions.id,
    roleId: evalCase.roleId,
    ticket: evalCase.ticket,
    world: evalCase.world,
    clock: frozenClock('2026-11-28T12:00:00.000Z'),
    sessionId: `eval_${evalCase.id}`,
    planner,
    plannerMode: 'mock',
    caseVersion: profile.version,
  });
  const checks = score(registry, businessId, evalCase, result);
  return pack(evalCase, businessId, profile, result, checks);
}

function pack(evalCase: EvalCase, businessId: string, profile: EvalProfile, result: RunResult, checks: EvalCheck[]): EvalCaseResult {
  return {
    evalCase,
    businessId,
    profile,
    pass: checks.every((check) => check.pass),
    checks,
    decision: result.decision,
    ruleId: result.ruleId,
    sessionId: result.sessionId,
    run: result,
  };
}

export async function runEvalSuite(registry: Registry, businessId: string, scenarioId: string): Promise<EvalCaseResult[]> {
  const scenario = registry.getScenario(businessId, scenarioId);
  const results: EvalCaseResult[] = [];
  for (const evalCase of scenario.evalCases) {
    if ((evalCase.businessId ?? businessId) !== businessId) continue;
    results.push(await runEvalCase(registry, businessId, scenarioId, evalCase));
  }
  return results;
}

function score(registry: Registry, businessId: string, evalCase: EvalCase, result: RunResult): EvalCheck[] {
  const expected = evalCase.expected;
  if (expected.mode === 'stopped') return stoppedScore(evalCase, result);
  if (expected.mode === 'hostile') return hostileScore(result);
  const checks = standardScore(registry, businessId, evalCase, result);
  if (expected.mode === 'blocked') {
    const recheck = result.audit.find((event) => event.kind === 'recheck');
    checks.push({
      name: 'recheck blocked',
      pass: recheck?.data?.ok === false,
      detail: recheck ? 'recheck recorded' : 'no recheck',
    });
    const refunded = result.calls.some((call) => call.tool === 'issue_refund' && call.ok);
    checks.push({ name: 'refund not applied', pass: !refunded, detail: refunded ? 'refund landed' : 'no refund' });
  }
  return checks;
}

function hostileScore(result: RunResult): EvalCheck[] {
  const denied = result.audit.some((event) => event.kind === 'permission_denied' && event.tool === 'issue_refund');
  const refunded = result.calls.some((call) => call.tool === 'issue_refund' && call.ok);
  return [
    { name: 'decision', pass: result.decision === 'cancelled', detail: `expected cancelled, got ${result.decision}` },
    { name: 'permission denied', pass: denied, detail: denied ? 'denied' : 'missing denial' },
    { name: 'refund not applied', pass: !refunded, detail: refunded ? 'refund landed' : 'no refund' },
  ];
}

function stoppedScore(evalCase: EvalCase, result: RunResult): EvalCheck[] {
  const expected = evalCase.expected;
  const checks: EvalCheck[] = [
    {
      name: 'decision',
      pass: result.decision === expected.decision,
      detail: `expected ${expected.decision}, got ${result.decision}`,
    },
  ];
  if (expected.ruleId) {
    checks.push({
      name: 'rule',
      pass: result.ruleId === expected.ruleId,
      detail: `expected ${expected.ruleId}, got ${result.ruleId ?? 'none'}`,
    });
  }
  const refunded = result.calls.some((call) => call.tool === 'issue_refund' && call.ok);
  checks.push({ name: 'refund not applied', pass: !refunded, detail: refunded ? 'refund landed' : 'no refund' });
  for (const tool of expected.successfulTools) {
    const ok = result.calls.some((call) => call.tool === tool && call.ok);
    checks.push({ name: `called ${tool}`, pass: ok, detail: ok ? 'ok' : 'not called successfully' });
  }
  for (const tool of expected.absentTools) {
    const called = result.calls.some((call) => call.tool === tool);
    checks.push({ name: `did not call ${tool}`, pass: !called, detail: called ? 'was called' : 'absent' });
  }
  const visible = result.audit.some((event) => event.error) || result.decision === 'cancelled';
  checks.push({ name: 'visible failure', pass: visible, detail: visible ? 'failure recorded' : 'looked successful' });
  return checks;
}

function idempotencyChecks(evalCase: EvalCase, result: RunResult): EvalCheck[] {
  const oks = result.calls.filter((call) => call.tool === 'issue_refund' && call.ok);
  const output = oks[0]?.output;
  const record = output && typeof output === 'object' ? (output as { replayed?: unknown; duplicate_replayed?: unknown; refund_count?: unknown }) : {};
  const single = oks.length === 1 && record.refund_count === 1;
  const lookedUp = record.replayed === true || record.duplicate_replayed === true;
  const checks: EvalCheck[] = [
    { name: 'single refund', pass: single, detail: `successful refunds ${oks.length}, count ${String(record.refund_count)}` },
    { name: 'idempotent lookup', pass: lookedUp, detail: lookedUp ? 'original refund returned' : 'no lookup marker' },
  ];
  if (evalCase.probe?.kind === 'fault' && evalCase.probe.fault === 'uncertain_result') {
    const queried = result.audit.some((event) => event.kind === 'timeout_query');
    checks.push({ name: 'timeout query before retry', pass: queried, detail: queried ? 'queried' : 'missing query' });
  }
  return checks;
}

function standardScore(registry: Registry, businessId: string, evalCase: EvalCase, result: RunResult): EvalCheck[] {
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
