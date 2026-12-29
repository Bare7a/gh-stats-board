import {
  checkStats,
  type DataNeeds,
  periodStart,
  type StatsFile,
  type StatsHistory,
  type StatsRepository,
} from "@gh-stats-board/core";
import { dateParts, fromDayNumber } from "@gh-stats-board/core/dates";

import { DEFAULT_ENVIRONMENT, type Environment, GitHubClient } from "./client";
import { GitHubError } from "./errors";
import { checkToken, fetchPrivateCounts, type MixedCounts } from "./private-work";
import {
  PROFILE_QUERY,
  type ProfileUser,
  REPOSITORIES_QUERY,
  type RepositoriesUser,
  YEAR_QUERY,
  type YearUser,
} from "./queries";

export interface FetchStatsOptions {
  /** Whose stats. */
  username: string;
  /** Any GitHub token, or for private work the user's own. Only sent to api.github.com. */
  token: string;
  /** From core's `neededData()`. Default: everything that's public. */
  needs?: DataNeeds;
  /** Decides which day is today. Default: UTC. */
  timezone?: string;
  /** Called after each finished part. */
  onProgress?: (message: string) => void;
}

const EVERYTHING: DataNeeds = { history: "all", repositories: true, private: "none" };

const NOTHING_PRIVATE: MixedCounts = { pullRequests: 0, mergedPullRequests: 0, issues: 0 };

const YEARS_AT_ONCE = 3;
const REPOSITORIES_PER_PAGE = 100;

/** Fetches everything asked for, or throws a `GitHubError`: partial numbers would be wrong. */
export async function fetchStats(
  { username, token, needs = EVERYTHING, timezone = "UTC", onProgress }: FetchStatsOptions,
  environment: Partial<Environment> = {},
): Promise<StatsFile> {
  const complete = { ...DEFAULT_ENVIRONMENT, ...environment };
  const client = new GitHubClient(token, complete);
  const now = complete.now();
  const today = dateIn(timezone, now);
  const report = onProgress ?? (() => undefined);

  const countPrivate = needs.private !== "none";
  const privacy = needs.private === "everything" ? null : "PUBLIC";
  const profile = await client.queryUser<ProfileUser>(PROFILE_QUERY, username, () => ({
    privacy,
    countPrivate,
  }));
  checkToken(client.permissions, profile, needs);
  report(`Fetched the profile of ${profile.login}`);

  const [history, repositories, hidden] = await Promise.all([
    needs.history === "none"
      ? undefined
      : fetchHistory(client, profile, needs.history, countPrivate, today, report),
    needs.repositories ? fetchRepositories(client, profile.login, privacy, report) : undefined,
    !countPrivate && client.canSeePrivateRepositories
      ? fetchPrivateCounts(client, profile.login)
      : NOTHING_PRIVATE,
  ]);

  const stats: StatsFile = {
    version: 1,
    source: "github",
    ...(needs.private === "none" ? {} : { private: needs.private }),
    fetchedAt: now.toISOString(),
    today,
    user: { login: profile.login, name: profile.name, createdAt: profile.createdAt },
    counts: {
      followers: profile.followers.totalCount,
      pullRequests: profile.pullRequests.totalCount - hidden.pullRequests,
      mergedPullRequests: profile.mergedPullRequests.totalCount - hidden.mergedPullRequests,
      issues: profile.issues.totalCount - hidden.issues,
      repositories: profile.repositories.totalCount,
      contributedTo: profile.repositoriesContributedTo.totalCount,
    },
    ...(history === undefined ? {} : { history }),
    ...(repositories === undefined ? {} : { repositories }),
  };

  // Notice here if GitHub changes its answers.
  const result = checkStats(stats);
  if ("problems" in result) {
    const [first] = result.problems;
    throw new GitHubError("answer", `GitHub sent something unexpected: ${first?.message ?? ""}`);
  }
  return result.stats;
}

/** One request per year, because GitHub refuses longer ranges. */
async function fetchHistory(
  client: GitHubClient,
  profile: ProfileUser,
  needs: Exclude<DataNeeds["history"], "none">,
  countPrivate: boolean,
  today: string,
  report: (message: string) => void,
): Promise<StatsHistory> {
  const thisYear = yearOf(today);
  // In some time zones an account can be from "next year".
  const joined = Math.min(yearOf(profile.createdAt), thisYear);
  const firstYear =
    needs === "all" ? joined : Math.max(joined, yearOf(fromDayNumber(periodStart(needs, today))));
  const years = Array.from({ length: thisYear - firstYear + 1 }, (_, index) => firstYear + index);

  const answers = await mapLimited(years, YEARS_AT_ONCE, async (year) => {
    const { contributionsCollection } = await client.queryUser<YearUser>(
      YEAR_QUERY,
      profile.login,
      () => ({ from: `${year}-01-01T00:00:00Z`, to: `${year}-12-31T23:59:59Z`, countPrivate }),
    );
    return contributionsCollection;
  });
  const span = firstYear === thisYear ? `${thisYear}` : `${firstYear} to ${thisYear}`;
  report(`Fetched contributions for ${span}`);
  const unseen = answers.reduce((sum, year) => sum + (year.restrictedContributionsCount ?? 0), 0);
  if (unseen > 0) {
    // Such as in repos of a former employer.
    report(
      `${unseen.toLocaleString("en-US")} of them are in repos this token can't see, so commits and reviews leave them out`,
    );
  }

  return {
    complete: firstYear <= joined,
    years: answers.map((answer, index) => ({
      year: firstYear + index,
      commits: answer.totalCommitContributions,
      reviews: answer.totalPullRequestReviewContributions,
    })),
    days: answers
      .flatMap((answer) => answer.contributionCalendar.weeks)
      .flatMap((week) => week.contributionDays)
      // Days to come are zeros.
      .filter((day) => day.date <= today)
      .map((day) => ({ date: day.date, count: day.contributionCount })),
  };
}

async function fetchRepositories(
  client: GitHubClient,
  login: string,
  privacy: "PUBLIC" | null,
  report: (message: string) => void,
): Promise<StatsRepository[]> {
  const repositories: StatsRepository[] = [];
  let size = REPOSITORIES_PER_PAGE;
  let next: string | null = null;
  do {
    const after = next;
    const start = size;
    const user: RepositoriesUser = await client.queryUser(REPOSITORIES_QUERY, login, (tries) => {
      // Halved when it's too heavy, and stays there.
      size = Math.ceil(start / 2 ** tries);
      return { first: size, after, privacy };
    });
    const { nodes, pageInfo } = user.repositories;
    for (const node of nodes) {
      const edges = node?.languages?.edges ?? [null];
      const languages = edges.flatMap((edge) =>
        edge === null ? [] : [{ ...edge.node, bytes: edge.size }],
      );
      if (node === null || languages.length < edges.length) {
        // Without its name, because it can be private and the log public.
        client.giveUp(new GitHubError("answer", "GitHub left out a repo or its languages."));
      }
      repositories.push({ name: node.name, stars: node.stargazerCount, languages });
    }
    next = pageInfo.hasNextPage ? pageInfo.endCursor : null;
    if (pageInfo.hasNextPage && next === null) {
      const message = "GitHub didn't say where the next page of repositories starts.";
      client.giveUp(new GitHubError("answer", message));
    }
  } while (next !== null);
  const count = repositories.length;
  report(`Fetched ${count} ${count === 1 ? "repository" : "repositories"}`);
  return repositories;
}

/** A few at a time, with results in order. */
async function mapLimited<T, R>(
  items: readonly T[],
  limit: number,
  run: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = [];
  const queue = [...items.entries()];
  const worker = async () => {
    for (let next = queue.shift(); next !== undefined; next = queue.shift()) {
      const [index, item] = next;
      results[index] = await run(item);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

/** YYYY-MM-DD in a time zone. */
function dateIn(timezone: string, time: Date): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(time);
  const part = (type: string) => parts.find((entry) => entry.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

function yearOf(date: string): number {
  return dateParts(date).year;
}
