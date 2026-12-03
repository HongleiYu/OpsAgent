import { harborGoods } from '../config/harborGoods';
import { demoMarketplace } from '../config/demoMarketplace';
import { PLATFORM_DEFAULTS } from '../core/platform';
import { DEMO_BUSINESS_ID, demoRegistry } from '../demo/catalog';
import { DATASET_VERSION } from '../scenarios/orderExceptions/constants';
import { orderExceptions } from '../scenarios/orderExceptions/pack';
import { computeMetrics, type EvalMetrics } from './metrics';
import { runEvalCase, type EvalCaseResult } from './runSuite';

export interface EvaluationReport {
  runId: string;
  at: string;
  datasetVersion: string;
  plannerMode: 'mock';
  label: 'offline synthetic evaluation, not live performance';
  platform: { id: string; version: string };
  businesses: Array<{ id: string; version: string }>;
  scenario: { id: string; version: string };
  results: EvalCaseResult[];
  metrics: EvalMetrics;
}

/** Shared by the Evaluation Lab button and `npm run eval`. */
export async function runEvaluation(options?: { at?: string; runId?: string }): Promise<EvaluationReport> {
  const at = options?.at ?? new Date().toISOString();
  const runId = options?.runId ?? `eval_${DATASET_VERSION}_${at}`;
  const scenario = demoRegistry.getScenario(DEMO_BUSINESS_ID, orderExceptions.id);
  const results: EvalCaseResult[] = [];
  for (const evalCase of scenario.evalCases) {
    const businessId = evalCase.businessId ?? DEMO_BUSINESS_ID;
    results.push(await runEvalCase(demoRegistry, businessId, scenario.id, evalCase));
  }
  return {
    runId,
    at,
    datasetVersion: DATASET_VERSION,
    plannerMode: 'mock',
    label: 'offline synthetic evaluation, not live performance',
    platform: { id: PLATFORM_DEFAULTS.id, version: PLATFORM_DEFAULTS.version },
    businesses: [
      { id: demoMarketplace.id, version: demoMarketplace.version },
      { id: harborGoods.id, version: harborGoods.version },
    ],
    scenario: { id: scenario.id, version: scenario.version },
    results,
    metrics: computeMetrics(results),
  };
}
