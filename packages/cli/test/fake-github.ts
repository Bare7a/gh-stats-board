// Answers from a sample file instead of GitHub. FAKE_GITHUB picks the sample or a failure.
// With FAKE_GITHUB_PERMISSIONS, the token is the user's own.

import { appendFileSync } from "node:fs";

import type { StatsFile } from "@gh-stats-board/core";

const scenario = process.env.FAKE_GITHUB ?? "offline";

const failures: Record<string, () => Response> = {
  offline: () => {
    throw new Error("This test shouldn't use the network");
  },
  "bad-token": () => Response.json({ message: "Bad credentials" }, { status: 401 }),
  "rate-limit": () => new Response("", { status: 429, headers: { "retry-after": "90" } }),
  "unknown-user": () =>
    Response.json({
      data: { user: null },
      errors: [{ type: "NOT_FOUND", message: "No such user" }],
    }),
  partial: () => Response.json({ data: { user: {} }, errors: [{ message: "Too heavy" }] }),
  // Impossible, to act like a bug.
  crash: () => Response.json({ data: { user: { login: "a" } } }),
};

const permissions = process.env.FAKE_GITHUB_PERMISSIONS;

const NOW = Date.parse("2026-12-29T04:37:00Z");
globalThis.Date = class extends Date {
  constructor(...args: [] | [string | number | Date]) {
    super(args.length === 0 ? NOW : args[0]);
  }
  static override now = () => NOW;
} as DateConstructor;

const sample = `${import.meta.dir}/../../../fixtures/${scenario}.json`;
const stats =
  scenario in failures ? undefined : ((await Bun.file(sample).json()) as Required<StatsFile>);

globalThis.fetch = ((_: string, init: RequestInit) => {
  if (process.env.FAKE_GITHUB_LOG) {
    appendFileSync(process.env.FAKE_GITHUB_LOG, `${init.body as string}\n`);
  }
  if (stats === undefined) return Promise.resolve().then(() => failures[scenario]?.());
  const { query, variables } = JSON.parse(init.body as string) as {
    query: string;
    variables: { login: string; from: string; after: string | null; first: number };
  };
  const user = query.includes("query Profile")
    ? profile(stats, variables.login)
    : query.includes("query Year")
      ? year(stats, Number(variables.from.slice(0, 4)))
      : repositories(stats, Number(variables.after ?? 0), variables.first);
  const headers = permissions === undefined ? {} : { "x-oauth-scopes": permissions };
  return Promise.resolve(Response.json({ data: { user } }, { headers }));
}) as typeof fetch;

function profile({ user, counts }: StatsFile, login: string) {
  const count = (totalCount: number) => ({ totalCount });
  return {
    ...user,
    isViewer: permissions !== undefined,
    // So tests see whose stats were wanted.
    login: process.env.FAKE_GITHUB_ECHO === undefined ? user.login : login,
    followers: count(counts.followers),
    pullRequests: count(counts.pullRequests),
    mergedPullRequests: count(counts.mergedPullRequests),
    issues: count(counts.issues),
    repositories: count(counts.repositories),
    repositoriesContributedTo: count(counts.contributedTo),
  };
}

function year({ history }: Required<StatsFile>, wanted: number) {
  const totals = history.years.find((entry) => entry.year === wanted);
  const counts = new Map(history.days.map(({ date, count }) => [date, count]));
  const days = [];
  for (let day = Date.UTC(wanted, 0, 1); day < Date.UTC(wanted + 1, 0, 1); day += 86_400_000) {
    const date = new Date(day).toISOString().slice(0, 10);
    // GitHub sends zeros for days to come.
    days.push({ date, contributionCount: counts.get(date) ?? 0 });
  }
  return {
    contributionsCollection: {
      totalCommitContributions: totals?.commits ?? 0,
      totalPullRequestReviewContributions: totals?.reviews ?? 0,
      contributionCalendar: { weeks: [{ contributionDays: days }] },
    },
  };
}

function repositories(all: Required<StatsFile>, start: number, first: number) {
  const end = start + first;
  return {
    repositories: {
      pageInfo: { hasNextPage: end < all.repositories.length, endCursor: String(end) },
      nodes: all.repositories.slice(start, end).map(({ name, stars, languages }) => ({
        name,
        stargazerCount: stars,
        languages: {
          edges: languages.map(({ bytes, ...node }) => ({ size: bytes, node })),
        },
      })),
    },
  };
}
