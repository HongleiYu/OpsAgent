import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createRegistry } from '../src/core/registry';
import { runCase } from '../src/core/runCase';
import { createLlmPlanner } from '../src/core/llmPlanner';
import type { PlannerView, ScenarioPack } from '../src/core/types';
import { frozenClock } from '../src/core/clock';
import { DEMO_BUSINESS_ID, DEMO_SCENARIO_ID, demoRegistry } from '../src/demo/catalog';
import { runEvalSuite } from '../src/eval/runSuite';
import { demoMarketplace } from '../src/config/demoMarketplace';

function readTree(dir: string): string {
  return readdirSync(dir)
    .map((name) => {
      const path = join(dir, name);
      return statSync(path).isDirectory() ? readTree(path) : readFileSync(path, 'utf8');
    })
    .join('\n');
}

describe('order exception evals', () => {
  it('passes every gold case', async () => {
    const results = await runEvalSuite(demoRegistry, DEMO_BUSINESS_ID, DEMO_SCENARIO_ID);
    const failed = results
      .filter((result) => !result.pass)
      .map((result) => ({
        id: result.evalCase.id,
        decision: result.decision,
        checks: result.checks.filter((check) => !check.pass),
      }));
    expect(failed).toEqual([]);
    expect(results.length).toBeGreaterThanOrEqual(4);
  });

  it('changes the A10288 outcome when the role limit changes', async () => {
    const results = await runEvalSuite(demoRegistry, DEMO_BUSINESS_ID, DEMO_SCENARIO_ID);
    const agent = results.find((result) => result.evalCase.id === 'esc-agent-128');
    const lead = results.find((result) => result.evalCase.id === 'exec-lead-128');
    expect(agent?.decision).toBe('escalate');
    expect(lead?.decision).toBe('execute');
    expect(agent?.pass).toBe(true);
    expect(lead?.pass).toBe(true);
  });
});

describe('registry', () => {
  it('ships two businesses on one scenario pack and can load another without a core change', async () => {
    expect(demoRegistry.businesses.map((business) => business.id)).toEqual(['demo.marketplace', 'demo.harbor']);
    expect(demoRegistry.listScenarios(DEMO_BUSINESS_ID).map((scenario) => scenario.id)).toEqual(['order_exceptions']);
    expect(demoRegistry.listScenarios('demo.harbor').map((scenario) => scenario.id)).toEqual(['order_exceptions']);
    expect(demoRegistry.role(DEMO_BUSINESS_ID, 'agent').limits.refund_auto_execute_eur).toBe(30);
    expect(demoRegistry.role(DEMO_BUSINESS_ID, 'agent').limits.refund_confirm_eur).toBe(50);
    expect(demoRegistry.role(DEMO_BUSINESS_ID, 'agent').limits.refund_limit_eur).toBe(50);
    expect(demoRegistry.role(DEMO_BUSINESS_ID, 'lead').limits.refund_operate_eur).toBe(500);
    expect(demoRegistry.role(DEMO_BUSINESS_ID, 'lead').limits.refund_limit_eur).toBe(500);

    const otherBusiness = {
      ...demoMarketplace,
      id: 'demo.other',
      displayName: 'Other sample desk',
      roles: demoMarketplace.roles.map((role) => ({ ...role, limits: { refund_limit_eur: 10 } })),
    };
    const echoPack: ScenarioPack = {
      id: 'ping',
      version: 'test',
      businessId: 'demo.other',
      title: 'Ping',
      summary: 'A second pack used to prove the loader.',
      irreversible: [],
      parameterLimits: [],
      knowledge: [
        {
          docId: 'pol.ping',
          clauseId: 'PING-1',
          title: 'Ping',
          text: 'When the echo tool has run, ask the employee to confirm the text. Do not invent a refund.',
          tags: ['evidence'],
        },
      ],
      process: {
        budgets: { maxSteps: 8, maxToolCalls: 4 },
        retrievalTags: ['evidence'],
        investigate: [
          {
            tool: 'echo',
            purpose: 'Pinging the mock tool.',
            input: [{ field: 'text', value: 'hello' }],
          },
        ],
        signals: [],
        decisions: [
          {
            id: 'ask_after_echo',
            when: { op: 'always' },
            decision: 'ask',
            citeTags: ['evidence'],
            message: 'Echo returned {{tools.echo.output.text}}. Cited {{citation_ids}}.',
            effects: [],
          },
        ],
      },
      createTools: () => [
        {
          name: 'echo',
          description: 'Return the input text.',
          timeoutMs: 1000,
          irreversible: false,
          execute(input) {
            return { summary: `Echo ${String(input.text)}`, text: input.text };
          },
        },
      ],
      demoCases: [],
      evalCases: [],
    };
    const registry = createRegistry([demoMarketplace, otherBusiness], [echoPack]);
    const result = await runCase({
      registry,
      businessId: 'demo.other',
      scenarioId: 'ping',
      roleId: 'agent',
      ticket: { caseId: 'ping-1', orderId: null, message: 'ping' },
      world: {},
      clock: frozenClock('2026-11-28T12:00:00.000Z'),
    });
    expect(result.decision).toBe('ask');
    expect(result.ruleId).toBe('ask_after_echo');
    expect(result.calls.some((call) => call.tool === 'echo' && call.ok)).toBe(true);
    expect(result.citations.map((clause) => clause.clauseId)).toEqual(['PING-1']);
    expect(result.audit.some((event) => event.kind === 'tool_call' && event.tool === 'echo')).toBe(true);
  });
});

describe('public demo boundaries', () => {
  it('does not enable a live model or echo a credential', async () => {
    const planner = createLlmPlanner({
      provider: 'example',
      model: 'none',
      endpoint: 'https://example.invalid/v1',
      apiKey: 'super-secret-value',
    });
    await expect(planner.next({} as PlannerView)).rejects.toThrow(/no model client/);
    try {
      await planner.next({} as PlannerView);
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      expect(message).not.toContain('super-secret-value');
      expect(message).toContain('not completed with the mock planner');
    }
  });

  it('does not collect a model credential in the demo UI', () => {
    const source = `${readTree('src/ui')}\n${readFileSync('src/main.tsx', 'utf8')}`;
    expect(source.includes('apiKey')).toBe(false);
    expect(source.toLowerCase().includes('api key')).toBe(false);
    expect(source.toLowerCase().includes('type="password"')).toBe(false);
  });
});
