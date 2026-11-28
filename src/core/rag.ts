import type { PolicyClause, PolicyQuery, PolicyRetriever } from './types';

/**
 * Small deterministic retriever. Tag filters are exact. A text-only query
 * ranks clauses by keyword overlap. The loop depends on `PolicyRetriever`,
 * not on this ranking, so the corpus can be swapped later.
 */
export function createPolicyRetriever(clauses: PolicyClause[]): PolicyRetriever {
  return {
    async retrieve(query: PolicyQuery): Promise<PolicyClause[]> {
      const tags = query.tags ?? [];
      let matched: PolicyClause[];
      if (tags.length > 0) {
        matched = clauses.filter((clause) => clause.tags.some((tag) => tags.includes(tag)));
      } else if (query.text) {
        const words = query.text
          .toLowerCase()
          .split(/[^a-z0-9]+/)
          .filter((word) => word.length > 3);
        matched = clauses
          .map((clause) => {
            const haystack = `${clause.title} ${clause.text} ${clause.tags.join(' ')}`.toLowerCase();
            const score = words.reduce((total, word) => total + (haystack.includes(word) ? 1 : 0), 0);
            return { clause, score };
          })
          .filter((item) => item.score > 0)
          .sort((a, b) => b.score - a.score || a.clause.clauseId.localeCompare(b.clause.clauseId))
          .map((item) => item.clause);
      } else {
        matched = [...clauses];
      }
      if (query.limit && query.limit > 0) {
        matched = matched.slice(0, query.limit);
      }
      return matched;
    },
  };
}
