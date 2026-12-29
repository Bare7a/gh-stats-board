import { describe, expect, test } from "bun:test";

import {
  type MetricName,
  METRICS,
  MissingStatsError,
  neededData,
  periodStart,
  renderBoard,
} from "@gh-stats-board/core";

import { buildModel } from "../src/board/model";
import { fromDayNumber, fullYears, isDate, toDayNumber, weekday } from "../src/dates";
import { formatFull, formatNumber, formatShare } from "../src/format";
import { languageShares, withoutExcluded } from "../src/stats/languages";
import { shadeDays } from "../src/stats/shading";
import { calculateStreaks } from "../src/stats/streaks";
import type { StatsDay, StatsFile, StatsRepository } from "../src/stats/types";
import { config, createRandom, fixture, FIXTURE_NAMES } from "./helpers";

/** One day per count. */
function days(from: string, counts: readonly number[]): StatsDay[] {
  const start = toDayNumber(from);
  return counts.map((count, index) => ({ date: fromDayNumber(start + index), count }));
}

describe("dates", () => {
  test("know leap days and weekdays", () => {
    expect(fromDayNumber(toDayNumber("2024-02-28") + 1)).toBe("2024-02-29");
    expect(fromDayNumber(toDayNumber("2025-02-28") + 1)).toBe("2025-03-01");
    expect(weekday(toDayNumber("2026-12-27"))).toBe(0);
    expect(weekday(toDayNumber("2026-12-29"))).toBe(2);
    expect(weekday(toDayNumber("1969-12-31"))).toBe(3);
  });

  test("are checked against the calendar", () => {
    expect(isDate("2024-02-29")).toBeTrue();
    for (const text of ["2025-02-29", "2026-13-01", "2026-1-1", "today", "2026-12-29T00:00:00Z"]) {
      expect(isDate(text)).toBeFalse();
    }
  });

  test("whole years count from the anniversary", () => {
    expect(fullYears("2017-05-09", "2026-05-08")).toBe(8);
    expect(fullYears("2017-05-09", "2026-05-09")).toBe(9);
    expect(fullYears("2024-02-29", "2025-02-28")).toBe(0);
    expect(fullYears("2024-02-29", "2025-03-01")).toBe(1);
    // It can already be tomorrow there.
    expect(fullYears("2026-12-30", "2026-12-29")).toBe(0);
  });
});

describe("streaks", () => {
  const today = "2026-12-29";
  /** Ends today. */
  const upToToday = (...counts: number[]) =>
    days(fromDayNumber(toDayNumber(today) - counts.length + 1), counts);

  test.each([
    ["runs up to today", [0, 1, 2, 3], { current: 3, longest: 3 }],
    ["an empty today doesn't break it", [0, 1, 2, 0], { current: 2, longest: 2 }],
    ["an empty yesterday does", [5, 5, 0, 0], { current: 0, longest: 2 }],
    ["today alone counts", [5, 0, 1], { current: 1, longest: 1 }],
    ["the longest can be in the past", [1, 1, 1, 0, 1], { current: 1, longest: 3 }],
    ["never active", [0, 0, 0], { current: 0, longest: 0 }],
    ["active every day", [1, 1, 1], { current: 3, longest: 3 }],
    ["first day ever", [1], { current: 1, longest: 1 }],
    ["nothing on the first day ever", [0], { current: 0, longest: 0 }],
  ])("%s", (_, counts, expected) => {
    expect(calculateStreaks(upToToday(...counts))).toEqual(expected);
  });

  test("carry on over a leap day and new year", () => {
    expect(calculateStreaks(days("2024-02-27", [1, 1, 1, 1])).current).toBe(4);
    expect(calculateStreaks(days("2025-12-30", [1, 1, 1, 1])).current).toBe(4);
  });

  test("days to come don't count, neither GitHub's zeros nor someone's who is ahead of UTC", () => {
    const stats = fixture("developer");
    const streaks = (file: StatsFile) =>
      buildModel(config({ metrics: ["current_streak", "longest_streak"] }), file).metrics;
    const before = streaks(stats);
    const later = days("2026-12-30", [0, 0, 7]);
    const history = { ...stats.history, days: [...(stats.history?.days ?? []), ...later] };
    expect(streaks({ ...stats, history } as StatsFile)).toEqual(before);
  });

  test("use the full history, whatever the period", () => {
    const stats = fixture("developer");
    for (const period of ["30d", "6m", "12m", "all"] as const) {
      const { contributions } = buildModel(config({ contributions: { period } }), stats);
      expect(contributions?.stats.slice(1)).toEqual([
        { name: "current_streak", days: 12 },
        { name: "longest_streak", days: 48 },
      ]);
    }
  });
});

describe("periods", () => {
  test("30 days include today", () => {
    expect(fromDayNumber(periodStart("30d", "2026-12-29"))).toBe("2026-11-30");
  });

  test("heatmaps start on a Sunday, whatever today is", () => {
    for (let offset = 0; offset < 14; offset += 1) {
      const end = toDayNumber("2026-12-20") + offset;
      for (const [period, weeks] of [
        ["6m", 26],
        ["12m", 53],
      ] as const) {
        const start = periodStart(period, fromDayNumber(end));
        expect(weekday(start)).toBe(0);
        expect(Math.ceil((end - start + 1) / 7)).toBe(weeks);
      }
    }
  });

  test("12 months match the first day GitHub showed on 29 December 2026", () => {
    expect(fromDayNumber(periodStart("12m", "2026-12-29"))).toBe("2025-12-28");
  });

  test("totals add up the days on the graph", () => {
    const stats = fixture("developer");
    const history = stats.history?.days ?? [];
    for (const [period, from] of [
      ["30d", "2026-11-30"],
      ["6m", "2026-07-05"],
      ["12m", "2025-12-28"],
      ["all", "2017-01-01"],
    ] as const) {
      const model = buildModel(config({ contributions: { period } }), stats);
      const expected = history
        .filter((day) => day.date >= from)
        .reduce((sum, day) => sum + day.count, 0);
      expect(model.contributions?.stats[0]).toEqual({ name: "total", value: expected });
      const graph = model.contributions?.graph;
      if (graph?.kind === "bars") {
        expect(graph.bars.reduce((sum, bar) => sum + bar.value, 0)).toBe(expected);
      }
    }
  });

  test("all time has a bar per year, or per month for a young account", () => {
    const bars = (stats: StatsFile) => {
      const graph = buildModel(config({ contributions: { period: "all" } }), stats).contributions
        ?.graph;
      return graph?.kind === "bars" ? graph.bars.map((bar) => bar.label) : [];
    };
    expect(bars(fixture("developer"))).toEqual(
      Array.from({ length: 10 }, (_, index) => String(2017 + index)),
    );
    expect(bars(fixture("new-account"))).toEqual(["Dec 2026"]);

    const joinedOn = (date: string, days: StatsDay[] = []) => {
      const stats = fixture("developer");
      stats.user.createdAt = `${date}T00:00:00Z`;
      for (const day of stats.history?.days ?? []) {
        if (day.date < date) day.count = days.find((other) => other.date === day.date)?.count ?? 0;
      }
      return stats;
    };
    // Three whole years is the limit.
    expect(bars(joinedOn("2023-12-30"))).toHaveLength(37);
    expect(bars(joinedOn("2023-12-29"))).toHaveLength(10);
    // Commits can be older than the account.
    const older = joinedOn("2026-06-01", [{ date: "2024-02-03", count: 1 }]);
    expect(bars(older).slice(0, 2)).toEqual(["Feb 2024", "Mar 2024"]);
    expect(bars(joinedOn("2026-06-01", [{ date: "2023-02-03", count: 1 }]))).toHaveLength(10);
  });

  test("months before joining only show when they hold something", () => {
    const stats = fixture("new-account");
    const day = stats.history?.days.find(({ date }) => date === "2026-10-05");
    if (day !== undefined) day.count = 4;
    const { contributions } = buildModel(config({ contributions: { period: "all" } }), stats);
    expect(contributions?.graph).toEqual({
      kind: "bars",
      bars: [
        { label: "Oct 2026", value: 4 },
        { label: "Nov 2026", value: 0 },
        { label: "Dec 2026", value: 3 },
      ],
    });
  });

  test("an account from tomorrow still gets a bar", () => {
    // Created just now, seen from where it's still last year.
    const stats = fixture("new-account");
    stats.user.createdAt = "2027-01-01T01:00:00Z";
    for (const day of stats.history?.days ?? []) day.count = 0;
    const { contributions } = buildModel(config({ contributions: { period: "all" } }), stats);
    expect(contributions?.graph).toEqual({ kind: "bars", bars: [{ label: "Dec 2026", value: 0 }] });
  });

  test("days before a new account's history are empty, not missing", () => {
    const { contributions } = buildModel(config(), fixture("new-account"));
    expect(contributions?.graph).toMatchObject({ kind: "heatmap" });
    const graph = contributions?.graph;
    if (graph?.kind === "heatmap") {
      expect(graph.weeks).toHaveLength(53);
      expect(graph.weeks.flat()).toHaveLength(52 * 7 + 3);
    }
  });
});

describe("shading", () => {
  test("empty days stay empty and active ones never look empty", () => {
    expect(shadeDays([0, 1, 0, 9])).toEqual([0, 2, 0, 4]);
    expect(shadeDays([])).toEqual([]);
    expect(shadeDays([0, 0])).toEqual([0, 0]);
  });

  test("different counts fall into four equal groups, busiest darkest", () => {
    expect(shadeDays([1, 2, 3, 4, 5, 6, 7, 8])).toEqual([1, 1, 2, 2, 3, 3, 4, 4]);
    expect(shadeDays([80, 1, 30, 2])).toEqual([4, 1, 3, 2]);
  });

  test("one record day doesn't fade all others", () => {
    const shades = shadeDays([...Array.from({ length: 99 }, (_, index) => index + 1), 100_000]);
    expect([1, 2, 3, 4].map((shade) => shades.filter((entry) => entry === shade).length)).toEqual([
      25, 25, 25, 25,
    ]);
  });

  test("the same count always gets the same shade", () => {
    const random = createRandom(3);
    const counts = Array.from({ length: 365 }, () => Math.floor(random() * 6));
    const shades = shadeDays(counts);
    for (const count of new Set(counts)) {
      expect(new Set(shades.filter((_, index) => counts[index] === count)).size).toBe(1);
    }
    // Busier is never lighter.
    const pairs = counts.map((count, index) => [count, shades[index] ?? 0] as const);
    pairs.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    expect(pairs.map(([, shade]) => shade)).toEqual(pairs.map(([, shade]) => shade).toSorted());
  });
});

describe("languages", () => {
  const all = { limit: 10, exclude: [] };
  const repository = (name: string, languages: Record<string, number>): StatsRepository => ({
    name,
    stars: 1,
    languages: Object.entries(languages).map(([language, bytes]) => ({
      name: language,
      color: "#123456",
      bytes,
    })),
  });
  const shares = (languages: Record<string, number>, options = {}) =>
    languageShares([repository("a", languages)], { ...all, ...options }).map(
      ({ name, share }) => `${name} ${formatShare(share)}`,
    );

  test("add up across repositories, largest first", () => {
    const result = languageShares(
      [repository("a", { Go: 100, Rust: 250 }), repository("b", { Go: 650 })],
      all,
    );
    expect(result.map(({ name, share }) => [name, share])).toEqual([
      ["Go", 750],
      ["Rust", 250],
    ]);
  });

  test("always add up to 100, and rounding never changes the order", () => {
    expect(shares({ A: 1, B: 1, C: 1 })).toEqual(["A 33.4%", "B 33.3%", "C 33.3%"]);
    const random = createRandom(9);
    for (let round = 0; round < 500; round += 1) {
      const count = 1 + Math.floor(random() * 15);
      const languages = Object.fromEntries(
        Array.from({ length: count }, (_, index) => [
          `L${index}`,
          1 + Math.floor(random() ** 6 * 1e9),
        ]),
      );
      const limit = 1 + Math.floor(random() * 10);
      const result = languageShares([repository("a", languages)], { ...all, limit });
      expect(result.reduce((sum, { share }) => sum + share, 0)).toBe(1000);
      const named = result.filter(({ isOther }) => !isOther).map(({ share }) => share);
      expect(named).toEqual(named.toSorted((a, b) => b - a));
      expect(named.length).toBe(Math.min(count, limit));
    }
  });

  test("past the limit become Other", () => {
    expect(shares({ A: 50, B: 30, C: 15, D: 5 }, { limit: 2 })).toEqual([
      "A 50.0%",
      "B 30.0%",
      "Other 20.0%",
    ]);
  });

  test("an Other that rounds to nothing is left out", () => {
    expect(shares({ A: 1_000_000, B: 1 }, { limit: 1 })).toEqual(["A 100.0%"]);
  });

  test("a language called Other isn't mistaken for the rest", () => {
    const result = languageShares([repository("a", { Other: 5, Go: 3, C: 2 })], {
      ...all,
      limit: 1,
    });
    expect(result.map(({ name, isOther }) => [name, isOther])).toEqual([
      ["Other", false],
      ["Other", true],
    ]);
  });

  test("exclusions go before shares, in any letter case", () => {
    expect(shares({ HTML: 900, Go: 75, C: 25 }, { exclude: ["html"] })).toEqual([
      "Go 75.0%",
      "C 25.0%",
    ]);
    expect(
      withoutExcluded(
        [repository("Dotfiles", { Vim: 9 }), repository("app", { Go: 1 })],
        ["dotfiles"],
      ).map(({ name }) => name),
    ).toEqual(["app"]);
  });

  test("nothing left is an empty list", () => {
    expect(languageShares([], all)).toEqual([]);
    expect(shares({ HTML: 5 }, { exclude: ["HTML"] })).toEqual([]);
    expect(shares({ Empty: 0 })).toEqual([]);
  });

  test("ties don't depend on the order repositories come in", () => {
    const one = [repository("a", { B: 5 }), repository("b", { A: 5 })];
    expect(languageShares(one, all)).toEqual(languageShares(one.toReversed(), all));
  });
});

describe("metrics", () => {
  const values = (stats: StatsFile, file = {}) => {
    const { metrics = [] } = buildModel(config({ metrics: [...METRICS], ...file }), stats);
    const entries = metrics.map((metric) => [
      metric.name,
      "days" in metric ? { days: metric.days } : metric.value,
    ]);
    return Object.fromEntries(entries) as Record<MetricName, number | { days: number }>;
  };

  test("come from the stats file or are added up from it", () => {
    expect(values(fixture("developer"))).toEqual({
      stars: 1204,
      commits: 3310,
      pull_requests: 264,
      merged_pull_requests: 187,
      reviews: 412,
      issues: 96,
      contributed_to: 14,
      repositories: 27,
      followers: 342,
      account_age: 9,
      contributions: 7444,
      current_streak: { days: 12 },
      longest_streak: { days: 48 },
    });
  });

  test("contributions and streaks are the same as in their own section", () => {
    for (const name of FIXTURE_NAMES) {
      // Since joining, which the section calls "all".
      const file = { contributions: { period: "all" } } as const;
      const { contributions } = buildModel(config(file), fixture(name));
      const metrics = values(fixture(name), { contributions: false });
      expect(contributions?.stats).toEqual([
        { name: "total", value: metrics.contributions as number },
        { name: "current_streak", ...(metrics.current_streak as { days: number }) },
        { name: "longest_streak", ...(metrics.longest_streak as { days: number }) },
      ]);
    }
  });

  test("excluded repositories lose their stars but are still counted", () => {
    const stats = fixture("developer");
    const popular = stats.repositories?.toSorted((a, b) => b.stars - a.stars)[0];
    const name = popular?.name.toUpperCase() ?? "";
    const { stars, repositories } = values(stats, { exclude_repositories: [name] });
    expect(stars).toBe(1204 - (popular?.stars ?? 0));
    expect(repositories).toBe(27);
  });
});

describe("numbers", () => {
  test.each([
    [0, "0"],
    [999, "999"],
    [1000, "1,000"],
    [1234, "1,234"],
    [9999, "9,999"],
    [10_000, "10k"],
    [12_345, "12.3k"],
    [99_949, "99.9k"],
    [99_950, "100k"],
    [123_456, "123k"],
    [999_499, "999k"],
    [999_500, "1M"],
    [1_000_000, "1M"],
    [1_234_567, "1.2M"],
    [999_999_999, "1B"],
    [11_851_851_852, "11.9B"],
    [2_500_000_000_000, "2.5T"],
  ])("%d is %s", (value, expected) => {
    expect(formatNumber(value)).toBe(expected);
  });

  test("are written out in full for screen readers", () => {
    expect(formatFull(11_851_851_852)).toBe("11,851,851,852");
    expect(formatFull(12)).toBe("12");
  });
});

describe("data needs", () => {
  test("only ask for what the config shows", () => {
    const only = (file: object) =>
      neededData(
        config({ contributions: false, metrics: ["followers"], languages: false, ...file }),
      );
    expect(only({})).toMatchObject({ history: "none", repositories: false });
    expect(only({ metrics: ["stars"] })).toMatchObject({ history: "none", repositories: true });
    expect(only({ languages: { limit: 3 } })).toMatchObject({
      history: "none",
      repositories: true,
    });
    expect(only({ metrics: ["commits"] }).history).toBe("all");
    expect(only({ metrics: ["reviews"] }).history).toBe("all");
    expect(only({ metrics: ["contributions"] }).history).toBe("all");
    expect(only({ metrics: ["current_streak"] }).history).toBe("all");
    expect(only({ metrics: ["longest_streak"] }).history).toBe("all");
    for (const period of ["30d", "6m", "12m", "all"] as const) {
      expect(only({ contributions: { period, show: ["graph"] } }).history).toBe(period);
      expect(only({ contributions: { period, show: ["total"] } }).history).toBe(period);
      expect(only({ contributions: { period, show: ["current_streak"] } }).history).toBe("all");
      expect(only({ contributions: { period, show: ["longest_streak"] } }).history).toBe("all");
    }
  });

  test("only ask for private work with the setting, and never for more than the board shows", () => {
    const needed = (file: object) =>
      neededData(
        config({ contributions: false, metrics: ["followers"], languages: false, ...file }),
      ).private;
    const graph = { contributions: { period: "12m", show: ["graph"] } };
    const languages = { languages: { limit: 3 } };
    expect(needed({ ...graph, ...languages, metrics: [...METRICS] })).toBe("none");

    const on = (file: object) => needed({ count_private: true, ...file });
    expect(on({ metrics: ["followers", "account_age"] })).toBe("none");
    expect(on(graph)).toBe("contributions");
    for (const name of ["commits", "reviews", "contributions", "current_streak", "longest_streak"])
      expect(on({ metrics: ["followers", name] })).toBe("contributions");
    expect(on(languages)).toBe("everything");
    for (const name of [
      "stars",
      "pull_requests",
      "merged_pull_requests",
      "issues",
      "contributed_to",
      "repositories",
    ])
      expect(on({ ...graph, metrics: ["commits", name] })).toBe("everything");
  });

  test("a board that has what it needs is drawn, whatever else is missing", () => {
    const stats = fixture("developer");
    const { history, repositories, ...rest } = stats;
    const metrics = config({ contributions: false, languages: false, metrics: ["followers"] });
    expect(() => renderBoard(metrics, rest)).not.toThrow();

    // Enough for 12 months, without streaks or commits.
    const recent = {
      complete: false,
      years: history?.years.slice(-2) ?? [],
      days: history?.days.filter((day) => day.date >= "2025-01-01") ?? [],
    };
    const graph = config({
      contributions: { period: "12m", show: ["graph", "total"] },
      metrics: ["stars"],
    });
    const board = renderBoard(graph, {
      ...rest,
      history: recent,
      repositories: repositories ?? [],
    });
    expect(board).toEqual(renderBoard(graph, stats));
  });

  /** Why a board isn't drawn. Empty if it is. */
  const complaint = (file: object, stats: StatsFile) => {
    try {
      renderBoard(config(file), stats);
      return "";
    } catch (error) {
      expect(error).toBeInstanceOf(MissingStatsError);
      return (error as Error).message;
    }
  };

  test("public and private numbers never pass for each other", () => {
    const sample = fixture("developer");
    const real: StatsFile = { ...sample, source: "github" };
    const withContributions: StatsFile = { ...real, private: "contributions" };
    const withEverything: StatsFile = { ...real, private: "everything" };
    const on = { count_private: true };
    const missing =
      "The stats file is missing private work, for `count_private`. Fetch it again with this config.";
    expect(complaint(on, real)).toBe(missing);
    expect(complaint(on, withContributions)).toBe(missing);
    expect(complaint(on, withEverything)).toBe("");

    const commits = { contributions: false, metrics: ["commits"], languages: false };
    expect(complaint({ ...on, ...commits }, real)).toBe(missing);
    expect(complaint({ ...on, ...commits }, withContributions)).toBe("");
    expect(complaint({ ...on, ...commits }, withEverything)).toBe("");

    for (const stats of [withContributions, withEverything]) {
      expect(complaint({}, stats)).toBe(
        "The stats file counts private work, and `count_private` is off. Turn it on, or fetch the file again with this config.",
      );
      // Followers are never private.
      expect(complaint({ ...commits, metrics: ["followers"] }, stats)).toBe("");
    }
    // Made-up people do for both.
    expect(renderBoard(config(on), sample)).toEqual(renderBoard(config({}), sample));
    expect(renderBoard(config(on), withEverything)).toEqual(renderBoard(config({}), real));
  });

  test("a board that misses something isn't drawn, and says what", () => {
    const stats = fixture("developer");
    const { history: _, repositories: __, ...rest } = stats;
    const message = (file: object, incomplete: StatsFile = rest) => complaint(file, incomplete);
    expect(message({})).toBe(
      "The stats file is missing the full history, for streaks, commits; and repositories, for stars and languages. Fetch it again with this config.",
    );
    expect(
      message({
        contributions: { period: "6m", show: ["graph"] },
        metrics: false,
        languages: false,
      }),
    ).toBe(
      "The stats file is missing daily contributions for the `6m` period. Fetch it again with this config.",
    );
    const short: StatsFile = {
      ...rest,
      history: {
        complete: false,
        years: [{ year: 2026, commits: 1, reviews: 1 }],
        days: stats.history?.days.filter((day) => day.date >= "2026-01-01") ?? [],
      },
    };
    const year = {
      contributions: { period: "12m", show: ["graph"] },
      metrics: false,
      languages: false,
    };
    expect(message(year, short)).toContain("daily contributions for the `12m` period");
    expect(
      message({ metrics: ["reviews"], contributions: false, languages: false }, short),
    ).toContain("the full history, for reviews");
    // Named once, even when both sections show streaks.
    const metrics = ["current_streak", "contributions"];
    expect(message({ metrics, languages: false }, short)).toContain(
      "the full history, for streaks, all contributions. Fetch",
    );
    const half = { ...year, contributions: { period: "6m", show: ["graph"] } };
    expect(message(half, short)).toBe("");
  });

  test("every sample has every stat", () => {
    for (const name of FIXTURE_NAMES) {
      const { history, repositories } = fixture(name);
      expect(history?.complete).toBeTrue();
      expect(repositories).toBeDefined();
    }
  });
});
