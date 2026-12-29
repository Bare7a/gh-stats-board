import type { Config } from "../config/types";
import { SECTION_LABELS, type SectionName } from "../names";
import { type IconName, SECTION_ICONS } from "./icons";
import type { Sizes } from "./layouts";
import type { Block, Box, Group, Icon, Paint, Panel, SceneNode, Text } from "./nodes";
import { lineHeight, TextMeter, type TextStyle } from "./text";

/** What sections need to size and draw themselves. */
export interface Context {
  sizes: Sizes;
  meter: TextMeter;
  icons: { sections: boolean; metrics: boolean };
  /** Corner radius, by shape. */
  radius: { board: number; section: number; tile: number; small: number };
}

export function createContext(config: Config, sizes: Sizes): Context {
  const meter = new TextMeter(config.theme.font);
  const { icons } = config;
  const { radius } = config.theme;
  return {
    meter,
    sizes: {
      ...sizes,
      heading: sizes.heading * meter.scale,
      label: sizes.label * meter.scale,
      number: sizes.number * meter.scale,
      axis: sizes.axis * meter.scale,
    },
    icons: {
      sections: icons === true || icons === "sections",
      metrics: icons === true || icons === "metrics",
    },
    radius: {
      board: radius,
      section: Math.round(radius * 0.7),
      tile: Math.round(radius * 0.5),
      small: Math.min(2, radius),
    },
  };
}

/** Something to stack in a section. */
export interface Part {
  /** The height it needs. */
  height: number;
  /** Its share of spare height. */
  grow: number;
  /** More height only puts space around it. */
  isRigid?: true;
  /** How much of a height it uses without looking stretched. Default: all. */
  fills?(height: number): number;
  draw(box: Box): SceneNode;
}

export function partsHeight(parts: readonly Part[], gap: number): number {
  return sum(parts.map((part) => part.height)) + gap * Math.max(0, parts.length - 1);
}

/** Shares out spare height. What a part can't use goes to one without a limit. */
function shareHeight(parts: readonly Part[], height: number, gap: number): number[] {
  const spare = Math.max(0, height - partsHeight(parts, gap));
  const shares = Math.max(1, sum(parts.map((part) => part.grow)));
  const heights = parts.map((part) => part.height + (spare * part.grow) / shares);
  const taker = parts.findIndex((part) => part.grow > 0 && part.fills === undefined);
  if (taker === -1) return heights;
  const used = parts.map((part, index) => usedOf(part, heights[index] ?? 0));
  const rest = sum(heights) - sum(used);
  return used.map((part, index) => (index === taker ? part + rest : part));
}

function usedOf(part: Part, height: number): number {
  return part.fills?.(height) ?? height;
}

/** Height that's only space, or stretches something. */
export function emptySpace(parts: readonly Part[], height: number, gap: number): number {
  const heights = shareHeight(parts, height, gap);
  return sum(
    parts.map((part, index) => {
      const own = heights[index] ?? 0;
      return own - (part.isRigid ? part.height : usedOf(part, own));
    }),
  );
}

/** Fills the box from top to bottom. */
export function stackParts(box: Box, parts: readonly Part[], gap: number): SceneNode[] {
  const heights = shareHeight(parts, box.height, gap);
  let { y } = box;
  return parts.map((part, index) => {
    const height = heights[index] ?? part.height;
    const node = part.draw({ x: box.x, y, width: box.width, height });
    y += height + gap;
    return node;
  });
}

const HEADING_SPACING = 0.6;

/** Below `minWidth`, it would have to be shortened. */
export function heading(
  context: Context,
  section: SectionName,
  note: string | undefined,
  width: number,
): Part & { minWidth: number } {
  const { sizes, meter, icons } = context;
  const title = SECTION_LABELS[section].toUpperCase();
  const titleStyle: TextStyle = { size: sizes.heading, bold: true, spacing: HEADING_SPACING };
  const noteStyle: TextStyle = { size: sizes.label };
  const iconRoom = icons.sections ? sizes.icon + 8 : 0;
  const titleWidth = iconRoom + meter.width(title, titleStyle);
  const noteWidth = note === undefined ? 0 : meter.width(note, noteStyle);
  const line = Math.max(lineHeight(sizes.heading), lineHeight(sizes.label), sizes.icon);
  // On a very narrow board, the note gets its own line.
  const fits = titleWidth + 12 + noteWidth <= width;

  return {
    minWidth: Math.max(titleWidth, noteWidth),
    height: note === undefined || fits ? line : line * 2,
    grow: 0,
    draw(box) {
      const children: SceneNode[] = [];
      const top = { ...box, height: line };
      if (icons.sections) children.push(icon(SECTION_ICONS[section], top, sizes.icon, "accent"));
      const besideTitle = note !== undefined && fits ? noteWidth + 12 : 0;
      children.push(
        text(
          context,
          { ...top, x: top.x + iconRoom, width: top.width - iconRoom - besideTitle },
          title,
          titleStyle,
          "muted",
        ),
      );
      if (note !== undefined) {
        const noteBox = fits
          ? { ...top, x: top.x + top.width - noteWidth, width: noteWidth }
          : { ...top, y: top.y + line };
        children.push(text(context, noteBox, note, noteStyle, "muted", fits ? "end" : "start"));
      }
      return group("heading", box, children);
    },
  };
}

export interface Stat {
  label: string;
  value: string;
  /** Small text after the number, such as "days". */
  unit?: string;
  icon?: IconName;
}

const ICON_GAP = 6;

function labelWidth({ sizes, meter }: Context, stat: Stat): number {
  const iconRoom = stat.icon === undefined ? 0 : sizes.icon + ICON_GAP;
  return iconRoom + meter.width(stat.label, { size: sizes.label });
}

function valueWidth({ sizes, meter }: Context, stat: Stat): number {
  const style = { size: sizes.number, bold: true };
  if (stat.unit === undefined) return meter.width(stat.value, style);
  // The space is as wide as in the number.
  return meter.width(`${stat.value} `, style) + meter.width(stat.unit, { size: sizes.label });
}

/** The narrowest tile that shortens nothing. */
export function tileWidth(context: Context, stats: readonly Stat[]): number {
  const widest = Math.max(
    ...stats.map((stat) => Math.max(labelWidth(context, stat), valueWidth(context, stat))),
  );
  return Math.ceil(widest) + context.sizes.tile.paddingX * 2;
}

/** The narrowest line that shortens nothing. */
export function rowWidth(context: Context, stats: readonly Stat[]): number {
  const widths = stats.map((stat) => labelWidth(context, stat) + 8 + valueWidth(context, stat));
  return Math.ceil(Math.max(...widths));
}

const LABEL_TO_NUMBER = 3;

/** Label above number. */
function stackedHeight({ sizes }: Context): number {
  return lineHeight(sizes.label) + LABEL_TO_NUMBER + lineHeight(sizes.number);
}

/** Taller than this, a tile looks empty. */
const MAX_STRETCH = 1.5;

/** As many per row as fit, and every row full. Spare height means more rows before taller tiles. */
export function statTiles(context: Context, stats: readonly Stat[], width: number): Part {
  const { gap, paddingY } = context.sizes.tile;
  const most = Math.max(1, Math.floor((width + gap) / (tileWidth(context, stats) + gap)));
  const fewest = Math.ceil(stats.length / most);
  const tileHeight = stackedHeight(context) + paddingY * 2;
  const heightOf = (rows: number, tile: number) => rows * tile + (rows - 1) * gap;
  const rowsIn = (height: number) => {
    const rows = Math.floor((height + gap) / (tileHeight + gap));
    return Math.min(Math.max(rows, fewest), stats.length);
  };
  return {
    height: heightOf(fewest, tileHeight),
    grow: 2,
    fills: (height) => Math.min(height, heightOf(rowsIn(height), tileHeight * MAX_STRETCH)),
    draw(box) {
      const rows = spreadEvenly(stats, rowsIn(box.height));
      const height = (box.height - (rows.length - 1) * gap) / rows.length;
      const tiles = rows.flatMap((row, rowIndex) => {
        const y = box.y + rowIndex * (height + gap);
        const tile = (box.width - (row.length - 1) * gap) / row.length;
        return row.map((stat, index) =>
          statTile(context, stat, { x: box.x + index * (tile + gap), y, width: tile, height }),
        );
      });
      return group("tiles", box, tiles);
    },
  };
}

function statTile(context: Context, stat: Stat, box: Box): Panel {
  return {
    type: "panel",
    name: "tile",
    box,
    fill: "background",
    radius: context.radius.tile,
    children: [stackedStat(context, stat, inset(box, context.sizes.tile.paddingX, 0))],
  };
}

/** Centred vertically. */
function stackedStat(context: Context, stat: Stat, box: Box): Group {
  const { sizes } = context;
  const height = stackedHeight(context);
  const top = box.y + (box.height - height) / 2;
  const labelBox = { ...box, y: top, height: lineHeight(sizes.label) };
  const numberBox = {
    ...box,
    y: labelBox.y + labelBox.height + LABEL_TO_NUMBER,
    height: lineHeight(sizes.number),
  };
  return group("stat", { ...box, y: top, height }, [
    ...statLabel(context, stat, labelBox),
    statValue(context, stat, numberBox, "start"),
  ]);
}

/** One below the other, without tiles. Fits beside a graph. */
export function statColumn(context: Context, stats: readonly Stat[]): Part & { width: number } {
  const height = stackedHeight(context);
  const gap = context.sizes.partGap;
  return {
    width: tileWidth(context, stats) - context.sizes.tile.paddingX * 2,
    height: stats.length * height + (stats.length - 1) * gap,
    grow: 1,
    draw(box) {
      const slot = box.height / stats.length;
      return group(
        "stats",
        box,
        stats.map((stat, index) =>
          stackedStat(context, stat, { ...box, y: box.y + index * slot, height: slot }),
        ),
      );
    },
  };
}

/** Label on the left, number on the right. */
export function statRows(context: Context, stats: readonly Stat[]): Part {
  const { sizes } = context;
  return {
    height: stats.length * sizes.row + (stats.length - 1),
    grow: 1,
    draw(box) {
      const height = (box.height - (stats.length - 1)) / stats.length;
      const children = stats.flatMap((stat, index): SceneNode[] => {
        const y = box.y + index * (height + 1);
        const row = statRow(context, stat, { ...box, y, height });
        return index === 0 ? [row] : [divider({ ...box, y: y - 1, height: 1 }), row];
      });
      return group("rows", box, children);
    },
  };
}

function statRow(context: Context, stat: Stat, box: Box): Group {
  const value = Math.min(box.width, valueWidth(context, stat));
  const label = { ...box, width: Math.max(0, box.width - value - 8) };
  return group("stat", box, [
    ...statLabel(context, stat, label),
    statValue(context, stat, { ...box, x: box.x + box.width - value, width: value }, "end"),
  ]);
}

function statLabel(context: Context, stat: Stat, box: Box): SceneNode[] {
  const { sizes } = context;
  const iconRoom = stat.icon === undefined ? 0 : sizes.icon + ICON_GAP;
  const label = { ...box, x: box.x + iconRoom, width: box.width - iconRoom };
  const node = text(context, label, stat.label, { size: sizes.label }, "muted");
  return stat.icon === undefined ? [node] : [icon(stat.icon, box, sizes.icon, "accent"), node];
}

function statValue(context: Context, stat: Stat, box: Box, align: Text["align"]): Text {
  const { sizes } = context;
  const node = text(context, box, stat.value, { size: sizes.number, bold: true }, "text", align);
  if (stat.unit !== undefined) {
    node.suffix = { text: stat.unit, size: sizes.label, fill: "muted" };
  }
  return node;
}

/** Fuller rows first. */
export function spreadEvenly<T>(items: readonly T[], rows: number): T[][] {
  const fewest = Math.floor(items.length / rows);
  const larger = items.length % rows;
  let start = 0;
  return Array.from({ length: rows }, (_, index) => {
    const end = start + fewest + (index < larger ? 1 : 0);
    const row = items.slice(start, end);
    start = end;
    return row;
  });
}

export function text(
  context: Context,
  box: Box,
  content: string,
  { size, bold = false, spacing = 0 }: TextStyle,
  fill: Paint,
  align: Text["align"] = "start",
): Text {
  const fitted = context.meter.fit(content, box.width + 0.01, { size, bold, spacing });
  return { type: "text", box, text: fitted, size, bold, spacing, fill, align };
}

/** At the left edge, centred vertically. */
export function icon(name: IconName, box: Box, size: number, fill: Paint): Icon {
  const y = box.y + (box.height - size) / 2;
  return { type: "icon", box: { x: box.x, y, width: size, height: size }, icon: name, fill };
}

export function divider(box: Box): Block {
  return { type: "block", name: "divider", box, fill: "border", radius: [0, 0] };
}

export function group(name: string, box: Box, children: SceneNode[]): Group {
  return { type: "group", name, box, children };
}

export function inset(box: Box, x: number, y: number = x): Box {
  return {
    x: box.x + x,
    y: box.y + y,
    width: box.width - x * 2,
    height: box.height - y * 2,
  };
}

export function sum(values: readonly number[]): number {
  return values.reduce((total, value) => total + value, 0);
}
