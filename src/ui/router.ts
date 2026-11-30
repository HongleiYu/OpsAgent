export type PageId = 'demo' | 'architecture' | 'evaluation';

export function parseHash(hash: string): PageId {
  const raw = hash.replace(/^#/, '').replace(/^\//, '').split('?')[0]?.replace(/\/$/, '') ?? '';
  if (raw === '' || raw === 'demo' || raw === 'demos/order-exceptions') return 'demo';
  if (raw === 'architecture') return 'architecture';
  if (raw === 'evaluation') return 'evaluation';
  return 'demo';
}

export function currentHash(): string {
  const loc = (globalThis as { location?: { hash?: string } }).location;
  return loc?.hash ?? '';
}

export function pageHref(page: PageId): string {
  if (page === 'demo') return '#/demo';
  if (page === 'architecture') return '#/architecture';
  return '#/evaluation';
}
