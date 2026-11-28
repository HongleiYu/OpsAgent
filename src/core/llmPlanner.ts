import type { Planner } from './types';

export interface LlmPlannerConfig {
  provider: string;
  model: string;
  endpoint: string;
  /**
   * Injected by a host process at runtime. Do not commit a credential, and do
   * not collect one in the public demo. V1 never calls a live model.
   */
  apiKey?: string;
}

/**
 * Adapter slot for a future API-backed planner.
 * The public demo does not import this module. This project does not fine-tune a model.
 */
export function createLlmPlanner(config: LlmPlannerConfig): Planner {
  return {
    id: 'llm.unavailable',
    async next() {
      throw new Error(
        `Live model adapters are not enabled in V1 (${config.provider} / ${config.model} at ${config.endpoint}). Use the deterministic mock planner.`,
      );
    },
  };
}
