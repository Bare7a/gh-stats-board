import type { Environment } from "../src/client";

export type QueryName = "Profile" | "Visibility" | "Year" | "Repositories";

export interface Call {
  name: QueryName;
  variables: {
    login: string;
    privacy: "PUBLIC" | null;
    countPrivate: boolean;
    from: string;
    to: string;
    first: number;
    after: string | null;
  };
  url: string;
  init: RequestInit;
}

/** Throws to act like a broken network. */
export type Answer = (call: Call, nth: number) => Response | Promise<Response>;

/** Answers like GitHub, and remembers what it was asked. */
export class FakeGitHub {
  readonly calls: Call[] = [];
  readonly waits: number[] = [];
  /** The most requests at the same time. */
  busiest = 0;
  #running = 0;
  readonly #answers: Partial<Record<QueryName, Answer>>;
  readonly environment: Environment;

  constructor(answers: Partial<Record<QueryName, Answer>>, now = "2026-12-29T07:00:00Z") {
    this.#answers = { Profile: () => json(profile()), Year: yearAnswer(), ...answers };
    this.environment = {
      fetch: (url, init) => this.#fetch(url, init),
      now: () => new Date(now),
      wait: (milliseconds) => {
        this.waits.push(milliseconds);
        return Promise.resolve();
      },
    };
  }

  async #fetch(url: string, init: RequestInit): Promise<Response> {
    const { query, variables } = JSON.parse(init.body as string) as {
      query: string;
      variables: Call["variables"];
    };
    const name = /^query (\w+)/.exec(query)?.[1] as QueryName;
    const call = { name, variables, url, init };
    const nth = this.calls.filter((entry) => entry.name === name).length;
    this.calls.push(call);
    this.#running += 1;
    this.busiest = Math.max(this.busiest, this.#running);
    try {
      await Bun.sleep(1);
      init.signal?.throwIfAborted();
      const answer = this.#answers[name];
      if (answer === undefined) throw new Error(`Nobody expected a ${name} request`);
      return await answer(call, nth);
    } finally {
      this.#running -= 1;
    }
  }

  named(name: QueryName): Call[] {
    return this.calls.filter((call) => call.name === name);
  }
}

export function json(body: unknown, init: ResponseInit = {}): Response {
  return Response.json(body, init);
}

/** What a server in between sends when it gives up. */
export function htmlPage(status = 502): Response {
  return new Response("<!DOCTYPE html><html><head><title>Unicorn!</title></head></html>", {
    status,
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}

/** GitHub's real answer for its mascot. */
export async function recorded(name: string): Promise<unknown> {
  return Bun.file(`${import.meta.dir}/recorded/${name}.json`).json();
}

export function profile(changes: Record<string, unknown> = {}): unknown {
  const count = (totalCount: number) => ({ totalCount });
  return {
    data: {
      user: {
        login: "sample-user",
        name: "Sample",
        createdAt: "2020-03-04T05:06:07Z",
        followers: count(1),
        pullRequests: count(2),
        mergedPullRequests: count(3),
        issues: count(4),
        repositories: count(5),
        repositoriesContributedTo: count(6),
        ...changes,
      },
    },
  };
}

/** For a token that says what it may do, unlike a workflow's own. */
export function profileFor(permissions: string, changes: Record<string, unknown> = {}): Response {
  return json(profile(changes), { headers: { "x-oauth-scopes": permissions } });
}

/** One contribution a day, in GitHub's weeks. */
export function yearAnswer(count: (date: string) => number = () => 1, unseen?: number): Answer {
  return ({ variables }) => {
    const year = Number(variables.from.slice(0, 4));
    const weeks: { contributionDays: { date: string; contributionCount: number }[] }[] = [];
    for (let time = Date.UTC(year, 0, 1); time < Date.UTC(year + 1, 0, 1); time += 86_400_000) {
      const day = new Date(time);
      const date = day.toISOString().slice(0, 10);
      if (day.getUTCDay() === 0 || weeks.length === 0) weeks.push({ contributionDays: [] });
      weeks.at(-1)?.contributionDays.push({ date, contributionCount: count(date) });
    }
    return json({
      data: {
        user: {
          contributionsCollection: {
            ...(unseen === undefined ? {} : { restrictedContributionsCount: unseen }),
            totalCommitContributions: year,
            totalPullRequestReviewContributions: year - 2000,
            contributionCalendar: { weeks },
          },
        },
      },
    });
  };
}

/** `count` repositories, from `start`. */
export function repositoriesPage(start: number, count: number, next: string | null): unknown {
  return {
    data: {
      user: {
        repositories: {
          pageInfo: { hasNextPage: next !== null, endCursor: next ?? "end" },
          nodes: Array.from({ length: count }, (_, index) => ({
            name: `repo-${start + index}`,
            stargazerCount: start + index,
            languages: { edges: [{ size: 10, node: { name: "Go", color: "#00ADD8" } }] },
          })),
        },
      },
    },
  };
}
