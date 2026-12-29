import { describe, expect, test } from "bun:test";

import type { DataNeeds } from "@gh-stats-board/core";

import { fetchStats, GitHubError, type GitHubErrorKind } from "../src";
import { DEFAULT_ENVIRONMENT } from "../src/client";
import { PROFILE_QUERY, REPOSITORIES_QUERY } from "../src/queries";
import {
  type Answer,
  FakeGitHub,
  htmlPage,
  json,
  profile,
  profileFor,
  type QueryName,
  recorded,
  repositoriesPage,
  yearAnswer,
} from "./fake-github";

const TOKEN = "an-invented-token-for-tests";
const NOTHING: DataNeeds = { history: "none", repositories: false, private: "none" };

function run(github: FakeGitHub, needs?: Partial<DataNeeds>, timezone?: string, token = TOKEN) {
  return fetchStats(
    {
      username: "sample-user",
      token,
      ...(needs === undefined ? {} : { needs: { ...NOTHING, ...needs } }),
      ...(timezone === undefined ? {} : { timezone }),
    },
    github.environment,
  );
}

/** The error a fetch ends with. */
async function failure(
  github: FakeGitHub,
  needs?: Partial<DataNeeds>,
  token?: string,
): Promise<GitHubError> {
  try {
    await run(github, needs, undefined, token);
  } catch (error) {
    if (error instanceof GitHubError) return error;
    throw error;
  }
  throw new Error("The fetch should have failed");
}

describe("with GitHub's own answers", () => {
  test("builds a complete stats file", async () => {
    const github = new FakeGitHub({
      Profile: async () => json(await recorded("profile")),
      Year: async (call, nth) => {
        const year = call.variables.from.slice(0, 4);
        if (year === "2026" || year === "2025") return json(await recorded(`year-${year}`));
        return yearAnswer(() => 0)(call, nth);
      },
      Repositories: async ({ variables }) =>
        json(await recorded(variables.after === null ? "repositories-1" : "repositories-2")),
    });
    const stats = await run(github);
    expect(stats).toMatchObject({
      version: 1,
      source: "github",
      fetchedAt: "2026-12-29T07:00:00.000Z",
      today: "2026-12-29",
      user: { login: "octocat", name: "The Octocat", createdAt: "2011-01-25T18:44:36Z" },
      counts: {
        followers: 26_176,
        pullRequests: 8,
        mergedPullRequests: 0,
        issues: 5,
        repositories: 6,
        contributedTo: 0,
      },
    });
    expect(stats.repositories?.map(({ name }) => name)).toEqual([
      "Hello-World",
      "Spoon-Knife",
      "octocat.github.io",
      "git-consortium",
      "hello-worId",
      "test-repo1",
    ]);
    expect(stats.repositories?.[1]).toEqual({
      name: "Spoon-Knife",
      stars: 14_396,
      languages: [
        { name: "HTML", color: "#e34c26", bytes: 355 },
        { name: "CSS", color: "#663399", bytes: 256 },
      ],
    });
    expect(stats.history?.complete).toBeTrue();
    expect(stats.history?.years).toHaveLength(16);
    expect(stats.history?.days[0]?.date).toBe("2011-01-01");
    expect(stats.history?.days.at(-1)?.date).toBe("2026-12-29");
  });
});

describe("what it asks for", () => {
  const years = (github: FakeGitHub) =>
    github.named("Year").map(({ variables }) => Number(variables.from.slice(0, 4)));

  test("repositories that are the user's own, public and not forks", async () => {
    for (const query of [PROFILE_QUERY, REPOSITORIES_QUERY]) {
      expect(query).toMatch(/ownerAffiliations: OWNER,?\s+privacy: \$privacy,?\s+isFork: false/);
    }
    const github = new FakeGitHub({ Repositories: () => json(repositoriesPage(0, 1, null)) });
    await run(github);
    for (const name of ["Profile", "Repositories"] as const) {
      expect(github.named(name).map(({ variables }) => variables.privacy)).toEqual(["PUBLIC"]);
    }
  });

  test("only the profile, when that's all a board needs", async () => {
    const github = new FakeGitHub({});
    const stats = await run(github, NOTHING);
    expect(github.calls.map(({ name }) => name)).toEqual(["Profile"]);
    expect(stats).not.toContainKeys(["history", "repositories"]);
  });

  test.each([
    ["30d", "2026-12-29T00:00:00Z", [2026], false],
    ["30d", "2026-01-10T00:00:00Z", [2025, 2026], false],
    ["6m", "2026-12-29T00:00:00Z", [2026], false],
    ["12m", "2026-12-29T00:00:00Z", [2025, 2026], false],
    ["12m", "2020-06-01T00:00:00Z", [2020], true],
    ["all", "2026-12-29T00:00:00Z", [2020, 2021, 2022, 2023, 2024, 2025, 2026], true],
  ] as const)("the years %s needs on %s", async (history, now, expected, complete) => {
    const github = new FakeGitHub({}, now);
    const stats = await run(github, { history, repositories: false });
    expect(years(github)).toEqual([...expected]);
    expect(stats.history?.complete).toBe(complete);
    expect(stats.history?.years.map(({ year }) => year)).toEqual([...expected]);
    expect(stats.history?.days[0]?.date).toBe(`${expected[0]}-01-01`);
    expect(stats.history?.days.at(-1)?.date).toBe(now.slice(0, 10));
  });

  test("one calendar year at a time, always with both ends", async () => {
    const github = new FakeGitHub({});
    await run(github, { history: "all", repositories: false });
    for (const { variables } of github.named("Year")) {
      const year = variables.from.slice(0, 4);
      expect(variables).toEqual({
        login: "sample-user",
        from: `${year}-01-01T00:00:00Z`,
        to: `${year}-12-31T23:59:59Z`,
        countPrivate: false,
      } as never);
    }
  });

  test("no more than three years at once, and keeps them in order", async () => {
    const slowFirst: Answer = async (call, nth) => {
      await Bun.sleep(nth === 0 ? 30 : 1);
      return yearAnswer()(call, nth);
    };
    const github = new FakeGitHub({ Year: slowFirst });
    const stats = await run(github, { history: "all", repositories: false });
    expect(github.busiest).toBe(3);
    expect(stats.history?.years).toEqual(
      [2020, 2021, 2022, 2023, 2024, 2025, 2026].map((year) => ({
        year,
        commits: year,
        reviews: year - 2000,
      })),
    );
  });

  test("repositories page by page, 100 at a time", async () => {
    const github = new FakeGitHub({
      Repositories: ({ variables }) =>
        json(
          variables.after === null
            ? repositoriesPage(0, 100, "a")
            : variables.after === "a"
              ? repositoriesPage(100, 100, "b")
              : repositoriesPage(200, 7, null),
        ),
    });
    const stats = await run(github, { history: "none", repositories: true });
    expect(github.named("Repositories").map(({ variables }) => variables)).toEqual([
      { login: "sample-user", first: 100, after: null, privacy: "PUBLIC" },
      { login: "sample-user", first: 100, after: "a", privacy: "PUBLIC" },
      { login: "sample-user", first: 100, after: "b", privacy: "PUBLIC" },
    ] as never);
    expect(stats.repositories?.map(({ stars }) => stars)).toEqual(
      Array.from({ length: 207 }, (_, index) => index),
    );
  });

  test("the token goes to GitHub's API and nowhere else, not even after a redirect", async () => {
    const github = new FakeGitHub({ Repositories: () => json(repositoriesPage(0, 1, null)) });
    await run(github);
    for (const { url, init } of github.calls) {
      expect(url).toBe("https://api.github.com/graphql");
      expect(new Headers(init.headers).get("authorization")).toBe(`bearer ${TOKEN}`);
      expect(init.redirect).toBe("error");
      expect(init.body as string).not.toContain(TOKEN);
    }
  });

  test("says what it fetched", async () => {
    const lines: string[] = [];
    const github = new FakeGitHub({ Repositories: () => json(repositoriesPage(0, 1, null)) });
    await fetchStats(
      { username: "sample-user", token: TOKEN, onProgress: (line) => lines.push(line) },
      github.environment,
    );
    expect(lines).toEqual([
      "Fetched the profile of sample-user",
      "Fetched 1 repository",
      "Fetched contributions for 2020 to 2026",
    ]);
  });
});

describe("private work", () => {
  const searches = {
    pullRequests: "author:sample-user is:pr",
    publicPullRequests: "author:sample-user is:pr is:public",
    mergedPullRequests: "author:sample-user is:pr is:merged",
    publicMergedPullRequests: "author:sample-user is:pr is:merged is:public",
    issues: "author:sample-user is:issue",
    publicIssues: "author:sample-user is:issue is:public",
  };
  const counts = {
    pullRequests: { totalCount: 567 },
    mergedPullRequests: { totalCount: 500 },
    issues: { totalCount: 12 },
  };
  /** The search counts a bit differently, but what's private is the same. */
  const visibility: Answer = () =>
    json({
      data: {
        pullRequests: { issueCount: 570 },
        publicPullRequests: { issueCount: 174 },
        mergedPullRequests: { issueCount: 500 },
        publicMergedPullRequests: { issueCount: 163 },
        issues: { issueCount: 12 },
        // Counted a moment later, after another one.
        publicIssues: { issueCount: 13 },
      },
    });

  test("stays out by default, even if the token can see it", async () => {
    const github = new FakeGitHub({
      Profile: () => profileFor("gist, read:org, repo", counts),
      Visibility: visibility,
      Repositories: () => json(repositoriesPage(0, 1, null)),
    });
    const stats = await run(github);
    expect(stats.counts).toMatchObject({ pullRequests: 171, mergedPullRequests: 163, issues: 12 });
    expect(stats).not.toContainKey("private");
    expect(github.named("Visibility").map(({ variables }) => variables)).toEqual([
      searches as never,
    ]);
    for (const { name, variables } of github.calls) {
      if (name === "Profile" || name === "Year") expect(variables.countPrivate).toBeFalse();
      if (name === "Profile" || name === "Repositories") expect(variables.privacy).toBe("PUBLIC");
    }
  });

  test.each([
    ["a workflow's own token", "ghs_invented", undefined, false],
    ["a token without permissions", "ghp_invented", "", false],
    ["a token for something else", "ghp_invented", "gist, public_repo", false],
    ["a fine-grained token, which doesn't say", "github_pat_invented", undefined, true],
  ])("%s", async (_, token, permissions, isAsked) => {
    const github = new FakeGitHub({
      Profile: () =>
        permissions === undefined ? json(profile(counts)) : profileFor(permissions, counts),
      Visibility: visibility,
    });
    const stats = await run(github, {}, undefined, token);
    expect(github.named("Visibility")).toHaveLength(isAsked ? 1 : 0);
    expect(stats.counts.pullRequests).toBe(isAsked ? 171 : 567);
  });

  test.each(["read:user", "user"])(
    "can't be told apart in the contributions of a token with %s",
    async (permission) => {
      const github = new FakeGitHub({ Profile: () => profileFor(`gist, ${permission}`) });
      expect(await failure(github, { history: "30d" })).toMatchObject({
        kind: "token",
        message: `With the permission \`${permission}\`, GitHub counts private work too, and \`count_private\` is off. Use a token without that permission, such as the workflow's own, or turn it on for stats of your own.`,
      });
      expect(github.calls).toHaveLength(1);
      // Without contributions there's nothing to tell apart.
      expect((await run(github, {})).counts.followers).toBe(1);
    },
  );

  test("counts with the user's own token", async () => {
    const github = new FakeGitHub({
      Profile: () => profileFor("read:user, repo", { ...counts, isViewer: true }),
      Year: yearAnswer(() => 1, 0),
      Repositories: () => json(repositoriesPage(0, 1, null)),
    });
    const stats = await run(github, { history: "12m", repositories: true, private: "everything" });
    expect(stats.private).toBe("everything");
    expect(stats.counts).toMatchObject({ pullRequests: 567, mergedPullRequests: 500, issues: 12 });
    expect(github.named("Visibility")).toEqual([]);
    for (const { name, variables } of github.calls) {
      if (name === "Repositories") expect(variables.privacy).toBeNull();
      else expect(variables.countPrivate).toBeTrue();
    }
    expect(github.named("Profile")[0]?.variables.privacy).toBeNull();
  });

  test("takes a weaker token when nothing from inside private repos is wanted", async () => {
    for (const permission of ["read:user", "user"]) {
      const github = new FakeGitHub({
        Profile: () => profileFor(permission, { isViewer: true }),
        Repositories: () => json(repositoriesPage(0, 1, null)),
      });
      const stats = await run(github, {
        history: "12m",
        repositories: true,
        private: "contributions",
      });
      expect(stats.private).toBe("contributions");
      expect(github.named("Year")[0]?.variables.countPrivate).toBeTrue();
      expect(github.named("Repositories")[0]?.variables.privacy).toBe("PUBLIC");
    }
  });

  const guide =
    "Here's how to make one: https://github.com/Bare7a/gh-stats-board/blob/master/docs/action.md#private-work";
  test.each([
    [
      "everything",
      undefined,
      false,
      `Counting private work takes sample-user's own token, a classic one with the permissions \`read:user\` and \`repo\`. The workflow's own token and fine-grained ones can't do it. ${guide}`,
    ],
    [
      "contributions",
      undefined,
      true,
      `Counting private work takes sample-user's own token, a classic one with the permission \`read:user\`. The workflow's own token and fine-grained ones can't do it. ${guide}`,
    ],
    [
      "everything",
      "gist, read:org, repo",
      true,
      "To count private work, this token also needs the permission `read:user`.",
    ],
    [
      "everything",
      "user, public_repo",
      true,
      "To count private work, this token also needs the permission `repo`.",
    ],
    [
      "everything",
      "",
      true,
      "To count private work, this token also needs the permissions `read:user` and `repo`.",
    ],
    [
      "contributions",
      "repo",
      true,
      "To count private work, this token also needs the permission `read:user`.",
    ],
    [
      "contributions",
      "read:user",
      false,
      "This token belongs to someone else, so it can't see all of sample-user's private work. Use sample-user's own.",
    ],
  ] as const)(
    "%s with the permissions %p stops before the numbers come out too low",
    async (work, permissions, isViewer, message) => {
      const github = new FakeGitHub({
        Profile: () =>
          permissions === undefined
            ? json(profile({ isViewer }))
            : profileFor(permissions, { isViewer }),
      });
      const needs = { history: "all", repositories: true, private: work } as const;
      expect(await failure(github, needs)).toMatchObject({ kind: "token", message });
      expect(github.calls).toHaveLength(1);
    },
  );

  test("says how much of it even that token can't see", async () => {
    const lines: string[] = [];
    const github = new FakeGitHub({
      Profile: () => profileFor("read:user", { isViewer: true }),
      Year: yearAnswer(() => 9, 3398),
    });
    await fetchStats(
      {
        username: "sample-user",
        token: TOKEN,
        needs: { ...NOTHING, history: "12m", private: "contributions" },
        onProgress: (line) => lines.push(line),
      },
      github.environment,
    );
    expect(lines).toEqual([
      "Fetched the profile of sample-user",
      "Fetched contributions for 2025 to 2026",
      "6,796 of them are in repos this token can't see, so commits and reviews leave them out",
    ]);
  });
});

describe("today", () => {
  const thirtyDays: Partial<DataNeeds> = { history: "30d" };

  test.each([
    ["2026-12-29T23:30:00Z", "UTC", "2026-12-29"],
    ["2026-12-29T23:30:00Z", "Asia/Tokyo", "2026-12-30"],
    ["2026-12-29T03:30:00Z", "America/New_York", "2026-12-28"],
    ["2026-07-01T03:59:00Z", "America/New_York", "2026-06-30"],
  ])("at %s in %s is %s", async (now, timezone, today) => {
    const stats = await run(new FakeGitHub({}, now), thirtyDays, timezone);
    expect(stats.today).toBe(today);
    expect(stats.history?.days.at(-1)?.date).toBe(today);
  });

  test("can already be next year", async () => {
    const github = new FakeGitHub({}, "2026-12-31T23:30:00Z");
    const stats = await run(github, thirtyDays, "Asia/Tokyo");
    expect(stats.today).toBe("2027-01-01");
    expect(stats.history?.years.map(({ year }) => year)).toEqual([2026, 2027]);
  });

  test("can be the year before an account was created", async () => {
    const github = new FakeGitHub(
      { Profile: () => json(profile({ createdAt: "2027-01-01T00:10:00Z" })) },
      "2027-01-01T01:00:00Z",
    );
    const stats = await run(github, { history: "all", repositories: false }, "America/New_York");
    expect(stats.today).toBe("2026-12-31");
    expect(stats.history?.years.map(({ year }) => year)).toEqual([2026]);
    expect(stats.history?.complete).toBeTrue();
  });
});

describe("when GitHub struggles", () => {
  const hiccup = () =>
    json({ data: null, errors: [{ message: "Something went wrong while executing your query." }] });
  const tooHeavy = () =>
    json({
      ...(repositoriesPage(0, 3, null) as object),
      errors: [{ type: "RESOURCE_LIMITS_EXCEEDED", message: "Too heavy." }],
    });

  /** Fails a few times first. */
  const after = (failures: number, broken: () => Response, answer: Answer): Answer => {
    return (call, nth) => (nth < failures ? broken() : answer(call, nth));
  };
  const works: Answer = () => json(profile());

  test.each([
    ["502", () => htmlPage(502)],
    ["503", () => htmlPage(503)],
    ["504", () => json({ message: "Gateway timeout" }, { status: 504 })],
    ["an HTML page that says all is well", () => htmlPage(200)],
    ["trouble on GitHub's side that says all is well", hiccup],
    [
      "a broken connection",
      () => {
        throw new TypeError("fetch failed");
      },
    ],
    [
      "a timeout",
      () => {
        throw new DOMException("The operation timed out.", "TimeoutError");
      },
    ],
  ])("tries again after %s, and waits longer each time", async (_, broken) => {
    const github = new FakeGitHub({ Profile: after(3, broken, works) });
    const stats = await run(github, NOTHING);
    expect(stats.user.login).toBe("sample-user");
    expect(github.waits).toEqual([1000, 3000, 9000]);
  });

  test.each([
    ["502", () => htmlPage(502), "GitHub answered with an error (502)."],
    ["HTML", () => htmlPage(200), "GitHub sent an error page instead of data."],
    [
      "no connection",
      () => {
        throw new TypeError("fetch failed");
      },
      "GitHub can't be reached. Check the network connection.",
    ],
    [
      "timeouts",
      () => {
        throw new DOMException("The operation timed out.", "TimeoutError");
      },
      "GitHub didn't answer within 20 seconds.",
    ],
  ])("gives up after four tries: %s", async (_, broken, message) => {
    const github = new FakeGitHub({ Profile: broken });
    const error = await failure(github);
    expect(error).toMatchObject({ kind: "network", message });
    expect(github.calls).toHaveLength(4);
  });

  test("says what GitHub said when that doesn't help", async () => {
    const github = new FakeGitHub({ Profile: hiccup });
    expect(await failure(github)).toMatchObject({
      kind: "answer",
      message: "GitHub couldn't answer: Something went wrong while executing your query.",
    });
    expect(github.calls).toHaveLength(4);
  });

  test.each([
    ["502", () => htmlPage(502)],
    ["partial data", tooHeavy],
  ])("asks for half the repositories after %s, and sticks with what worked", async (_, broken) => {
    const github = new FakeGitHub({
      Repositories: ({ variables }) => {
        if (variables.first > 25) return broken();
        return json(
          variables.after === null ? repositoriesPage(0, 25, "a") : repositoriesPage(25, 3, null),
        );
      },
    });
    const stats = await run(github, { history: "none", repositories: true });
    expect(github.named("Repositories").map(({ variables }) => variables.first)).toEqual([
      100, 50, 25, 25,
    ]);
    expect(stats.repositories).toHaveLength(28);
  });

  test("one failed year stops everything else", async () => {
    const github = new FakeGitHub({
      Year: (call, nth) =>
        call.variables.from.startsWith("2021")
          ? json({}, { status: 401 })
          : yearAnswer()(call, nth),
      Repositories: async () => {
        await Bun.sleep(20);
        return json(repositoriesPage(0, 100, "more"));
      },
    });
    const error = await failure(github);
    expect(error.kind).toBe("token");
    await Bun.sleep(60);
    expect(github.named("Repositories").length).toBeLessThan(3);
    expect(github.named("Year").length).toBeLessThan(7);
  });

  /** Doesn't answer until it's cut off. */
  const endless: Answer = ({ init }) =>
    new Promise((_, reject) => {
      init.signal?.addEventListener("abort", () =>
        reject(new DOMException("Cut off", "AbortError")),
      );
    });

  test.each([
    ["is still running", endless],
    ["is about to try again", () => htmlPage(502)],
  ])("the reason is what failed, and not the request it cut off that %s", async (_, other) => {
    const github = new FakeGitHub({
      Year: async () => {
        await Bun.sleep(5);
        return json({}, { status: 401 });
      },
      Repositories: other,
    });
    // Ends early, like the real one.
    github.environment.wait = DEFAULT_ENVIRONMENT.wait;
    expect(await failure(github)).toMatchObject({
      kind: "token",
      message: "GitHub refused the token. Check that it's valid and hasn't expired.",
    });
  });
});

describe("when GitHub says no", () => {
  const problems: [name: string, kind: GitHubErrorKind, answer: () => Response, message: string][] =
    [
      [
        "a refused token",
        "token",
        () => json({ message: "Bad credentials", status: "401" }, { status: 401 }),
        "GitHub refused the token. Check that it's valid and hasn't expired.",
      ],
      [
        "a used up rate limit",
        "rate-limit",
        () =>
          json(
            { message: "API rate limit exceeded" },
            {
              status: 403,
              headers: { "x-ratelimit-remaining": "0", "x-ratelimit-reset": "1798529340" },
            },
          ),
        "GitHub's rate limit for this token is used up. It resets at 2026-12-29 07:29 UTC, in 29 minutes.",
      ],
      [
        "too many requests",
        "rate-limit",
        () => new Response("Slow down", { status: 429, headers: { "retry-after": "60" } }),
        "GitHub's rate limit for this token is used up. It resets at 2026-12-29 07:01 UTC, in 1 minute.",
      ],
      [
        "a rate limit inside an answer",
        "rate-limit",
        () =>
          json(
            { errors: [{ type: "RATE_LIMITED", message: "API rate limit exceeded" }] },
            { headers: { "x-ratelimit-reset": "1798529340" } },
          ),
        "GitHub's rate limit for this token is used up. It resets at 2026-12-29 07:29 UTC, in 29 minutes.",
      ],
      [
        "a secondary rate limit without a time",
        "rate-limit",
        () => json({ message: "You have exceeded a secondary rate limit." }, { status: 403 }),
        "GitHub's rate limit for this token is used up. Try again in an hour.",
      ],
      [
        "another refusal",
        "answer",
        () => json({ message: "Resource not accessible by integration" }, { status: 403 }),
        "GitHub refused the request (403): Resource not accessible by integration",
      ],
      [
        "an unknown user",
        "unknown-user",
        () =>
          json({
            data: { user: null },
            errors: [
              {
                type: "NOT_FOUND",
                path: ["user"],
                message: "Could not resolve to a User with the login of 'sample-user'.",
              },
            ],
          }),
        "There's no GitHub user called \"sample-user\". Organisation accounts aren't supported.",
      ],
      [
        "a user that isn't there, without a word",
        "unknown-user",
        () => json({ data: { user: null } }),
        "There's no GitHub user called \"sample-user\". Organisation accounts aren't supported.",
      ],
      [
        "data with errors next to it",
        "answer",
        () =>
          json({
            ...(profile() as object),
            errors: [{ type: "FORBIDDEN", message: "Resource not accessible by integration" }],
          }),
        "GitHub couldn't answer: Resource not accessible by integration",
      ],
    ];

  test.each(problems)("%s is reported right away", async (_, kind, answer, message) => {
    const github = new FakeGitHub({ Profile: answer });
    const error = await failure(github);
    expect(error).toMatchObject({ kind, message });
    expect(github.calls).toHaveLength(1);
    expect(github.waits).toEqual([]);
  });

  test.each(["Year", "Repositories"] as QueryName[])(
    "partial data in a %s answer never becomes a stats file",
    async (name) => {
      const good: Record<string, Answer> = {
        Year: yearAnswer(),
        Repositories: () => json(repositoriesPage(0, 5, null)),
      };
      const github = new FakeGitHub({
        ...good,
        [name]: async (call: never, nth: number) => {
          const body = (await (await good[name]?.(call, nth))?.json()) as object;
          return json({ ...body, errors: [{ message: "Something went wrong" }] });
        },
      });
      expect(await failure(github)).toMatchObject({
        kind: "answer",
        message: "GitHub couldn't answer: Something went wrong",
      });
    },
  );

  test.each([
    ["a line break", "not-a-\ntoken"],
    ["something invisible", "not-a-\u200btoken"],
    ["nothing", ""],
  ])("a token with %s in it isn't even sent", async (_, token) => {
    const github = new FakeGitHub({});
    expect(await failure(github, NOTHING, token)).toMatchObject({
      kind: "token",
      message:
        "This can't be a GitHub token. It's empty, or there's a space, a line break or something invisible in it. Copy it again.",
    });
    expect(github.calls).toEqual([]);
  });

  test("a page that doesn't say where the next one starts is a problem, not the end", async () => {
    const page = repositoriesPage(0, 100, "more") as {
      data: { user: { repositories: { pageInfo: { endCursor: string | null } } } };
    };
    page.data.user.repositories.pageInfo.endCursor = null;
    const github = new FakeGitHub({ Repositories: () => json(page) });
    expect(await failure(github, { history: "none", repositories: true })).toMatchObject({
      kind: "answer",
      message: "GitHub didn't say where the next page of repositories starts.",
    });
  });

  test("the token never shows up in a message", async () => {
    const github = new FakeGitHub({
      Profile: () => json({ message: `No access for ${TOKEN}` }, { status: 403 }),
    });
    const error = await failure(github);
    expect(error.message).toBe("GitHub refused the request (403): No access for ***");
  });

  test.each([
    ["the languages of a repo", { name: "secret", stargazerCount: 1, languages: null }],
    ["one of them", { name: "secret", stargazerCount: 1, languages: { edges: [null] } }],
    ["a repo", null],
  ])("when GitHub leaves out %s, that's the last thing it says", async (_, node) => {
    const page = repositoriesPage(0, 2, null) as {
      data: { user: { repositories: { nodes: unknown[] } } };
    };
    page.data.user.repositories.nodes[1] = node;
    const lines: string[] = [];
    const github = new FakeGitHub({
      Repositories: () => json(page),
      Year: async (call, nth) => {
        await Bun.sleep(20);
        return yearAnswer()(call, nth);
      },
    });
    const fetching = fetchStats(
      { username: "sample-user", token: TOKEN, onProgress: (line) => lines.push(line) },
      github.environment,
    );
    // Not which one, because it can be private and the log public.
    await expect(fetching).rejects.toThrow("GitHub left out a repo or its languages.");
    await Bun.sleep(150);
    expect(lines).toEqual(["Fetched the profile of sample-user"]);
  });

  test("an answer that makes no sense is noticed", async () => {
    const github = new FakeGitHub({
      Year: (call, nth) => yearAnswer((date) => (date === "2024-05-05" ? -1 : 0))(call, nth),
    });
    const error = await failure(github, { history: "all", repositories: false });
    expect(error.kind).toBe("answer");
    expect(error.message).toStartWith("GitHub sent something unexpected: `history.days[");
  });
});
