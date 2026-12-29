import type { Bars } from "./model";
import type { Block, Box, SceneNode } from "./nodes";
import { type Context, group, type Part, text } from "./parts";
import { lineHeight } from "./text";

/** Wider bars look like blocks. */
const MAX_BAR = 30;
const MIN_BAR = 3;
/** Shows that an empty day was counted. */
const EMPTY_HEIGHT = 2;
const LABEL_GAP = 10;

export function barsPart(context: Context, graph: Bars): Part {
  const axis = lineHeight(context.sizes.axis) + 5;
  return {
    height: context.sizes.chart + axis,
    grow: 3,
    draw(box) {
      const area = { ...box, height: box.height - axis };
      const labels = { ...box, y: box.y + box.height - axis + 5, height: axis - 5 };
      return group("graph", box, [
        ...drawBars(context, graph, area),
        ...axisLabels(context, graph, labels),
      ]);
    },
  };
}

/** Keeps the bars apart. */
export function barsMinWidth(graph: Bars): number {
  return graph.bars.length * (MIN_BAR + 1) - 1;
}

function gapFor(slot: number): number {
  if (slot < 6) return 1;
  return slot < 16 ? 3 : 5;
}

function drawBars(context: Context, { bars }: Bars, area: Box): Block[] {
  const gap = gapFor(area.width / bars.length);
  const slot = (area.width + gap) / bars.length;
  const width = Math.min(slot - gap, MAX_BAR);
  const busiest = Math.max(1, ...bars.map((bar) => bar.value));
  const radius = Math.min(context.radius.small, width / 2);
  return bars.map(({ value }, index) => {
    const height =
      value === 0 ? EMPTY_HEIGHT : Math.max(EMPTY_HEIGHT + 1, (value / busiest) * area.height);
    const x = area.x + index * slot + (slot - gap - width) / 2;
    return {
      type: "block",
      name: "bar",
      box: { x, y: area.y + area.height - height, width, height },
      fill: value === 0 ? { shade: 0 } : "accent",
      radius: [radius, radius],
    };
  });
}

/** As many labels as fit, evenly spaced, always with the last one. */
function axisLabels(context: Context, { bars }: Bars, line: Box): SceneNode[] {
  const { meter, sizes } = context;
  const style = { size: sizes.axis };
  const slot = line.width / bars.length;
  const boxes = bars.map(({ label }, index): Box => {
    const width = meter.width(label, style);
    // Centred, but not past the edge.
    const centred = line.x + (index + 0.5) * slot - width / 2;
    const x = Math.min(Math.max(centred, line.x), line.x + line.width - width);
    return { ...line, x, width };
  });
  const last = bars.length - 1;
  for (let step = 1; ; step += 1) {
    const shown = [...bars.keys()].filter((index) => (last - index) % step === 0);
    const fits = shown.every((index, place) => {
      const before = boxes[shown[place - 1] ?? -1];
      return before === undefined || before.x + before.width + LABEL_GAP <= (boxes[index]?.x ?? 0);
    });
    if (!fits) continue;
    return shown.map((index) =>
      text(context, boxes[index] ?? line, bars[index]?.label ?? "", style, "muted", "middle"),
    );
  }
}
