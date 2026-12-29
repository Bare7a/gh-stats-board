import type { MetricName, Period } from "../names";
import type { Config } from "./types";

/** What a config needs. Nothing else is fetched. */
export interface DataNeeds {
  /** How far back the days go. */
  history: "none" | Exclude<Period, "all"> | "all";
  repositories: boolean;
  private: PrivateWork;
}

/** Private work to count. What's inside private repos takes a stronger token. */
export type PrivateWork = "none" | "contributions" | "everything";

/** What the user's own token has to be allowed to do. */
export const TOKEN_PERMISSIONS: Readonly<Record<PrivateWork, readonly string[]>> = {
  none: [],
  contributions: ["read:user"],
  everything: ["read:user", "repo"],
};

/** What could be private in each metric, and what else it's made of, for error messages. */
const METRIC_NEEDS: Readonly<
  Record<MetricName, { private: PrivateWork; repositories?: string; fullHistory?: string }>
> = {
  stars: { private: "everything", repositories: "stars" },
  commits: { private: "contributions", fullHistory: "commits" },
  pull_requests: { private: "everything" },
  merged_pull_requests: { private: "everything" },
  reviews: { private: "contributions", fullHistory: "reviews" },
  issues: { private: "everything" },
  contributed_to: { private: "everything" },
  repositories: { private: "everything" },
  followers: { private: "none" },
  account_age: { private: "none" },
  contributions: { private: "contributions", fullHistory: "all contributions" },
  current_streak: { private: "contributions", fullHistory: "streaks" },
  longest_streak: { private: "contributions", fullHistory: "streaks" },
};

export function neededData(config: Config): DataNeeds {
  const reasons = dataReasons(config);
  const { contributions } = config;
  let history: DataNeeds["history"] = "none";
  if (reasons.fullHistory.length > 0) history = "all";
  else if (contributions !== false && contributions.period !== "all")
    history = contributions.period;
  return {
    history,
    repositories: reasons.repositories.length > 0,
    private: config.count_private ? possiblePrivateWork(config) : "none",
  };
}

/** What could be private on this board. */
export function possiblePrivateWork({ contributions, metrics, languages }: Config): PrivateWork {
  const shown = new Set((metrics || []).map((name) => METRIC_NEEDS[name].private));
  if (languages !== false || shown.has("everything")) return "everything";
  return contributions !== false || shown.has("contributions") ? "contributions" : "none";
}

/** What needs the full history and the repositories, for error messages. */
export function dataReasons({ contributions, metrics, languages }: Config): {
  fullHistory: string[];
  repositories: string[];
} {
  const { period, show } = contributions || { period: "12m", show: [] };
  const streaks = show.filter((item) => item === "current_streak" || item === "longest_streak");
  const needs = [...streaks, ...(metrics || [])].map((name) => METRIC_NEEDS[name]);
  const fullHistory = needs.flatMap((need) => need.fullHistory ?? []);
  const repositories = needs.flatMap((need) => need.repositories ?? []);
  // Only streaks are the same for every period.
  if (period === "all" && streaks.length < show.length) fullHistory.unshift("the `all` period");
  if (languages !== false) repositories.push("languages");
  return { fullHistory: [...new Set(fullHistory)], repositories };
}
