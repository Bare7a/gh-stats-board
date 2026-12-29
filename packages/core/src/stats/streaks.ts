import type { StatsDay } from "./types";

export interface Streaks {
  /** Days in a row up to now. */
  current: number;
  /** Longest run of days ever. */
  longest: number;
}

/** For days up to today. An empty today doesn't end a streak, because the day isn't over. */
export function calculateStreaks(days: readonly StatsDay[]): Streaks {
  let longest = 0;
  let run = 0;
  let runBeforeToday = 0;
  for (const { count } of days) {
    runBeforeToday = run;
    run = count > 0 ? run + 1 : 0;
    longest = Math.max(longest, run);
  }
  return { current: run || runBeforeToday, longest };
}
