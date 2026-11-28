import type { InputSpec } from './types';

export function getPath(root: unknown, path: string): unknown {
  const parts = path.split('.');
  let current: unknown = root;
  for (const part of parts) {
    if (current === null || current === undefined || typeof current !== 'object') {
      return undefined;
    }
    current = (current as Record<string, unknown>)[part];
  }
  return current;
}

export function renderTemplate(template: string, context: Record<string, unknown>): string {
  return template.replace(/\{\{\s*([^}]+?)\s*\}\}/g, (_match, raw: string) => {
    const value = getPath(context, raw.trim());
    if (value === undefined || value === null) return '';
    if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
      return String(value);
    }
    return JSON.stringify(value);
  });
}

export type ResolveResult =
  | { ok: true; input: Record<string, unknown> }
  | { ok: false; missing: string };

export function resolveInput(specs: InputSpec[], context: Record<string, unknown>): ResolveResult {
  const input: Record<string, unknown> = {};
  for (const spec of specs) {
    if ('value' in spec) {
      input[spec.field] = spec.value;
      continue;
    }
    if ('from' in spec) {
      const value = getPath(context, spec.from);
      if (value === undefined) {
        return { ok: false, missing: spec.from };
      }
      input[spec.field] = value;
      continue;
    }
    input[spec.field] = renderTemplate(spec.template, context);
  }
  return { ok: true, input };
}
