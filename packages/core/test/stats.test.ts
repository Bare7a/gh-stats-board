import { describe, expect, test } from "bun:test";

import { checkStats, parseStats, type StatsFile } from "@gh-stats-board/core";

import { fixture, FIXTURE_NAMES } from "./helpers";

/** Messages for a sample with one change. */
function problemsAfter(change: (stats: StatsFile) => void): string[] {
  const stats = fixture("new-account");
  change(stats);
  const result = checkStats(stats);
  return "problems" in result ? result.problems.map(({ message }) => message) : [];
}

describe("stats files", () => {
  test("the samples are valid, marked as samples and unchanged by reading", async () => {
    for (const name of FIXTURE_NAMES) {
      const text = await Bun.file(`${import.meta.dir}/../../../fixtures/${name}.json`).text();
      const result = parseStats(text);
      expect(result).toEqual({ stats: JSON.parse(text) });
      expect(fixture(name).source).toBe("sample");
    }
  });

  test("history and repositories can be left out", () => {
    expect(
      problemsAfter((stats) => {
        delete stats.history;
        delete stats.repositories;
      }),
    ).toEqual([]);
  });

  test.each([
    ["", "This isn't a stats file: it isn't valid JSON."],
    ["version: 1", "This isn't a stats file: it isn't valid JSON."],
    ["[]", "This isn't a stats file. Make one with `gh-stats-board fetch`."],
    ["null", "This isn't a stats file. Make one with `gh-stats-board fetch`."],
    [
      '{"version":2}',
      "This stats file has version 2, and this release reads version 1. Fetch it again.",
    ],
  ])("%s isn't one", (text, message) => {
    expect(parseStats(text)).toEqual({ problems: [expect.objectContaining({ message })] });
  });

  test("wrong values are named with their place", () => {
    const messages = problemsAfter((stats) => {
      Object.assign(stats, { source: "elsewhere", private: true, today: "2026-02-30" });
      Object.assign(stats.counts, { followers: -1, issues: 1.5 });
      Object.assign(stats.history?.days[3] ?? {}, { count: "7" });
    });
    expect(messages).toEqual([
      '`source` has to be "github" or "sample".',
      '`private` has to be "contributions" or "everything", or left out.',
      "`today` has to be a date like 2026-12-29.",
      "`counts.followers` has to be a whole number, 0 or more.",
      "`counts.issues` has to be a whole number, 0 or more.",
      "`history.days[3].count` has to be a whole number, 0 or more.",
    ]);
  });

  test("a colour can't carry markup into the board", () => {
    const messages = problemsAfter((stats) => {
      const languages = [{ name: "Evil", color: '"/><script>', bytes: 1 }];
      stats.repositories = [{ name: "a", stars: 0, languages }];
    });
    expect(messages).toEqual([
      "`repositories[0].languages[0].color` has to be a colour like #3178c6, or null.",
    ]);
  });

  test("a long list of problems is cut short", () => {
    const messages = problemsAfter((stats) => {
      for (const day of stats.history?.days ?? []) day.count = -1;
    });
    expect(messages).toHaveLength(20);
  });

  // A gap would silently make streaks and totals wrong.
  test.each([
    [
      "a missing day",
      (stats: StatsFile) => stats.history?.days.splice(10, 1),
      "`history.days[10]` should be the day after the one before it.",
    ],
    [
      "days that stop early",
      (stats: StatsFile) => stats.history?.days.pop(),
      "`history.days` has to end at `today`, which is 2026-12-29.",
    ],
    [
      "no days",
      (stats: StatsFile) => stats.history?.days.splice(0),
      "`history` has no days or no years. Fetch the stats again.",
    ],
    [
      "a missing year",
      (stats: StatsFile) => stats.history?.years.unshift({ year: 2024, commits: 0, reviews: 0 }),
      "`history.years` has to list every year once, oldest first.",
    ],
    [
      "years that don't match the days",
      (stats: StatsFile) => stats.history?.years.unshift({ year: 2025, commits: 0, reviews: 0 }),
      "`history.years` has to cover the same years as `history.days`.",
    ],
    [
      "a history that isn't as complete as it says",
      (stats: StatsFile) => Object.assign(stats.user, { createdAt: "2020-01-01T00:00:00Z" }),
      "`history.complete` is true, but the history starts on 2026-01-01 and the account is from 2020-01-01.",
    ],
    [
      "a first year that starts late",
      (stats: StatsFile) => {
        Object.assign(stats.user, { createdAt: "2026-03-04T05:06:07Z" });
        stats.history?.days.splice(0, 200);
      },
      "`history.complete` is true, but the history starts on 2026-07-20 and the account is from 2026-03-04.",
    ],
  ])("%s is noticed", (_, change, message) => {
    expect(problemsAfter(change)).toEqual([message]);
  });
});
