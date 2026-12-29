import type { LanguagesConfig } from "../config/types";
import type { StatsRepository } from "./types";

export interface LanguageShare {
  name: string;
  /** Null if GitHub has none. */
  color: string | null;
  /** In tenths of a percent. All shares add up to 1000. */
  share: number;
  /** Stands for every language past the limit. */
  isOther: boolean;
}

const WHOLE = 1000;

/** Bytes per language as shares, largest first. */
export function languageShares(
  repositories: readonly StatsRepository[],
  { limit, exclude }: Pick<LanguagesConfig, "limit" | "exclude">,
): LanguageShare[] {
  const excluded = new Set(exclude.map((name) => name.toLowerCase()));
  const totals = new Map<string, { name: string; color: string | null; bytes: number }>();
  for (const repository of repositories) {
    for (const { name, color, bytes } of repository.languages) {
      if (excluded.has(name.toLowerCase()) || bytes === 0) continue;
      const total = totals.get(name);
      if (total === undefined) totals.set(name, { name, color, bytes });
      else total.bytes += bytes;
    }
  }

  const sorted = [...totals.values()].sort(
    (a, b) => b.bytes - a.bytes || (a.name < b.name ? -1 : 1),
  );
  const shown = sorted.slice(0, limit).map((entry) => ({ ...entry, isOther: false }));
  const otherBytes = sorted.slice(limit).reduce((sum, entry) => sum + entry.bytes, 0);
  if (otherBytes > 0) shown.push({ name: "Other", color: null, bytes: otherBytes, isOther: true });

  const shares = splitWhole(shown.map((entry) => entry.bytes));
  return (
    shown
      .map(({ name, color, isOther }, index) => ({
        name,
        color,
        isOther,
        share: shares[index] ?? 0,
      }))
      // "Other 0.0%" says nothing.
      .filter((entry) => !entry.isOther || entry.share > 0)
  );
}

export function withoutExcluded(
  repositories: readonly StatsRepository[],
  exclude: readonly string[],
): StatsRepository[] {
  const excluded = new Set(exclude.map((name) => name.toLowerCase()));
  return repositories.filter((repository) => !excluded.has(repository.name.toLowerCase()));
}

/** Rounds down, then gives the rest to the parts that lost most, so they add up to 1000. */
function splitWhole(parts: readonly number[]): number[] {
  const total = parts.reduce((sum, part) => sum + part, 0);
  if (total === 0) return parts.map(() => 0);
  const exact = parts.map((part) => (part / total) * WHOLE);
  const rounded = exact.map(Math.floor);
  const missing = WHOLE - rounded.reduce((sum, part) => sum + part, 0);
  const byLoss = exact
    .map((part, index) => ({ index, loss: part - Math.floor(part) }))
    .sort((a, b) => b.loss - a.loss || a.index - b.index);
  for (const { index } of byLoss.slice(0, missing)) rounded[index] = (rounded[index] ?? 0) + 1;
  return rounded;
}
