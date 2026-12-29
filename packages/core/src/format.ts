// By hand, because `Intl` output changes between runtimes.

const UNITS = [
  { size: 1_000_000_000_000, suffix: "T" },
  { size: 1_000_000_000, suffix: "B" },
  { size: 1_000_000, suffix: "M" },
  { size: 1000, suffix: "k" },
] as const;

/** `999`, `1,234`, `12.3k`, `1.2M`. */
export function formatNumber(value: number): string {
  if (value < 10_000) return formatFull(value);
  for (const [index, { size, suffix }] of UNITS.entries()) {
    if (value < size) continue;
    const scaled = roundScaled(value / size);
    // 999,960 rounds to a million, so it's the next unit.
    const next = UNITS[index - 1];
    if (scaled >= 1000 && next !== undefined) return `1${next.suffix}`;
    return `${scaled}${suffix}`;
  }
  return formatFull(value);
}

/** One decimal below 100, none above. */
function roundScaled(value: number): number {
  const tenths = Math.round(value * 10) / 10;
  return tenths < 100 ? tenths : Math.round(value);
}

/** `1,234,567`. */
export function formatFull(value: number): string {
  return String(value).replace(/\B(?=(?:\d{3})+$)/g, ",");
}

/** Tenths of a percent as `45.2%`. */
export function formatShare(tenths: number): string {
  return `${Math.floor(tenths / 10)}.${tenths % 10}%`;
}

/** `1 day`, `12 days`. */
export function formatDays(days: number): { value: string; unit: string } {
  return { value: formatNumber(days), unit: days === 1 ? "day" : "days" };
}
