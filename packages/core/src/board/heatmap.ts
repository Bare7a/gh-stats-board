import type { Heatmap } from "./model";
import type { Box, Cells, SceneNode } from "./nodes";
import { type Context, group, type Part, text } from "./parts";
import { lineHeight } from "./text";

/** How a heatmap fits a width. */
interface HeatmapPlan {
  strips: number;
  /** Weeks per strip. */
  columns: number;
  /** From one square to the next. */
  pitch: number;
  square: number;
  width: number;
}

const DAYS = 7;
/** Between strips. */
const STRIP_GAP = 10;
/** Pixels that may stay unused, so that squares sit on whole ones. */
const SNAP = 8;

/** Weeks wrap onto another strip when squares would get too small. */
function fillWidth(context: Context, weeks: number, width: number): HeatmapPlan {
  for (let strips = 1; ; strips += 1) {
    const columns = Math.ceil(weeks / strips);
    const plan = planWithPitch(strips, columns, (width + gapFor(width / columns)) / columns);
    if (plan.square >= context.sizes.square.min || columns === 1) return plan;
  }
}

/** The largest squares, with room beside them. */
function largestSquares(context: Context, weeks: number): HeatmapPlan {
  const square = context.sizes.square.max;
  return planWithPitch(1, weeks, square + gapFor(square + 3));
}

function planWithPitch(strips: number, columns: number, exact: number): HeatmapPlan {
  const whole = Math.floor(exact);
  const pitch = (exact - whole) * columns <= SNAP ? whole : exact;
  const gap = gapFor(pitch);
  return { strips, columns, pitch, square: pitch - gap, width: columns * pitch - gap };
}

function gapFor(pitch: number): number {
  return pitch < 12 ? 2 : 3;
}

/** Rounded up, so the next strip starts on a whole pixel. */
function stripHeight({ sizes }: Context, { pitch, square }: HeatmapPlan): number {
  return Math.ceil(lineHeight(sizes.axis) + 3 + DAYS * pitch - (pitch - square));
}

function planHeight(context: Context, plan: HeatmapPlan): number {
  return plan.strips * stripHeight(context, plan) + (plan.strips - 1) * STRIP_GAP;
}

/** Across a whole section. */
export function heatmapPart(context: Context, heatmap: Heatmap, width: number): Part {
  const plan = fillWidth(context, heatmap.weeks.length, width);
  return {
    height: planHeight(context, plan),
    grow: 1,
    // The squares follow from the width.
    isRigid: true,
    draw: (box) => drawHeatmap(context, heatmap, plan, box),
  };
}

/** With room beside it, or undefined if it needs the width. */
export function heatmapWithRoom(
  context: Context,
  heatmap: Heatmap,
  width: number,
): (Part & { width: number }) | undefined {
  const plan = largestSquares(context, heatmap.weeks.length);
  if (plan.width >= width) return undefined;
  return {
    width: plan.width,
    height: planHeight(context, plan),
    grow: 1,
    draw: (box) => drawHeatmap(context, heatmap, plan, box),
  };
}

/** Every week in one strip. */
export function heatmapMinWidth({ sizes }: Context, weeks: number): number {
  const pitch = sizes.square.min + gapFor(sizes.square.min + 2);
  return weeks * pitch - (pitch - sizes.square.min);
}

function drawHeatmap(context: Context, heatmap: Heatmap, plan: HeatmapPlan, box: Box): SceneNode {
  const height = planHeight(context, plan);
  // On a whole pixel, where squares look sharp.
  const top = Math.floor(box.y + (box.height - height) / 2);
  const strip = { x: box.x, width: box.width, height: stripHeight(context, plan) };
  const children: SceneNode[] = [];
  for (let index = 0; index < plan.strips; index += 1) {
    const first = index * plan.columns;
    const weeks = heatmap.weeks.slice(first, first + plan.columns);
    const stripBox = { ...strip, y: top + index * (strip.height + STRIP_GAP) };
    children.push(...monthLabels(context, heatmap, plan, first, weeks.length, stripBox));
    children.push(squares(context, weeks, plan, stripBox));
  }
  return group("graph", { ...box, y: top, height }, children);
}

function squares(context: Context, weeks: Heatmap["weeks"], plan: HeatmapPlan, strip: Box): Cells {
  const y = strip.y + lineHeight(context.sizes.axis) + 3;
  const height = DAYS * plan.pitch - (plan.pitch - plan.square);
  return {
    type: "cells",
    box: { x: strip.x, y, width: plan.width, height },
    size: plan.square,
    radius: context.radius.small,
    cells: weeks.flatMap((week, column) =>
      week.map((shade, day) => ({
        x: strip.x + column * plan.pitch,
        y: y + day * plan.pitch,
        shade,
      })),
    ),
  };
}

/** Skips names that would run into the next. */
function monthLabels(
  context: Context,
  heatmap: Heatmap,
  plan: HeatmapPlan,
  first: number,
  weeks: number,
  strip: Box,
): SceneNode[] {
  const { meter, sizes } = context;
  const style = { size: sizes.axis };
  const months = heatmap.months.filter(({ column }) => column >= first && column < first + weeks);
  return months.flatMap(({ column, label }, index) => {
    const x = (column - first) * plan.pitch;
    const next = months[index + 1];
    const end = next === undefined ? strip.width : (next.column - first) * plan.pitch - 4;
    const width = meter.width(label, style);
    if (x + width > end) return [];
    const box = { x: strip.x + x, y: strip.y, width, height: lineHeight(sizes.axis) };
    return [text(context, box, label, style, "muted")];
  });
}
