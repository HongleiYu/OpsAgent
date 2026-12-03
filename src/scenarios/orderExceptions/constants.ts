/** Days since delivery after which the order-exceptions pack refuses a refund. */
export const REFUND_WINDOW_DAYS = 30;

/** Dataset stamped on evaluation runs. Not a holdout split. */
export const DATASET_VERSION = '2026.12.03';

/** Fixed case clock so delivery age does not depend on the wall clock. */
export const AS_OF = '2026-11-28T12:00:00.000Z';

export function daysBetween(asOfIso: string, earlierIso: string): number {
  const milliseconds = Date.parse(asOfIso) - Date.parse(earlierIso);
  return Math.floor(milliseconds / 86_400_000);
}

export function eur(amount: number): string {
  return `€${amount.toFixed(2)}`;
}
