import type { Config } from "../config/types";
import type { SectionName } from "../names";
import { LAYOUT_SPECS, type LayoutSpec } from "./layouts";
import type { BoardModel } from "./model";
import type { Box, Panel, Scene } from "./nodes";
import { createContext, sum } from "./parts";
import { createSections, describeBoard, type Section } from "./sections";

interface Placed {
  section: Section;
  width: number;
}

/** With the width its layout wants. */
interface Entry {
  section: Section;
  width: number | "rest";
}

/** One layout for both themes. The height follows from the content. */
export function layoutBoard(config: Config, model: BoardModel): Scene {
  const spec = LAYOUT_SPECS[config.layout];
  const { gap } = spec.sizes;
  const { frame } = config.theme;
  const padding = frame ? spec.sizes.padding : 0;
  const context = createContext(config, spec.sizes);
  const sections = createSections(config, model, context);
  const inner = config.width - padding * 2;

  const rows = arrangeRows(spec, config.order, sections).flatMap((row) => {
    const placed = shareWidth(row, inner, gap);
    if (row.length > 1 && fitTogether(placed)) return [placed];
    return row.map(({ section }) => [{ section, width: inner }]);
  });

  let y = padding;
  const children: Panel[] = [];
  for (const row of rows) {
    const height = heightOf(row);
    let x = padding;
    for (const { section, width } of row) {
      children.push(section.draw({ x, y, width, height }));
      x += width + gap;
    }
    y += height + gap;
  }

  const box: Box = { x: 0, y: 0, width: config.width, height: y - gap + padding };
  const board = { name: "board", box, children };
  return {
    board: frame
      ? { type: "panel", ...board, fill: "background", radius: context.radius.board }
      : { type: "group", ...board },
    fontFamily: context.meter.family,
    fontSize: context.sizes.label,
    title: `GitHub stats for ${model.login}`,
    description: describeBoard(model, config),
  };
}

/** In the config's order. Sections only share a row as neighbours. */
function arrangeRows(
  { beside }: LayoutSpec,
  order: readonly SectionName[],
  sections: Partial<Record<SectionName, Section>>,
): Entry[][] {
  const rows: Entry[][] = [];
  let canShare = false;
  for (const name of order) {
    const section = sections[name];
    if (section === undefined) continue;
    const width = beside[name];
    if (!canShare || width === undefined) rows.push([]);
    rows.at(-1)?.push({ section, width: width ?? "rest" });
    canShare = width !== undefined;
  }
  return rows;
}

/** The tallest section decides. */
function heightOf(row: readonly Placed[]): number {
  return Math.max(...row.map(({ section, width }) => section.measure(width)));
}

/** Nothing gets cut off, and no card is mostly empty. */
function fitTogether(row: readonly Placed[]): boolean {
  if (row.some(({ section, width }) => width < section.minWidth)) return false;
  const height = heightOf(row);
  return row.every(({ section, width }) => section.emptySpace(width, height) <= height / 2);
}

/** A fixed section gets its width or what it needs, the other one the rest. */
function shareWidth(row: readonly Entry[], inner: number, gap: number): Placed[] {
  const fixed = row.map(({ section, width }) =>
    width === "rest" ? 0 : Math.max(width, section.minWidth),
  );
  const rest = inner - sum(fixed) - gap * (row.length - 1);
  return row.map(({ section }, index) => ({ section, width: fixed[index] || rest }));
}
