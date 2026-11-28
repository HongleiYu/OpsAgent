export interface Clock {
  now(): string;
}

export function systemClock(): Clock {
  return {
    now() {
      return new Date().toISOString();
    },
  };
}

/** Deterministic clock for tests and evals. Each read advances one second. */
export function frozenClock(startIso: string): Clock {
  let time = Date.parse(startIso);
  return {
    now() {
      const value = new Date(time).toISOString();
      time += 1000;
      return value;
    },
  };
}
