import { type DayNumber, toDayNumber, weekday } from "../dates";
import type { Period } from "../names";

/** The current week included. */
export const HEATMAP_WEEKS = { "6m": 26, "12m": 53 } as const;

/** `all` has no fixed first day. Heatmaps start on a Sunday, so only the last week can be short. */
export function periodStart(period: Exclude<Period, "all">, today: string): DayNumber {
  const end = toDayNumber(today);
  if (period === "30d") return end - 29;
  const thisSunday = end - weekday(end);
  return thisSunday - (HEATMAP_WEEKS[period] - 1) * 7;
}
