import type { PlannerMode } from '../core/types';

/** Public builds leave this unset, so the page stays on the mock planner. */
export function readPlannerMode(): PlannerMode {
  const value = (import.meta.env as { VITE_PLANNER_MODE?: string }).VITE_PLANNER_MODE;
  return value === 'llm' ? 'llm' : 'mock';
}
