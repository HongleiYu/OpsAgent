export interface EvalHistoryEntry {
  at: string;
  runId: string;
  datasetVersion: string;
  configVersion: string;
  scenarioVersion: string;
  plannerMode: 'mock' | 'llm';
  passed: number;
  total: number;
}

export const EVAL_HISTORY_KEY = 'ops-agent.eval.history';

function storage(): Storage | null {
  try {
    const candidate = (globalThis as { localStorage?: Storage }).localStorage;
    if (!candidate) return null;
    return candidate;
  } catch {
    return null;
  }
}

export function readEvalHistory(): EvalHistoryEntry[] {
  const store = storage();
  if (!store) return [];
  try {
    const raw = store.getItem(EVAL_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is EvalHistoryEntry => !!item && typeof item === 'object' && typeof (item as EvalHistoryEntry).runId === 'string');
  } catch {
    return [];
  }
}

export function rememberEvalRun(entry: EvalHistoryEntry): EvalHistoryEntry[] {
  const next = [entry, ...readEvalHistory()].slice(0, 12);
  const store = storage();
  try {
    store?.setItem(EVAL_HISTORY_KEY, JSON.stringify(next));
  } catch {
    /* private mode */
  }
  return next;
}
