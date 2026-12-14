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

function finiteOrNull(n: number | null | undefined): number | null {
  return typeof n === 'number' && Number.isFinite(n) ? n : null;
}

export function formatRatePct(r: number | null | undefined, digits = 1): string {
  const v = finiteOrNull(r ?? null);
  if (v === null) return 'Insufficient data';
  return `${(v * 100).toFixed(digits)}%`;
}

export function formatPp(pp: number | null | undefined, digits = 1): string {
  const v = finiteOrNull(pp ?? null);
  if (v === null) return 'Insufficient data';
  if (v === 0) return `0.0 pp`;
  const sign = v > 0 ? '+' : '−'; // unicode minus; never produce "down -8.3"
  return `${sign}${Math.abs(v).toFixed(digits)} pp`;
}

/** Prose helper: "down 8.3 pp" / "up 8.3 pp" without a double minus. */
export function formatPpProse(pp: number | null | undefined, digits = 1): string {
  const v = finiteOrNull(pp ?? null);
  if (v === null) return 'Insufficient data';
  if (Math.abs(v) < 0.05) return `${(0).toFixed(digits)} pp`;
  return v < 0
    ? `down ${Math.abs(v).toFixed(digits)} pp`
    : `up ${v.toFixed(digits)} pp`;
}

export function formatMapScore(score: number | null | undefined): string {
  const v = finiteOrNull(score ?? null);
  if (v === null) return 'Insufficient data';
  return v.toFixed(3);
}

export function formatPctChange(pct: number | null | undefined, digits = 1): string {
  const v = finiteOrNull(pct ?? null);
  if (v === null) return 'Insufficient data';
  const sign = v > 0 ? '+' : '';
  return `${sign}${v.toFixed(digits)}%`;
}

export function roundDisplay(n: number, digits = 3): number {
  const f = 10 ** digits;
  return Math.round(n * f) / f;
}
