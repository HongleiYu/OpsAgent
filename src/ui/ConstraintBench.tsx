import { useState } from 'react';
import { demoMarketplace } from '../config/demoMarketplace';
import { harborGoods } from '../config/harborGoods';
import { frozenClock } from '../core/clock';
import { autoApprove } from '../core/confirmation';
import { PLATFORM_DEFAULTS, previewBusinessEdit } from '../core/platform';
import { createRegistry } from '../core/registry';
import { runCase } from '../core/runCase';
import { projectRunStream } from '../core/stream';
import type { LocaleId } from '../locales';
import type { BusinessConfig, FaultKind, PlanProposal, RunResult } from '../core/types';
import { orderExceptions } from '../scenarios/orderExceptions/pack';
import { AS_OF } from '../scenarios/orderExceptions/constants';
import { demoCases } from '../scenarios/orderExceptions/cases';
import { buildWorld, withFault, type CaseWorld } from '../scenarios/orderExceptions/world';
import { requestPlan } from './llmClient';
import { readPlannerMode } from './plannerMode';
import { useI18n } from './i18n';
import { localizePersonNames, localizeVisible } from './personNames';

type BenchCase = 'auto' | 'confirm' | 'lead';
type FaultChoice = 'none' | FaultKind;

const FAULTS: FaultChoice[] = ['none', 'query_timeout', 'uncertain_result', 'duplicate_request', 'state_change_after_confirm', 'tool_error'];

function sourceWorld(id: BenchCase): { roleId: 'agent' | 'lead'; world: CaseWorld; orderId: string; message: string } {
  if (id === 'lead') {
    return {
      roleId: 'lead',
      orderId: 'A10240',
      message: 'Order A10240 was charged twice. Please refund the duplicate.',
      world: buildWorld({
        orderId: 'A10240',
        amountEur: 240,
        deliveredAt: '2026-11-18T12:00:00.000Z',
        buyerRef: 'buyer-2400',
        itemSummary: 'Ceramic lamp',
      }),
    };
  }
  const demo = demoCases.find((item) => item.id === (id === 'auto' ? 'dup-36' : 'confirm-42'));
  if (!demo || !demo.ticket.orderId) throw new Error('Missing bench case');
  return {
    roleId: 'agent',
    orderId: demo.ticket.orderId,
    message: demo.ticket.message,
    world: demo.world as CaseWorld,
  };
}

export function ConstraintBench() {
  const { locale, m } = useI18n();
  const mode = readPlannerMode();
  const [businessId, setBusinessId] = useState(demoMarketplace.id);
  const [benchCase, setBenchCase] = useState<BenchCase>('confirm');
  const [fault, setFault] = useState<FaultChoice>('none');
  const [draftInput, setDraftInput] = useState('50');
  const [staged, setStaged] = useState<BusinessConfig | null>(null);
  const [draftError, setDraftError] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<RunResult | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [plan, setPlan] = useState<PlanProposal | null>(null);

  const published = businessId === harborGoods.id ? harborGoods : demoMarketplace;
  const activeBusiness = staged && staged.id === published.id ? staged : published;

  function stageDraft() {
    const amount = Number(draftInput);
    const version = `${published.version}+draft`;
    const next = previewBusinessEdit(published, amount, version);
    if (!next.ok) {
      setDraftError(next.error);
      return;
    }
    setDraftError(null);
    setStaged(next.business);
  }

  async function run() {
    setRunning(true);
    setFailure(null);
    setPlan(null);
    const spec = sourceWorld(benchCase);
    const ticket = { caseId: `bench-${benchCase}`, orderId: spec.orderId, message: spec.message };
    let accepted: PlanProposal | null = null;
    if (mode === 'llm') {
      const proposed = await requestPlan(ticket, spec.roleId);
      if (!proposed.ok) {
        setFailure(proposed.error);
        setResult(null);
        setPlan(null);
        setRunning(false);
        return;
      }
      accepted = proposed.plan;
      setPlan(accepted);
    }
    const registry = createRegistry(
      [demoMarketplace, harborGoods].map((item) => (item.id === activeBusiness.id ? activeBusiness : item)),
      [orderExceptions],
    );
    const world = fault === 'none' ? spec.world : withFault(spec.world, fault);
    const runResult = await runCase({
      registry,
      businessId: activeBusiness.id,
      scenarioId: orderExceptions.id,
      roleId: spec.roleId,
      ticket,
      world,
      clock: frozenClock(AS_OF),
      sessionId: `bench_${benchCase}_${activeBusiness.version}`,
      plannerMode: mode,
      plan: accepted,
      confirmation: autoApprove,
    });
    setResult({ ...runResult, plan: accepted ?? runResult.plan ?? null });
    setRunning(false);
  }

  const pinned = result?.pinned;
  const confirmation = result?.audit.find((event) => event.kind === 'confirmation');
  const bound = confirmation?.data;
  const stream = result ? projectRunStream(result) : [];

  return (
    <section className="constraint-bench" data-testid="constraint-bench">
      <header>
        <h2>{m.lab.title}</h2>
        <p>{m.lab.lede}</p>
        <p className="notice" data-testid="planner-mode">
          {m.planner.label}: {mode === 'llm' ? m.planner.llm : m.planner.mock}
        </p>
        <p>{m.lab.synthetic}</p>
      </header>
      <div className="eval-filters">
        <label>
          {m.lab.business}
          <select
            aria-label={m.lab.business}
            value={businessId}
            onChange={(event) => {
              setBusinessId(event.target.value);
              setStaged(null);
            }}
          >
            <option value={demoMarketplace.id}>{demoMarketplace.displayName}</option>
            <option value={harborGoods.id}>{harborGoods.displayName}</option>
          </select>
        </label>
        <label>
          {m.eval.casesTitle}
          <select aria-label={m.eval.casesTitle} value={benchCase} onChange={(event) => setBenchCase(event.target.value as BenchCase)}>
            <option value="auto">{m.lab.cases.auto}</option>
            <option value="confirm">{m.lab.cases.confirm}</option>
            <option value="lead">{m.lab.cases.lead}</option>
          </select>
        </label>
        <label>
          {m.lab.fault}
          <select aria-label={m.lab.fault} value={fault} onChange={(event) => setFault(event.target.value as FaultChoice)}>
            {FAULTS.map((item) => (
              <option key={item} value={item}>
                {item === 'none' ? m.lab.faultNone : item}
              </option>
            ))}
          </select>
        </label>
        <label>
          {m.lab.confirmBand}
          <input aria-label={m.lab.confirmBand} value={draftInput} onChange={(event) => setDraftInput(event.target.value)} />
        </label>
        <button type="button" className="ghost" onClick={stageDraft}>
          {m.lab.applyDraft}
        </button>
        <button type="button" data-testid="run-constraint" onClick={() => void run()} disabled={running}>
          {running ? m.lab.running : m.lab.run}
        </button>
      </div>
      {draftError ? <p className="fail">{draftError || m.lab.capError}</p> : null}
      <p>{m.lab.draftNote}</p>
      {failure ? (
        <p className="fail" data-testid="llm-failure">
          {m.planner.failed} {failure}
        </p>
      ) : null}
      {plan ? (
        <p data-testid="llm-plan">
          {m.lab.plan}: {localizePersonNames(plan.intent, locale)}. {m.lab.planIgnored}
        </p>
      ) : null}
      {!result && !failure ? <p>{m.lab.noRun}</p> : null}
      <div className="config-grid" data-testid="config-view">
        <article>
          <h3>{m.lab.configTitle}</h3>
          <p>
            {m.lab.platform}: {PLATFORM_DEFAULTS.id}@{PLATFORM_DEFAULTS.version}; cap €{PLATFORM_DEFAULTS.caps.refund_limit_eur}
          </p>
          <p>
            {m.lab.business}: {pinned ? `${pinned.business.id}@${pinned.business.version}` : `${activeBusiness.displayName}@${activeBusiness.version}`}
          </p>
          <p>
            {m.lab.scenario}: {pinned ? `${pinned.scenario.id}@${pinned.scenario.version}` : `${orderExceptions.id}@${orderExceptions.version}`}
          </p>
          <p>
            {m.lab.context}: {pinned ? `${pinned.run.runId} · ${pinned.run.roleId} · ${pinned.run.plannerMode} · case ${pinned.run.caseVersion}` : m.lab.preview}
          </p>
        </article>
        <article>
          <h3>{m.lab.preview}</h3>
          <p>
            {activeBusiness.id}@{activeBusiness.version}; confirm €
            {activeBusiness.roles.find((role) => role.id === 'agent')?.limits.refund_confirm_eur}
          </p>
          {pinned ? (
            <p>
              {m.lab.frozen}: {pinned.business.id}@{pinned.business.version} · {pinned.run.runId}
            </p>
          ) : null}
          <p>
            {m.lab.binding}:{' '}
            {bound
              ? `${m.lab.amount} ${String(bound.amount ?? '')}; ${m.lab.reason} ${String(bound.reason ?? '')}; ${m.lab.order} ${String(bound.orderId ?? '')}; ${m.lab.actor} ${String(bound.actorId ?? '')}; ${m.lab.key} ${String(bound.idempotencyKey ?? '')}`
              : m.eval.detail.none}
          </p>
        </article>
      </div>
      <h3>{m.stream.title}</h3>
      <ol className="event-stream" data-testid="constraint-stream">
        {stream.map((item) => (
          <li key={item.id} data-kind={item.kind}>
            <strong>{m.stream[item.kind]}</strong> {localizePersonNames(item.summary, locale)}
          </li>
        ))}
      </ol>
      {result ? (
        <p>
          {result.decision} · {result.ruleId ?? m.eval.detail.none} · {result.pinned?.run.runId}
        </p>
      ) : null}
      {result ? (
        <button type="button" data-testid="export-constraint-audit" onClick={() => downloadAudit(result, locale)}>
          {m.lab.export}
        </button>
      ) : null}
    </section>
  );
}

function downloadAudit(run: RunResult, locale: LocaleId) {
  const body = localizeVisible(
    {
      synthetic: true,
      runId: run.pinned?.run.runId ?? run.sessionId,
      pinned: run.pinned ?? null,
      decision: run.decision,
      audit: run.audit,
      calls: run.calls,
      plan: run.plan ?? null,
    },
    locale,
  );
  const blob = new Blob([JSON.stringify(body, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${body.runId}.json`;
  link.click();
  URL.revokeObjectURL(url);
}
