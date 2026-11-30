import type { ToolAdapter, ToolCallRecord, ToolDefinition, ToolError, ToolRequest } from './types';

export class ToolFailure extends Error {
  readonly code: ToolError['code'];
  readonly retryable: boolean;

  constructor(code: ToolError['code'], message: string, retryable: boolean) {
    super(message);
    this.name = 'ToolFailure';
    this.code = code;
    this.retryable = retryable;
  }
}

function withTimeout<T>(work: Promise<T> | T, timeoutMs: number, signal: AbortSignal): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new ToolFailure('TIMEOUT', `Tool exceeded ${timeoutMs}ms.`, true));
    }, timeoutMs);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new ToolFailure('TIMEOUT', 'Tool call was aborted.', true));
    };
    if (signal.aborted) {
      onAbort();
      return;
    }
    signal.addEventListener('abort', onAbort, { once: true });
    Promise.resolve(work).then(
      (value) => {
        clearTimeout(timer);
        signal.removeEventListener('abort', onAbort);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        signal.removeEventListener('abort', onAbort);
        reject(error);
      },
    );
  });
}

function asError(error: unknown): ToolError {
  if (error instanceof ToolFailure) {
    return { code: error.code, message: error.message, retryable: error.retryable };
  }
  const message = error instanceof Error ? error.message : 'Tool failed.';
  return { code: 'INTERNAL', message, retryable: false };
}

function markReplayed(output: unknown): unknown {
  if (output && typeof output === 'object') {
    return { ...(output as Record<string, unknown>), replayed: true };
  }
  return output;
}

/**
 * Native tool adapter. Successful calls are cached by idempotency key so a
 * repeated refund request in the same session returns the original result
 * instead of applying the action twice. MCP can implement the same interface.
 */
export function createNativeToolAdapter(tools: ToolDefinition[]): ToolAdapter {
  const byName = new Map(tools.map((tool) => [tool.name, tool]));
  const cache = new Map<string, ToolCallRecord>();

  return {
    protocol: 'native',
    listTools() {
      return [...tools];
    },
    query(idempotencyKey: string): ToolCallRecord | null {
      const cached = cache.get(idempotencyKey);
      if (!cached?.ok) return null;
      return {
        ...cached,
        elapsedMs: 0,
        output: markReplayed(cached.output),
        confirmation: 'not_required',
      };
    },
    async call(request: ToolRequest): Promise<ToolCallRecord> {
      const cached = cache.get(request.idempotencyKey);
      if (cached) {
        return {
          ...cached,
          elapsedMs: 0,
          output: markReplayed(cached.output),
          confirmation: 'not_required',
        };
      }
      const tool = byName.get(request.tool);
      if (!tool) {
        return {
          tool: request.tool,
          input: request.input,
          idempotencyKey: request.idempotencyKey,
          ok: false,
          elapsedMs: 0,
          confirmation: 'not_required',
          error: {
            code: 'NOT_FOUND',
            message: `Unknown tool ${request.tool}.`,
            retryable: false,
          },
        };
      }
      const problem = tool.validate?.(request.input);
      if (problem) {
        return {
          tool: request.tool,
          input: request.input,
          idempotencyKey: request.idempotencyKey,
          ok: false,
          elapsedMs: 0,
          confirmation: 'not_required',
          error: { code: 'VALIDATION', message: problem, retryable: false },
        };
      }
      const controller = new AbortController();
      const started = Date.now();
      try {
        const output = await withTimeout(
          tool.execute(request.input, {
            idempotencyKey: request.idempotencyKey,
            actor: request.actor,
            now: request.now,
            signal: controller.signal,
          }),
          request.timeoutMs,
          controller.signal,
        );
        const record: ToolCallRecord = {
          tool: request.tool,
          input: request.input,
          idempotencyKey: request.idempotencyKey,
          ok: true,
          output,
          elapsedMs: Date.now() - started,
          confirmation: 'not_required',
        };
        cache.set(request.idempotencyKey, record);
        return record;
      } catch (error) {
        controller.abort();
        return {
          tool: request.tool,
          input: request.input,
          idempotencyKey: request.idempotencyKey,
          ok: false,
          elapsedMs: Date.now() - started,
          confirmation: 'not_required',
          error: asError(error),
        };
      }
    },
  };
}

export function stableIdempotencyKey(tool: string, input: Record<string, unknown>): string {
  return `${tool}:${stableStringify(input)}`;
}

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map((item) => stableStringify(item)).join(',')}]`;
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record).sort();
  return `{${keys.map((key) => `${JSON.stringify(key)}:${stableStringify(record[key])}`).join(',')}}`;
}
