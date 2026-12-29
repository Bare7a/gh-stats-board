import type { Config } from "../config/types";
import { formatDays, formatFull, formatNumber, formatShare } from "../format";
import { CONTRIBUTION_LABELS, METRIC_LABELS, PERIOD_LABELS, type SectionName } from "../names";
import type { LanguageShare } from "../stats/languages";
import { barsMinWidth, barsPart } from "./bars";
import { heatmapMinWidth, heatmapPart, heatmapWithRoom } from "./heatmap";
import { METRIC_ICONS } from "./icons";
import { languageBar, languageNames } from "./languages";
import type { BoardModel, ContributionsModel, MetricValue, StatValue } from "./model";
import type { Box, Panel } from "./nodes";
import {
  type Context,
  divider,
  emptySpace,
  group,
  heading,
  inset,
  type Part,
  partsHeight,
  rowWidth,
  stackParts,
  type Stat,
  statColumn,
  statRows,
  statTiles,
  text,
  tileWidth,
} from "./parts";
import { lineHeight } from "./text";

/** Says how much room it needs, then fills what it gets. */
export interface Section {
  /** Any narrower, and something is cut off. */
  minWidth: number;
  /** How tall it needs to be. */
  measure(width: number): number;
  /** How much of a height would stay empty, or stretch it. */
  emptySpace(width: number, height: number): number;
  draw(box: Box): Panel;
}

/** Only the ones the config shows. */
export function createSections(
  config: Config,
  model: BoardModel,
  context: Context,
): Partial<Record<SectionName, Section>> {
  const { contributions, metrics, languages } = model;
  const sections: Partial<Record<SectionName, Section>> = {};
  if (contributions !== undefined) {
    sections.contributions = contributionsSection(contributions, context);
  }
  if (metrics !== undefined) sections.metrics = metricsSection(metrics, context);
  if (languages !== undefined && config.languages !== false) {
    const { percentages } = config.languages;
    sections.languages = languagesSection(languages, percentages, noLanguages(config), context);
  }
  return sections;
}

/** A heading, then the parts that `arrange` picks for a width. */
function section(
  name: SectionName,
  context: Context,
  contentMinWidth: number,
  note: string | undefined,
  arrange: (width: number) => Part[],
): Section {
  const { sectionPadding, partGap } = context.sizes;
  const top = (width: number) => heading(context, name, note, width);
  const parts = (width: number) => [top(width), ...arrange(width)];
  return {
    minWidth: Math.max(contentMinWidth, top(0).minWidth) + sectionPadding * 2,
    measure: (width) =>
      Math.ceil(partsHeight(parts(width - sectionPadding * 2), partGap)) + sectionPadding * 2,
    emptySpace: (width, height) =>
      emptySpace(parts(width - sectionPadding * 2), height - sectionPadding * 2, partGap),
    draw(box) {
      const content = inset(box, sectionPadding);
      return {
        type: "panel",
        name,
        box,
        fill: "card",
        radius: context.radius.section,
        children: stackParts(content, parts(content.width), partGap),
      };
    },
  };
}

function contributionsSection(model: ContributionsModel, context: Context): Section {
  const { graph, period } = model;
  const stats = model.stats.map((stat) => toStat(CONTRIBUTION_LABELS[stat.name], stat));
  // Streaks don't depend on the period, so alone they don't name it.
  const usesPeriod = graph !== undefined || model.stats.some((stat) => stat.name === "total");

  const above = stats.slice(0, model.statsBeforeGraph);
  const below = stats.slice(model.statsBeforeGraph);

  let minWidth = Math.max(tilesMinWidth(context, above), tilesMinWidth(context, below));
  if (graph?.kind === "heatmap") {
    minWidth = Math.max(minWidth, heatmapMinWidth(context, graph.weeks.length));
  } else if (graph !== undefined) {
    minWidth = Math.max(minWidth, barsMinWidth(graph));
  }

  const note = usesPeriod ? PERIOD_LABELS[period] : undefined;
  return section("contributions", context, minWidth, note, (width) => {
    const tiles = (some: readonly Stat[]) =>
      some.length === 0 ? [] : [statTilesOrRows(context, some, width)];
    if (graph === undefined) return tiles(stats);
    if (graph.kind === "bars") return [...tiles(above), barsPart(context, graph), ...tiles(below)];
    // There's one place beside the graph, so not for numbers on both sides.
    if (stats.length > 0 && (above.length === 0 || below.length === 0)) {
      const beside = graphWithStatsBeside(context, graph, stats, width, above.length > 0);
      if (beside !== undefined) return [beside];
    }
    return [...tiles(above), heatmapPart(context, graph, width), ...tiles(below)];
  });
}

/** All of these tiles in one row. */
function tilesMinWidth(context: Context, stats: readonly Stat[]): number {
  if (stats.length === 0) return 0;
  return stats.length * tileWidth(context, stats) + (stats.length - 1) * context.sizes.tile.gap;
}

/** Side by side, if both fit. */
function graphWithStatsBeside(
  context: Context,
  graph: Parameters<typeof heatmapWithRoom>[1],
  stats: readonly Stat[],
  width: number,
  statsFirst: boolean,
): Part | undefined {
  const heatmap = heatmapWithRoom(context, graph, width);
  if (heatmap === undefined) return undefined;
  const column = statColumn(context, stats);
  const gap = context.sizes.sectionPadding;
  const room = width - heatmap.width - gap * 2 - 1;
  if (room < column.width) return undefined;
  // Lines fill a wide section better than a column.
  const numbers = room >= rowWidth(context, stats) ? statRows(context, stats) : column;
  return {
    height: Math.max(heatmap.height, numbers.height),
    grow: 1,
    // Numbers can spread out, but the squares next to them can't.
    isRigid: true,
    draw(box) {
      const line = box.x + (statsFirst ? room : heatmap.width) + gap;
      const [graphX, numbersX] = statsFirst ? [line + 1 + gap, box.x] : [box.x, line + 1 + gap];
      return group("graph-and-stats", box, [
        heatmap.draw({ ...box, x: graphX, width: heatmap.width }),
        divider({ ...box, x: line, width: 1 }),
        numbers.draw({ ...box, x: numbersX, width: room }),
      ]);
    },
  };
}

function toStat(label: string, stat: StatValue): Stat {
  return "days" in stat
    ? { label, ...formatDays(stat.days) }
    : { label, value: formatNumber(stat.value) };
}

function metricsSection(metrics: readonly MetricValue[], context: Context): Section {
  const stats = metrics.map((metric): Stat => {
    const stat = toStat(METRIC_LABELS[metric.name], metric);
    return context.icons.metrics ? { ...stat, icon: METRIC_ICONS[metric.name] } : stat;
  });
  return section("metrics", context, rowWidth(context, stats), undefined, (width) => [
    statTilesOrRows(context, stats, width),
  ]);
}

/** Tiles, or lines when two tiles don't fit side by side. */
function statTilesOrRows(context: Context, stats: readonly Stat[], width: number): Part {
  const two = tileWidth(context, stats) * 2 + context.sizes.tile.gap;
  const useRows = width < two && width >= rowWidth(context, stats);
  return useRows ? statRows(context, stats) : statTiles(context, stats, width);
}

/** Instead of an empty bar. */
function noLanguages(config: Config): string {
  return config.count_private ? "No code to show yet" : "No public code to show yet";
}

function languagesSection(
  languages: readonly LanguageShare[],
  percentages: boolean,
  messageIfNone: string,
  context: Context,
): Section {
  return section("languages", context, 180, undefined, (width) => {
    if (languages.length === 0) return [messagePart(context, messageIfNone)];
    return [languageBar(context, languages), languageNames(context, languages, percentages, width)];
  });
}

function messagePart(context: Context, message: string): Part {
  const { label } = context.sizes;
  return {
    height: lineHeight(label),
    grow: 1,
    draw: (box) => text(context, box, message, { size: label }, "muted"),
  };
}

/** The numbers in words, unrounded, in the board's order. */
export function describeBoard(model: BoardModel, config: Config): string {
  const { contributions, metrics = [], languages } = model;
  const sentences: Record<SectionName, string[]> = {
    contributions: contributions === undefined ? [] : describeContributions(contributions),
    metrics: metrics.map((metric) => `${METRIC_LABELS[metric.name]}: ${inWords(metric)}`),
    languages: languages === undefined ? [] : [describeLanguages(languages, config)],
  };
  return `${config.order.flatMap((name) => sentences[name]).join(". ")}.`;
}

function describeContributions({ period, stats }: ContributionsModel): string[] {
  const when = PERIOD_LABELS[period].toLowerCase();
  if (stats.length === 0) return [`Contribution graph, ${when}`];
  return stats.map((stat) => {
    const label = CONTRIBUTION_LABELS[stat.name];
    // Streaks don't depend on the period.
    return `${stat.name === "total" ? `${label}, ${when}` : label}: ${inWords(stat)}`;
  });
}

function describeLanguages(languages: readonly LanguageShare[], config: Config): string {
  if (languages.length === 0) return noLanguages(config);
  return `Languages: ${languages.map(({ name, share }) => `${name} ${formatShare(share)}`).join(", ")}`;
}

function inWords(stat: StatValue): string {
  return "days" in stat
    ? `${formatFull(stat.days)} ${formatDays(stat.days).unit}`
    : formatFull(stat.value);
}
