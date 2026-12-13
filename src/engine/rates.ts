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
  if (pp === 0) return `0.0 pp`;
  const sign = pp > 0 ? '+' : '−'; // unicode minus; never produce "down -8.3"
  return `${sign}${Math.abs(pp).toFixed(digits)} pp`;
}

/** Prose helper: "down 8.3 pp" / "up 8.3 pp" without a double minus. */
export function formatPpProse(pp: number | null, digits = 1): string {
  if (pp === null) return 'n/a';
  if (Math.abs(pp) < 0.05) return `${(0).toFixed(digits)} pp`;
  return pp < 0
    ? `down ${Math.abs(pp).toFixed(digits)} pp`
    : `up ${pp.toFixed(digits)} pp`;
}

export function formatMapScore(score: number | null): string {
  if (score === null) return 'n/a';
  return score.toFixed(3);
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
