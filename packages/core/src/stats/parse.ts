import * as z from "zod";

import { dateParts, isDate, toDayNumber } from "../dates";
import { formatPath, type Problem } from "../problem";
import type { StatsFile } from "./types";

const count = z
  .int({ error: "has to be a whole number, 0 or more" })
  .min(0, { error: "has to be a whole number, 0 or more" });
const text = z.string({ error: "has to be text" }).min(1, { error: "can't be empty" });
const date = z
  .string({ error: "has to be a date like 2026-12-29" })
  .refine(isDate, { error: "has to be a date like 2026-12-29" });
const time = z.iso.datetime({ error: "has to be a UTC time like 2026-12-29T04:37:00Z" });
const year = z.int({ error: "has to be a year" }).min(1970, { error: "has to be a year" });

const statsSchema = z.object(
  {
    version: z.literal(1),
    source: z.enum(["github", "sample"], { error: 'has to be "github" or "sample"' }),
    private: z
      .enum(["contributions", "everything"], {
        error: 'has to be "contributions" or "everything", or left out',
      })
      .optional(),
    fetchedAt: time,
    today: date,
    user: z.object(
      {
        login: text,
        name: z.string({ error: "has to be text or null" }).nullable(),
        createdAt: time,
      },
      { error: "is missing" },
    ),
    counts: z.object(
      {
        followers: count,
        pullRequests: count,
        mergedPullRequests: count,
        issues: count,
        repositories: count,
        contributedTo: count,
      },
      { error: "is missing" },
    ),
    history: z
      .object(
        {
          complete: z.boolean({ error: "has to be true or false" }),
          years: z.array(z.object({ year, commits: count, reviews: count }), {
            error: "has to be a list",
          }),
          days: z.array(z.object({ date, count }), { error: "has to be a list" }),
        },
        { error: "has to be a group" },
      )
      .optional(),
    repositories: z
      .array(
        z.object({
          name: text,
          stars: count,
          languages: z.array(
            z.object({
              name: text,
              // Hex only, so a file can't put markup into the SVG.
              color: z
                .string({ error: "has to be a colour like #3178c6, or null" })
                .regex(/^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i, {
                  error: "has to be a colour like #3178c6, or null",
                })
                .nullable(),
              bytes: count,
            }),
            { error: "has to be a list" },
          ),
        }),
        { error: "has to be a list" },
      )
      .optional(),
  },
  { error: "isn't a stats file" },
) satisfies z.ZodType<StatsFile>;

/** More say nothing new. */
const MAX_PROBLEMS = 20;

/** Reads and checks a stats file. */
export function parseStats(json: string): { stats: StatsFile } | { problems: Problem[] } {
  let value: unknown;
  try {
    value = JSON.parse(json);
  } catch {
    return { problems: [{ path: "", message: "This isn't a stats file: it isn't valid JSON." }] };
  }
  return checkStats(value);
}

/** For a file that's already parsed. */
export function checkStats(value: unknown): { stats: StatsFile } | { problems: Problem[] } {
  if (typeof value !== "object" || value === null || !("version" in value)) {
    const message = "This isn't a stats file. Make one with `gh-stats-board fetch`.";
    return { problems: [{ path: "", message }] };
  }
  if (value.version !== 1) {
    const message = `This stats file has version ${JSON.stringify(value.version)}, and this release reads version 1. Fetch it again.`;
    return { problems: [{ path: "version", message }] };
  }
  const result = statsSchema.safeParse(value);
  if (!result.success) {
    const problems = result.error.issues.slice(0, MAX_PROBLEMS).map((issue) => {
      const path = formatPath(issue.path);
      return { path, message: `\`${path}\` ${issue.message}.` };
    });
    return { problems };
  }
  const problems = checkHistory(result.data);
  return problems.length > 0 ? { problems } : { stats: result.data };
}

/** A missing day or year would make totals and streaks wrong. */
function checkHistory(stats: StatsFile): Problem[] {
  const { history, today, user } = stats;
  if (history === undefined) return [];
  const { days, years, complete } = history;
  const problems: Problem[] = [];
  const add = (path: string, message: string) => problems.push({ path, message });

  const firstDay = days[0];
  const firstYear = years[0];
  if (firstDay === undefined || firstYear === undefined) {
    add("history", "`history` has no days or no years. Fetch the stats again.");
    return problems;
  }
  const start = toDayNumber(firstDay.date);
  const gap = days.findIndex((day, index) => toDayNumber(day.date) !== start + index);
  if (gap !== -1) {
    add(
      `history.days[${gap}]`,
      `\`history.days[${gap}]\` should be the day after the one before it.`,
    );
  } else if (days.at(-1)?.date !== today) {
    add("history.days", `\`history.days\` has to end at \`today\`, which is ${today}.`);
  }
  const thisYear = dateParts(today).year;
  if (years.some((entry, index) => entry.year !== firstYear.year + index)) {
    add("history.years", "`history.years` has to list every year once, oldest first.");
  } else if (years.at(-1)?.year !== thisYear || dateParts(firstDay.date).year !== firstYear.year) {
    add("history.years", "`history.years` has to cover the same years as `history.days`.");
  }
  const joined = user.createdAt.slice(0, 10);
  if (complete && firstDay.date > joined) {
    add(
      "history.complete",
      `\`history.complete\` is true, but the history starts on ${firstDay.date} and the account is from ${joined}.`,
    );
  }
  return problems;
}
