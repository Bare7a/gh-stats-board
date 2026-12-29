import { dataReasons, neededData, possiblePrivateWork } from "../config/needs";
import type { Config, ContributionsConfig } from "../config/types";
import {
  dateParts,
  type DayNumber,
  fromDayNumber,
  fullYears,
  MONTH_NAMES,
  toDayNumber,
} from "../dates";
import type { ContributionItem, MetricName, Period } from "../names";
import { type LanguageShare, languageShares, withoutExcluded } from "../stats/languages";
import { periodStart } from "../stats/periods";
import { type Shade, shadeDays } from "../stats/shading";
import { calculateStreaks } from "../stats/streaks";
import type { StatsDay, StatsFile } from "../stats/types";

/** What the board shows, before any layout. */
export interface BoardModel {
  login: string;
  /** Left out when hidden. */
  contributions?: ContributionsModel;
  metrics?: MetricValue[];
  languages?: LanguageShare[];
}

export interface ContributionsModel {
  period: Period;
  graph?: Graph;
  /** In the config's order. */
  stats: ContributionStat[];
  /** How many come before the graph. */
  statsBeforeGraph: number;
}

/** A count, or days, which show their unit. */
export type StatValue = { value: number } | { days: number };

export type ContributionStat = { name: Exclude<ContributionItem, "graph"> } & StatValue;

export type MetricValue = { name: MetricName } & StatValue;

export type Graph = Heatmap | Bars;

export interface Heatmap {
  kind: "heatmap";
  /** Sunday to Saturday. Only the last can be shorter. */
  weeks: Shade[][];
  /** At the column they start in. */
  months: { column: number; label: string }[];
}

export interface Bars {
  kind: "bars";
  bars: { label: string; value: number }[];
}

/** Nothing is drawn, because a guess would be wrong. */
export class MissingStatsError extends Error {
  override name = "MissingStatsError";
}

export function buildModel(config: Config, file: StatsFile): BoardModel {
  assertComplete(config, file);
  const repositories = withoutExcluded(file.repositories ?? [], config.exclude_repositories);
  const stats = { ...file, repositories };
  const model: BoardModel = { login: stats.user.login };
  // GitHub sends zeros for days to come, which would end every streak.
  const past = (stats.history?.days ?? []).filter((day) => day.date <= stats.today);
  if (config.contributions !== false) {
    model.contributions = buildContributions(config.contributions, stats, past);
  }
  if (config.metrics !== false) {
    model.metrics = config.metrics.map((name) => ({
      name,
      ...metricValue(name, stats, past),
    }));
  }
  if (config.languages !== false) {
    model.languages = languageShares(repositories, config.languages);
  }
  return model;
}

function assertComplete(config: Config, stats: StatsFile): void {
  const needs = neededData(config);
  const reasons = dataReasons(config);
  const missing: string[] = [];
  if (needs.history !== "none") {
    const { history } = stats;
    const first = history?.days[0]?.date;
    if (needs.history === "all") {
      if (history?.complete !== true) {
        missing.push(`the full history, for ${reasons.fullHistory.join(", ")}`);
      }
    } else if (
      history === undefined ||
      first === undefined ||
      // A complete history that starts later belongs to a new account.
      (!history.complete && toDayNumber(first) > periodStart(needs.history, stats.today))
    ) {
      missing.push(`daily contributions for the \`${needs.history}\` period`);
    }
  }
  if (needs.repositories && stats.repositories === undefined) {
    missing.push(`repositories, for ${reasons.repositories.join(" and ")}`);
  }
  // Sample people are made up, so they do for any config.
  const counted = stats.source === "sample" ? needs.private : (stats.private ?? "none");
  if (needs.private !== "none" && counted !== needs.private && counted !== "everything") {
    missing.push("private work, for `count_private`");
  }
  if (missing.length > 0) {
    throw new MissingStatsError(
      `The stats file is missing ${missing.join("; and ")}. Fetch it again with this config.`,
    );
  }
  if (!config.count_private && counted !== "none" && possiblePrivateWork(config) !== "none") {
    throw new MissingStatsError(
      "The stats file counts private work, and `count_private` is off. Turn it on, or fetch the file again with this config.",
    );
  }
}

/** `past` is every day up to today. */
function metricValue(name: MetricName, stats: StatsFile, past: readonly StatsDay[]): StatValue {
  const { counts, history, repositories, today, user } = stats;
  const years = history?.years ?? [];
  switch (name) {
    case "stars":
      return { value: sumOf(repositories ?? [], (repository) => repository.stars) };
    case "commits":
      return { value: sumOf(years, (year) => year.commits) };
    case "reviews":
      return { value: sumOf(years, (year) => year.reviews) };
    case "pull_requests":
      return { value: counts.pullRequests };
    case "merged_pull_requests":
      return { value: counts.mergedPullRequests };
    case "issues":
      return { value: counts.issues };
    case "contributed_to":
      return { value: counts.contributedTo };
    case "repositories":
      return { value: counts.repositories };
    case "followers":
      return { value: counts.followers };
    case "account_age":
      return { value: fullYears(user.createdAt.slice(0, 10), today) };
    case "contributions":
      return { value: sumOf(past, (day) => day.count) };
    case "current_streak":
      return { days: calculateStreaks(past).current };
    case "longest_streak":
      return { days: calculateStreaks(past).longest };
  }
}

function sumOf<T>(items: readonly T[], count: (item: T) => number): number {
  return items.reduce((sum, item) => sum + count(item), 0);
}

function buildContributions(
  { period, show }: ContributionsConfig,
  stats: StatsFile,
  past: readonly StatsDay[],
): ContributionsModel {
  const { today } = stats;
  const days = period === "all" ? past : daysSince(past, periodStart(period, today), today);
  const streaks = calculateStreaks(past);
  const items: ContributionStat[] = [];
  for (const name of show) {
    if (name === "total") {
      items.push({ name, value: sumOf(days, (day) => day.count) });
    } else if (name === "current_streak") {
      items.push({ name, days: streaks.current });
    } else if (name === "longest_streak") {
      items.push({ name, days: streaks.longest });
    }
  }
  const place = show.indexOf("graph");
  if (place === -1) return { period, stats: items, statsBeforeGraph: 0 };
  return { period, graph: buildGraph(period, days, stats), stats: items, statsBeforeGraph: place };
}

/** One entry per day. Days before the history are empty. */
function daysSince(days: readonly StatsDay[], start: DayNumber, today: string): StatsDay[] {
  const counts = new Map(days.map((day) => [day.date, day.count]));
  const length = toDayNumber(today) - start + 1;
  return Array.from({ length }, (_, index) => {
    const date = fromDayNumber(start + index);
    return { date, count: counts.get(date) ?? 0 };
  });
}

function buildGraph(period: Period, days: readonly StatsDay[], stats: StatsFile): Graph {
  switch (period) {
    case "30d":
      return {
        kind: "bars",
        bars: days.map((day) => ({ label: dayLabel(day.date), value: day.count })),
      };
    case "6m":
    case "12m":
      return buildHeatmap(days);
    case "all":
      return buildHistoryBars(days, stats);
  }
}

function dayLabel(date: string): string {
  const { month, day } = dateParts(date);
  return `${MONTH_NAMES[month - 1]} ${day}`;
}

function buildHeatmap(days: readonly StatsDay[]): Heatmap {
  const shades = shadeDays(days.map((day) => day.count));
  const weeks: Shade[][] = [];
  const months: Heatmap["months"] = [];
  let lastMonth = 0;
  for (let index = 0; index < days.length; index += 7) {
    const { month } = dateParts((days[index] as StatsDay).date);
    if (month !== lastMonth) {
      months.push({ column: weeks.length, label: MONTH_NAMES[month - 1] as string });
      lastMonth = month;
    }
    weeks.push(shades.slice(index, index + 7));
  }
  return { kind: "heatmap", weeks, months };
}

/** Below this, a bar per month, because yearly ones would be too few. */
const YEARS_FOR_YEARLY_BARS = 3;

function buildHistoryBars(days: readonly StatsDay[], stats: StatsFile): Bars {
  // The history starts in January. Months before joining only show if they hold something.
  const joined = stats.user.createdAt.slice(0, 10);
  const firstActive = days.find(({ count }) => count > 0)?.date ?? stats.today;
  const start = [joined, firstActive, stats.today].toSorted()[0] as string;
  const byYear = fullYears(start, stats.today) >= YEARS_FOR_YEARLY_BARS;
  const totals = new Map<string, number>();
  for (const { date, count } of days) {
    if (!byYear && date.slice(0, 7) < start.slice(0, 7)) continue;
    const key = date.slice(0, byYear ? 4 : 7);
    totals.set(key, (totals.get(key) ?? 0) + count);
  }
  const bars = [...totals].map(([key, value]) => ({
    label: byYear ? key : `${MONTH_NAMES[Number(key.slice(5)) - 1]} ${key.slice(0, 4)}`,
    value,
  }));
  return { kind: "bars", bars };
}
