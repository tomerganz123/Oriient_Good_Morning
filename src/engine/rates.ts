import type { RateResult } from './types';

export function rate(numerator: number, denominator: number): RateResult {
  if (denominator <= 0) {
    return { numerator, denominator, rate: null };
  }
  return { numerator, denominator, rate: numerator / denominator };
}

/** Percentage-point delta; null if either rate missing. */
export function deltaPp(current: number | null, baseline: number | null): number | null {
  if (current === null || baseline === null) return null;
  return (current - baseline) * 100;
}

/** Relative percent change for volumes. */
export function deltaPct(current: number, baseline: number): number | null {
  if (baseline === 0) return null;
  return ((current - baseline) / baseline) * 100;
}

export function formatRatePct(r: number | null, digits = 1): string {
  if (r === null) return 'n/a';
  return `${(r * 100).toFixed(digits)}%`;
}

export function formatPp(pp: number | null, digits = 1): string {
  if (pp === null) return 'n/a';
  const sign = pp > 0 ? '+' : '';
  return `${sign}${pp.toFixed(digits)} pp`;
}

export function formatPctChange(pct: number | null, digits = 1): string {
  if (pct === null) return 'n/a';
  const sign = pct > 0 ? '+' : '';
  return `${sign}${pct.toFixed(digits)}%`;
}

export function roundDisplay(n: number, digits = 3): number {
  const f = 10 ** digits;
  return Math.round(n * f) / f;
}
