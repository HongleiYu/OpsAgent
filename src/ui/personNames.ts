import { demoActors } from '../config/people';
import type { Actor } from '../core/types';
import type { LocaleId } from '../locales';

const PEOPLE = demoActors.flatMap((actor) => {
  const names = actor.locales?.displayName;
  if (!names) return [];
  return [{ id: actor.id, en: names.en, 'zh-CN': names['zh-CN'] }];
});

/** Display name for the active language. Unknown actors keep the engine string. */
export function actorDisplayName(actor: Pick<Actor, 'id' | 'displayName' | 'locales'>, locale: LocaleId): string {
  return actor.locales?.displayName[locale] ?? PEOPLE.find((person) => person.id === actor.id)?.[locale] ?? actor.displayName;
}

/** Rewrite known employee names inside a sentence so a stored record follows the UI language. */
export function localizePersonNames(text: string, locale: LocaleId): string {
  const replacements = PEOPLE.flatMap((person) => {
    const target = person[locale];
    return [...new Set([person.en, person['zh-CN']])]
      .filter((form) => form !== target)
      .map((form) => ({ form, target }));
  }).sort((a, b) => b.form.length - a.form.length);
  let out = text;
  for (const { form, target } of replacements) out = out.split(form).join(target);
  return out;
}

function asActor(value: Record<string, unknown>): Actor | null {
  const keys = Object.keys(value);
  if (!keys.every((key) => key === 'id' || key === 'displayName' || key === 'roleId' || key === 'locales')) return null;
  if (typeof value.id !== 'string' || typeof value.displayName !== 'string' || typeof value.roleId !== 'string') return null;
  return value as unknown as Actor;
}

/** Copy a run record so actor names and sentences that embed them match `locale`. */
export function localizeVisible<T>(value: T, locale: LocaleId): T {
  return walk(value, locale) as T;
}

function walk(value: unknown, locale: LocaleId): unknown {
  if (typeof value === 'string') return localizePersonNames(value, locale);
  if (Array.isArray(value)) return value.map((item) => walk(item, locale));
  if (!value || typeof value !== 'object') return value;
  const record = value as Record<string, unknown>;
  const actor = asActor(record);
  if (actor) {
    return { id: actor.id, displayName: actorDisplayName(actor, locale), roleId: actor.roleId };
  }
  const next: Record<string, unknown> = {};
  for (const [key, child] of Object.entries(record)) next[key] = walk(child, locale);
  return next;
}
