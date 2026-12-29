import type { PrivateWork } from "../config/needs";

/** What a stats file holds: GitHub's facts, before any calculation. */
export interface StatsFile {
  version: 1;
  source: "github" | "sample";
  /** Private work in the numbers. Left out if there's none. */
  private?: Exclude<PrivateWork, "none">;
  /** UTC. Never drawn. */
  fetchedAt: string;
  /** YYYY-MM-DD in the config's time zone. */
  today: string;
  user: StatsUser;
  counts: StatsCounts;
  /** Left out when not needed. */
  history?: StatsHistory;
  /** Left out when not needed. */
  repositories?: StatsRepository[];
}

export interface StatsUser {
  login: string;
  name: string | null;
  createdAt: string;
}

export interface StatsCounts {
  followers: number;
  pullRequests: number;
  mergedPullRequests: number;
  issues: number;
  repositories: number;
  contributedTo: number;
}

export interface StatsHistory {
  /** Goes back to the year the account was created. */
  complete: boolean;
  years: StatsYear[];
  /** Oldest first, no gaps, ends at `today`. */
  days: StatsDay[];
}

export interface StatsYear {
  year: number;
  commits: number;
  reviews: number;
}

export interface StatsDay {
  date: string;
  count: number;
}

export interface StatsRepository {
  name: string;
  stars: number;
  languages: StatsLanguage[];
}

export interface StatsLanguage {
  name: string;
  color: string | null;
  bytes: number;
}
