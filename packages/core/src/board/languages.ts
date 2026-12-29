import { formatShare } from "../format";
import type { LanguageShare } from "../stats/languages";
import type { Block, Box, Paint, SceneNode } from "./nodes";
import { type Context, group, type Part, spreadEvenly, sum, text } from "./parts";
import { lineHeight } from "./text";

const BAR_GAP = 2;
/** Always visible, however small. */
const MIN_SLICE = 2;

export function languageBar(context: Context, languages: readonly LanguageShare[]): Part {
  const height = context.sizes.languageBar;
  return {
    height,
    grow: 0,
    draw(box) {
      const room = box.width - BAR_GAP * (languages.length - 1);
      const widths = languages.map(({ share }) => Math.max(MIN_SLICE, (share / 1000) * room));
      // The widest slice pays for the slivers. It can be "Other".
      const widest = widths.indexOf(Math.max(...widths));
      widths[widest] = (widths[widest] ?? 0) - (sum(widths) - room);
      const round = context.radius.small === 0 ? 0 : height / 2;
      let { x } = box;
      const slices = languages.map((language, index): Block => {
        const width = widths[index] ?? 0;
        const slice: Block = {
          type: "block",
          name: "slice",
          box: { x, y: box.y, width, height },
          fill: languagePaint(languages, index),
          radius: [
            index === 0 ? Math.min(round, width) : 0,
            index === languages.length - 1 ? Math.min(round, width) : 0,
          ],
        };
        x += width + BAR_GAP;
        return slice;
      });
      return group("language-bar", box, slices);
    },
  };
}

/** So one long name doesn't space out all the others. */
const LONGEST_NAME = 13;
const COLUMN_GAP = 18;
const LINE_GAP = 6;
/** Between a dot and its name. */
const DOT_GAP = 7;

/** In one row from edge to edge, like the bar above. In columns if there's no room for that. */
export function languageNames(
  context: Context,
  languages: readonly LanguageShare[],
  percentages: boolean,
  width: number,
): Part {
  const { meter, sizes } = context;
  const style = { size: sizes.label };
  const dotRoom = dotSize(context) + DOT_GAP;
  const shareWidth = (share: string) => (percentages ? meter.width(` ${share}`, style) : 0);
  const items = languages.map(({ name, share }, index) => ({
    index,
    name,
    nameWidth: meter.width(name, style),
    share: formatShare(share),
  }));

  // Two digits for each share, or the board's height could change from day to day.
  const besides = dotRoom + shareWidth("99.9%") + COLUMN_GAP;
  const needed = sum(items.map(({ nameWidth }) => nameWidth + besides)) - COLUMN_GAP;
  const isOneRow = items.length > 1 && needed <= width;

  const shareRoom = shareWidth("100.0%");
  const widest = Math.max(...items.map(({ nameWidth }) => nameWidth));
  const item = dotRoom + Math.min(widest, LONGEST_NAME * sizes.label) + shareRoom;
  const most = Math.max(1, Math.floor((width + COLUMN_GAP) / (item + COLUMN_GAP)));
  const rows = isOneRow
    ? [items]
    : spreadEvenly(items, Math.min(items.length, Math.max(2, Math.ceil(items.length / most))));
  return {
    height: rows.length * (lineHeight(sizes.label) + LINE_GAP) - LINE_GAP,
    grow: 1,
    draw(box) {
      const height = (box.height + LINE_GAP) / rows.length;
      const column = (box.width + COLUMN_GAP) / (rows[0]?.length ?? 1) - COLUMN_GAP;
      const nodes = rows.flatMap((row, rowIndex) => {
        const widths = row.map(({ nameWidth, share }) =>
          isOneRow ? dotRoom + nameWidth + shareWidth(share) : column,
        );
        const gap = isOneRow ? (box.width - sum(widths)) / (row.length - 1) : COLUMN_GAP;
        return row.map(({ index, name, nameWidth, share }, place) => {
          const cell = {
            x: box.x + sum(widths.slice(0, place)) + place * gap,
            y: box.y + rowIndex * height,
            width: widths[place] ?? 0,
            height: height - LINE_GAP,
          };
          return drawName(context, cell, {
            name,
            nameRoom: isOneRow ? nameWidth : column - dotRoom - shareRoom,
            share: percentages ? share : undefined,
            fill: languagePaint(languages, index),
          });
        });
      });
      return group("language-names", box, nodes);
    },
  };
}

function dotSize({ sizes }: Context): number {
  return Math.round(sizes.label * 0.7);
}

interface Entry {
  name: string;
  /** Longer names are cut off. */
  nameRoom: number;
  share: string | undefined;
  fill: Paint;
}

function drawName(context: Context, cell: Box, { name, nameRoom, share, fill }: Entry): SceneNode {
  const size = context.sizes.label;
  const dot = dotSize(context);
  const label = { ...cell, x: cell.x + dot + DOT_GAP, width: cell.width - dot - DOT_GAP };
  const node = text(context, { ...label, width: nameRoom }, name, { size }, "text");
  node.box = label;
  if (share !== undefined) node.suffix = { text: share, size, fill: "muted" };
  const middle = cell.y + (cell.height - dot) / 2;
  const round = context.radius.small === 0 ? 0 : dot / 2;
  return group("language", cell, [
    {
      type: "block",
      name: "dot",
      box: { x: cell.x, y: middle, width: dot, height: dot },
      fill,
      radius: [round, round],
    },
    node,
  ]);
}

/** For languages without a colour. Readable on dark and light. */
const FALLBACK_COLORS = ["#a371f7", "#db61a2", "#e3873c", "#39a0a5", "#7d8590"] as const;

function languagePaint(languages: readonly LanguageShare[], index: number): Paint {
  const language = languages[index];
  if (language === undefined || language.isOther) return "muted";
  if (language.color !== null) return { hex: language.color };
  const before = languages.slice(0, index).filter((entry) => entry.color === null).length;
  return { hex: FALLBACK_COLORS[before % FALLBACK_COLORS.length] as string };
}
