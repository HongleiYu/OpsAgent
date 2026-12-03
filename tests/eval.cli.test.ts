import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { runEvaluation } from '../src/eval/report';

describe('npm run eval', () => {
  it('writes a JSON artifact from the shared runner and fails closed', async () => {
    const report = await runEvaluation({ at: '2026-12-03T00:00:00.000Z', runId: 'eval_fixture' });
    const failed = report.results.filter((result) => !result.pass).map((result) => ({
      id: result.evalCase.id,
      decision: result.decision,
      checks: result.checks.filter((check) => !check.pass),
    }));
    mkdirSync('eval-results', { recursive: true });
    writeFileSync(
      'eval-results/latest.json',
      JSON.stringify(
        {
          runId: report.runId,
          at: report.at,
          datasetVersion: report.datasetVersion,
          plannerMode: report.plannerMode,
          label: report.label,
          platform: report.platform,
          businesses: report.businesses,
          scenario: report.scenario,
          metrics: report.metrics,
          passed: report.results.filter((result) => result.pass).length,
          total: report.results.length,
          failures: failed,
        },
        null,
        2,
      ),
    );
    expect(failed).toEqual([]);
    const saved = JSON.parse(readFileSync('eval-results/latest.json', 'utf8')) as { metrics: { sampleSize: number }; total: number };
    expect(saved.total).toBe(report.results.length);
    expect(saved.metrics.sampleSize).toBe(report.results.length);
    expect(saved.metrics.sampleSize).toBeGreaterThan(15);
  });
});
