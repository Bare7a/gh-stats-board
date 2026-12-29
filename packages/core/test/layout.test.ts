import { describe, expect, setDefaultTimeout, test } from "bun:test";

import {
  type Config,
  type ConfigFile,
  CONTRIBUTION_ITEMS,
  CONTRIBUTION_LABELS,
  type ContributionItem,
  LAYOUTS,
  METRICS,
  type Period,
  PERIODS,
  presetConfig,
  PRESETS,
  type SectionName,
  SECTIONS,
  type StatsFile,
} from "@gh-stats-board/core";
import {
  type Box,
  buildScene,
  LAYOUT_SPECS,
  type Panel,
  type Scene,
  type SceneNode,
  TextMeter,
} from "@gh-stats-board/core/scene";

import { arrangements, config, fixture, FIXTURE_NAMES, subsets } from "./helpers";

// Checks boxes instead of pictures, so thousands of boards take seconds.
setDefaultTimeout(30_000);

const EPSILON = 0.01;

/** Every order of the sections. */
const ORDERS = arrangements(SECTIONS).filter((order) => order.length === SECTIONS.length);
/** Every order of what contributions can show. */
const SHOWS = arrangements(CONTRIBUTION_ITEMS).filter((show) => show.length > 0);

const right = (box: Box) => box.x + box.width;
const bottom = (box: Box) => box.y + box.height;

function isInside(inner: Box, outer: Box): boolean {
  return (
    inner.x >= outer.x - EPSILON &&
    inner.y >= outer.y - EPSILON &&
    right(inner) <= right(outer) + EPSILON &&
    bottom(inner) <= bottom(outer) + EPSILON
  );
}

function overlaps(a: Box, b: Box): boolean {
  return (
    a.x < right(b) - EPSILON &&
    b.x < right(a) - EPSILON &&
    a.y < bottom(b) - EPSILON &&
    b.y < bottom(a) - EPSILON
  );
}

/** Everything wrong with a board, in words. */
function flaws(settings: Config, scene: Scene): string[] {
  const { sizes } = LAYOUT_SPECS[settings.layout];
  const { frame } = settings.theme;
  const padding = frame ? sizes.padding : 0;
  const { board } = scene;
  const found: string[] = [];
  const say = (what: string, box: Box) => {
    const at = [box.x, box.y, box.width, box.height].map((value) => Math.round(value * 10) / 10);
    found.push(`${what} at ${at.join(" ")}`);
  };

  if (board.box.width !== settings.width)
    say("The board isn't as wide as the config says", board.box);
  if (!Number.isInteger(board.box.height)) say("The height isn't a whole number", board.box);
  if ((board.type === "panel") !== frame) say(`The frame isn't ${frame}`, board.box);
  checkNode(board, new TextMeter(settings.theme.font), say);

  // Rows go from edge to edge, with the same gap everywhere.
  const rows = Map.groupBy(board.children as Panel[], (section) => section.box.y);
  let y = padding;
  for (const row of rows.values()) {
    let x = padding;
    for (const { name, box } of row) {
      if (Math.abs(box.y - y) > EPSILON) say(`${name} leaves a gap above it`, box);
      if (Math.abs(box.x - x) > EPSILON) say(`${name} leaves a gap beside it`, box);
      if (box.height !== row[0]?.box.height)
        say(`${name} is as tall as nothing else in its row`, box);
      x += box.width + sizes.gap;
    }
    if (Math.abs(x - sizes.gap - (settings.width - padding)) > EPSILON) {
      say("A row doesn't reach the right edge", row[0]?.box ?? board.box);
    }
    for (const section of row) {
      const used = contentHeight(section, sizes.partGap) + sizes.sectionPadding * 2;
      if (used < section.box.height / 2) say(`${section.name} is mostly empty`, section.box);
    }
    // At least the tallest has no height to spare.
    if (!row.some((section) => isFilled(section, sizes.sectionPadding, sizes.partGap))) {
      say("A row is taller than it needs to be", row[0]?.box ?? board.box);
    }
    y += (row[0]?.box.height ?? 0) + sizes.gap;
  }
  if (Math.abs(y - sizes.gap + padding - board.box.height) > EPSILON) {
    say("The board is taller than its rows", board.box);
  }
  return found;
}

function checkNode(
  node: SceneNode,
  meter: TextMeter,
  say: (what: string, box: Box) => void,
  parent = "",
): void {
  if (node.box.width <= 0 || node.box.height <= 0) say(`A ${node.type} has no size`, node.box);
  if (node.type === "text") {
    const { text, size, bold, spacing, suffix } = node;
    let width = meter.width(text, { size, bold, spacing });
    if (suffix !== undefined) {
      width += meter.width(" ", { size, bold }) + meter.width(suffix.text, { size: suffix.size });
    }
    if (width > node.box.width + 0.02) say(`"${text}" is wider than its place`, node.box);
    if (text === "") say("A text is empty", node.box);
    // Only language names may be cut off.
    if (text.endsWith("…") && parent !== "language") say(`"${text}" is cut off`, node.box);
  }
  if (node.type === "cells") {
    const boxes = node.cells.map(({ x, y }) => ({ x, y, width: node.size, height: node.size }));
    if (!boxes.every((box) => isInside(box, node.box)))
      say("A square is out of its graph", node.box);
    if (!Number.isInteger(node.box.x) || !Number.isInteger(node.box.y))
      say("The squares don't start on a whole pixel", node.box);
    const places = new Set(boxes.map(({ x, y }) => `${x} ${y}`));
    if (places.size !== boxes.length) say("Two squares are in the same place", node.box);
  }
  if (!("children" in node)) return;
  for (const [index, child] of node.children.entries()) {
    if (!isInside(child.box, node.box))
      say(`A ${nameOf(child)} sticks out of ${node.name}`, child.box);
    for (const other of node.children.slice(index + 1)) {
      if (overlaps(child.box, other.box)) {
        say(`A ${nameOf(child)} and a ${nameOf(other)} overlap in ${node.name}`, child.box);
      }
    }
    checkNode(child, meter, say, node.name);
  }
}

function nameOf(node: SceneNode): string {
  return "name" in node ? node.name : node.type;
}

/** Without any space left around the parts. */
function contentHeight({ children }: Panel, gap: number): number {
  return children.reduce((sum, { box }) => sum + box.height, gap * (children.length - 1));
}

/** Whether the parts take up all the height. */
function isFilled(section: Panel, padding: number, gap: number): boolean {
  let y = section.box.y + padding;
  for (const part of section.children) {
    // Heights are rounded up to whole pixels.
    if (Math.abs(part.box.y - y) > 1) return false;
    y = bottom(part.box) + gap;
  }
  return Math.abs(y - gap - (bottom(section.box) - padding)) <= 1;
}

const developer = fixture("developer");
let checked = 0;

function expectSound(file: Partial<ConfigFile>, stats: StatsFile = developer): Scene {
  const settings = config(file);
  const scene = buildScene(settings, stats);
  checked += 1;
  const found = flaws(settings, scene);
  if (found.length > 0) {
    throw new Error(
      `${JSON.stringify(file)} for ${stats.user.login}:\n${found.slice(0, 8).join("\n")}`,
    );
  }
  return scene;
}

/** Each one below or right of the one before. */
function expectOrder(scene: Scene, show: readonly ContributionItem[], what: string): void {
  const places = new Map<string, Box>();
  const visit = (node: SceneNode) => {
    if (node.type === "group" && node.name === "graph") places.set("graph", node.box);
    if (node.type === "text" && !places.has(node.text)) places.set(node.text, node.box);
    if ("children" in node) node.children.forEach(visit);
  };
  const section = (scene.board.children as Panel[]).find(({ name }) => name === "contributions");
  if (section !== undefined) visit(section);
  const boxes = show.map((item) => places.get(item === "graph" ? item : CONTRIBUTION_LABELS[item]));
  for (const [index, box] of boxes.entries()) {
    if (box === undefined) throw new Error(`${what}: ${show[index]} is missing`);
    const before = boxes[index - 1];
    const follows =
      before === undefined || box.y >= bottom(before) - EPSILON || box.x >= right(before) - EPSILON;
    if (!follows) throw new Error(`${what}: ${show[index]} doesn't come after ${show[index - 1]}`);
  }
}

describe("every board is sound", () => {
  const metricCounts = Array.from({ length: METRICS.length + 1 }, (_, count) => count);

  test.each([...LAYOUTS])("%s with every period, section and number of metrics", (layout) => {
    for (const width of [320, 500, 575, 846, 1200]) {
      for (const count of metricCounts) {
        const metrics = count === 0 ? (false as const) : METRICS.slice(0, count);
        for (const languages of [false, { limit: 5 }] as const) {
          for (const period of PERIODS) {
            expectSound({ layout, width, metrics, languages, contributions: { period } });
          }
          if (metrics === false && languages === false) continue;
          expectSound({ layout, width, metrics, languages, contributions: false });
        }
      }
    }
  });

  test.each([...LAYOUTS])("%s with everything a contributions section can show", (layout) => {
    for (const show of SHOWS) {
      for (const period of PERIODS) {
        for (const width of [320, 560, 846, 1200]) {
          for (const metrics of [false, METRICS.slice(0, 3), [...METRICS]] as const) {
            const contributions = { period, show };
            const scene = expectSound({
              layout,
              width,
              metrics: metrics && [...metrics],
              contributions,
            });
            expectOrder(scene, show, JSON.stringify({ layout, width, contributions }));
          }
        }
      }
    }
  });

  test("with the sections in any order", () => {
    for (const order of ORDERS) {
      for (const layout of LAYOUTS) {
        for (const period of PERIODS) {
          for (const width of [320, 500, 700, 846, 1200]) {
            for (const font of ["system", "mono"] as const) {
              const metrics = [...METRICS];
              expectSound({
                order,
                layout,
                width,
                metrics,
                theme: { font },
                contributions: { period },
              });
            }
          }
        }
      }
    }
  });

  test("at every width", () => {
    for (const layout of LAYOUTS) {
      for (const period of ["6m", "12m"] as const) {
        for (let width = 320; width <= 1200; width += 7) {
          for (const frame of [true, false]) {
            expectSound({ layout, width, contributions: { period }, theme: { frame } });
          }
        }
      }
    }
  });

  test("at the widths where sections go from beside each other to below each other", () => {
    const stats = [developer, fixture("new-account")];
    for (const show of subsets(CONTRIBUTION_ITEMS)) {
      if (show.length === 0) continue;
      for (const period of PERIODS) {
        for (let width = 320; width <= 760; width += 8) {
          for (const account of stats) {
            expectSound({ width, contributions: { period, show } }, account);
          }
        }
      }
    }
  });

  test("with every font, icon setting and radius, with and without a frame", () => {
    for (const layout of LAYOUTS) {
      for (const width of [320, 500, 846]) {
        for (const font of ["system", "mono"] as const) {
          for (const icons of [true, false, "sections", "metrics"] as const) {
            for (const radius of [0, 1, 12, 24]) {
              for (const frame of [true, false]) {
                const theme = { font, radius, frame };
                expectSound({ layout, width, icons, theme, metrics: [...METRICS] });
              }
            }
          }
        }
      }
    }
  });

  test("for every sample, with every number of languages", () => {
    for (const name of FIXTURE_NAMES) {
      const stats = fixture(name);
      for (const layout of LAYOUTS) {
        for (const period of PERIODS) {
          for (const width of [320, 500, 846]) {
            for (const limit of [1, 2, 5, 10]) {
              for (const percentages of [true, false]) {
                expectSound(
                  { layout, width, contributions: { period }, languages: { limit, percentages } },
                  stats,
                );
              }
            }
          }
        }
      }
    }
  });

  test("on every day of the week", () => {
    for (let drop = 0; drop < 7; drop += 1) {
      const stats = fixture("developer");
      stats.history?.days.splice(stats.history.days.length - drop);
      stats.today = stats.history?.days.at(-1)?.date ?? stats.today;
      for (const layout of LAYOUTS) {
        for (const period of PERIODS) expectSound({ layout, contributions: { period } }, stats);
      }
    }
  });

  test("for accounts of every age", () => {
    for (let months = 0; months <= 37; months += 1) {
      const stats = fixture("developer");
      const month = 2026 * 12 + 11 - months;
      const year = Math.floor(month / 12);
      stats.user.createdAt = `${year}-${String((month % 12) + 1).padStart(2, "0")}-15T00:00:00Z`;
      if (stats.history !== undefined) {
        stats.history.days = stats.history.days.filter((day) => day.date >= `${year}-01-01`);
        stats.history.years = stats.history.years.filter((entry) => entry.year >= year);
      }
      for (const width of [320, 846]) {
        expectSound({ width, contributions: { period: "all" } }, stats);
      }
    }
  });

  test("for stats that nobody has, but a file could", () => {
    const ancient = fixture("developer");
    ancient.user.createdAt = "2026-01-15T00:00:00Z";
    const scattered = fixture("developer");
    scattered.repositories = Array.from({ length: 200 }, (_, index) => ({
      name: `repo-${index}`,
      stars: 0,
      languages: [{ name: `L${index}`, color: null, bytes: 100 }],
    }));
    for (const layout of LAYOUTS) {
      for (const width of [320, 846]) {
        for (const limit of [1, 10]) {
          const file = { layout, width, languages: { limit }, contributions: { period: "all" } };
          expectSound(file as Partial<ConfigFile>, ancient);
          expectSound(file as Partial<ConfigFile>, scattered);
        }
      }
    }
  });

  test("for every preset", () => {
    for (const preset of PRESETS) {
      for (const name of FIXTURE_NAMES) {
        const settings = presetConfig(preset);
        expect(flaws(settings, buildScene(settings, fixture(name)))).toEqual([]);
        checked += 1;
      }
    }
  });

  test("that's well over a thousand boards", () => {
    expect(checked).toBeGreaterThan(1000);
  });
});

describe("language names", () => {
  /** Every group with this name, in the order it's drawn. */
  const find = (node: SceneNode, name: string): SceneNode[] => [
    ...("name" in node && node.name === name ? [node] : []),
    ...("children" in node ? node.children.flatMap((child) => find(child, name)) : []),
  ];
  const drawn = (file: Partial<ConfigFile>, stats: StatsFile = developer) => {
    const { board } = buildScene(
      config({ contributions: false, metrics: ["stars"], ...file }),
      stats,
    );
    const cells = find(board, "language").map((node) => {
      const [label] = "children" in node ? node.children.filter(({ type }) => type === "text") : [];
      return { box: node.box, text: label?.type === "text" ? label.text : "" };
    });
    const rows = [...Map.groupBy(cells, ({ box }) => box.y).values()];
    return { height: board.box.height, bar: find(board, "language-bar")[0]?.box as Box, rows };
  };
  /** One repo with these languages, by their shares. */
  const written = (languages: Record<string, number>): StatsFile => ({
    ...developer,
    repositories: [
      {
        name: "all-of-it",
        stars: 1,
        languages: Object.entries(languages).map(([name, bytes]) => ({ name, bytes, color: null })),
      },
    ],
  });

  test("share a row from edge to edge, in the order of the bar", () => {
    for (const limit of [1, 2, 3, 4, 5]) {
      const { rows, bar } = drawn({ languages: { limit } });
      expect(rows).toHaveLength(1);
      const row = rows[0] ?? [];
      const order = ["TypeScript", "Rust", "Go", "CSS", "Shell"].slice(0, limit);
      expect(row.map(({ text }) => text)).toEqual([...order, "Other"]);
      expect(row[0]?.box.x).toBeCloseTo(bar.x);
      expect(right(row.at(-1)?.box as Box)).toBeCloseTo(right(bar));
      const gaps = row.slice(1).map(({ box }, index) => box.x - right(row[index]?.box as Box));
      for (const gap of gaps) expect(gap).toBeCloseTo(gaps[0] as number);
      expect(gaps[0]).toBeGreaterThanOrEqual(18);
    }
  });

  test("get more rows before any of them is cut off", () => {
    let wrapped = 0;
    for (const name of ["developer", "contributor", "maintainer", "long-names"] as const) {
      for (const layout of LAYOUTS) {
        for (let width = 320; width <= 1200; width += 40) {
          const { rows } = drawn({ layout, width }, fixture(name));
          if (rows.length > 1) wrapped += 1;
          else for (const { text } of rows[0] ?? []) expect(text).not.toEndWith("…");
        }
      }
    }
    expect(wrapped).toBeGreaterThan(50);
    // Alone, there's no other row to go to.
    const [row] = drawn({ width: 320 }, written({ ["Long".repeat(30)]: 1 })).rows;
    expect(row?.map(({ text }) => text)).toEqual([expect.stringMatching(/^Long.*…$/)]);
  });

  test("don't change the height of a board when only their shares change", () => {
    const names = ["TypeScript", "JavaScript", "PowerShell", "Python", "Dockerfile", "Makefile"];
    const stats = [
      [95, 1, 1, 1, 1, 1],
      [20, 18, 17, 16, 15, 14],
      [50, 25, 9.96, 9.94, 3, 2.1],
      [1e6, 1, 1, 1, 1, 1],
    ].map((shares) =>
      written(Object.fromEntries(names.map((name, index) => [name, (shares[index] ?? 0) * 1000]))),
    );
    for (const layout of LAYOUTS) {
      for (let width = 320; width <= 1200; width += 10) {
        // All by name, because "Other" isn't there at 0.0%.
        const file = { layout, width, languages: { limit: 10 } };
        const heights = stats.map((one) => drawn(file, one).height);
        expect(new Set(heights).size).toBe(1);
      }
    }
  });
});

describe("the layout steps", () => {
  const sectionsOf = (file: Partial<ConfigFile>) =>
    (buildScene(config(file), developer).board.children as Panel[]).map(({ name, box }) => ({
      name,
      x: Math.round(box.x),
      width: Math.round(box.width),
    }));

  test("default puts metrics beside contributions, at 213 pixels", () => {
    expect(sectionsOf({})).toEqual([
      { name: "contributions", x: 0, width: 617 },
      { name: "metrics", x: 633, width: 213 },
      { name: "languages", x: 0, width: 846 },
    ]);
  });

  test("a frame goes around the sections, which move in to make room", () => {
    expect(sectionsOf({ theme: { frame: true } })).toEqual([
      { name: "contributions", x: 24, width: 569 },
      { name: "metrics", x: 609, width: 213 },
      { name: "languages", x: 24, width: 798 },
    ]);
  });

  test("a year's squares sit on whole pixels, so they look sharp", () => {
    const sizes = (node: SceneNode): number[] =>
      node.type === "cells" ? [node.size] : "children" in node ? node.children.flatMap(sizes) : [];
    const files = [
      ...PRESETS.map((preset) => ({ preset })),
      ...LAYOUTS.map((layout) => ({ layout })),
    ];
    for (let drop = 0; drop < 7; drop += 1) {
      const stats = fixture("developer");
      stats.history?.days.splice(stats.history.days.length - drop);
      stats.today = stats.history?.days.at(-1)?.date ?? stats.today;
      for (const file of files) {
        const [size = 0] = sizes(buildScene(config(file), stats).board);
        expect({ ...file, size }).toEqual({ ...file, size: Math.round(size) });
      }
    }
  });

  test("the metrics column only gets wider when its numbers need it", () => {
    const [contributions, metrics] = sectionsOf({
      metrics: ["contributions", "longest_streak"],
      theme: { font: "mono" },
    });
    expect(metrics?.width).toBeGreaterThan(213);
    expect(contributions?.width).toBe(846 - 16 - (metrics?.width ?? 0));
    expect(metrics?.x).toBe(846 - (metrics?.width ?? 0));
    // Without that room, they go below each other.
    const narrow = sectionsOf({
      width: 732,
      metrics: ["contributions", "longest_streak"],
      theme: { font: "mono" },
    });
    expect(narrow.map(({ width }) => width)).toEqual([732, 732, 732]);
  });

  test("a graph that would leave its card mostly empty gets a row of its own", () => {
    const rows = (metrics: number, show: ContributionItem[], period: Period = "12m") =>
      new Set(
        (
          buildScene(
            config({
              metrics: METRICS.slice(0, metrics),
              contributions: { period, show },
              languages: false,
            }),
            developer,
          ).board.children as Panel[]
        ).map(({ box }) => box.y),
      ).size;
    // With ten metrics, the card is still more than half full.
    expect(rows(8, ["graph"])).toBe(1);
    expect(rows(10, ["graph"])).toBe(1);
    expect(rows(11, ["graph"])).toBe(2);
    expect(rows(13, ["graph"])).toBe(2);
    // Half a year has larger squares.
    expect(rows(13, ["graph"], "6m")).toBe(1);
    // Numbers and bars can fill it, a single number can't.
    expect(rows(13, ["graph", "total"])).toBe(1);
    expect(rows(13, ["total", "current_streak", "longest_streak"])).toBe(1);
    expect(rows(8, ["total"])).toBe(1);
    expect(rows(13, ["total"])).toBe(2);
    expect(rows(13, ["graph"], "30d")).toBe(1);
    expect(rows(13, ["graph"], "all")).toBe(1);
  });

  test("next to a long list, numbers go into more rows before their boxes get tall", () => {
    /** Of the contributions section. */
    const boxesOf = (file: Partial<ConfigFile>): Box[] => {
      const found: Box[] = [];
      const visit = (node: SceneNode) => {
        if (node.type === "panel" && node.name === "tile") found.push(node.box);
        else if ("children" in node) node.children.forEach(visit);
      };
      const sections = buildScene(config({ languages: false, ...file }), developer).board.children;
      visit((sections as Panel[]).find(({ name }) => name === "contributions") as Panel);
      return found;
    };
    let checked = 0;
    for (const font of ["system", "mono"] as const) {
      // Nothing next to it that stretches it.
      const plain: Partial<ConfigFile> = { metrics: false, contributions: { show: ["total"] } };
      const usual = boxesOf({ ...plain, theme: { font } })[0]?.height ?? 0;
      for (const show of SHOWS.filter((items) => items.length > 1 && items.includes("graph"))) {
        for (const period of PERIODS) {
          for (let count = 1; count <= METRICS.length; count += 1) {
            const file = { theme: { font }, contributions: { period, show } };
            for (const box of boxesOf({ ...file, metrics: METRICS.slice(0, count) })) {
              checked += 1;
              if (box.height > usual * 1.5 + EPSILON) {
                throw new Error(`${JSON.stringify(file)}, ${count} metrics: ${box.height}px tall`);
              }
            }
          }
        }
      }
    }
    expect(checked).toBeGreaterThan(5000);
    const rows = (count: number) =>
      new Set(boxesOf({ metrics: METRICS.slice(0, count) }).map(({ y }) => y)).size;
    expect([8, 11, 12, 13].map(rows)).toEqual([1, 1, 2, 2]);
  });

  test("numbers go above, below or beside the graph, as they're listed", () => {
    /** Top to bottom, and left to right in a row. */
    const partsOf = (show: ContributionItem[], period: Period, width = 846): string => {
      const file = { width, metrics: false, languages: false, contributions: { period, show } };
      const scene = buildScene(config(file as Partial<ConfigFile>), developer);
      const [section] = scene.board.children as Panel[];
      const parts = (section?.children ?? []).slice(1);
      const inside = (node: SceneNode) =>
        node.type === "group" && node.name === "graph-and-stats"
          ? node.children
              .filter((child) => child.type === "group")
              .toSorted((a, b) => a.box.x - b.box.x)
              .map(nameOf)
              .join(" | ")
          : nameOf(node);
      return parts.map(inside).join(" / ");
    };
    expect(partsOf(["graph", "total"], "12m")).toBe("graph / tiles");
    expect(partsOf(["total", "graph"], "12m")).toBe("tiles / graph");
    expect(partsOf(["total", "graph", "longest_streak"], "12m")).toBe("tiles / graph / tiles");
    expect(partsOf(["total", "graph", "longest_streak"], "all")).toBe("tiles / graph / tiles");
    // Room beside it, but only for numbers on one side.
    expect(partsOf(["graph", "total"], "6m")).toBe("graph | rows");
    expect(partsOf(["total", "graph"], "6m")).toBe("rows | graph");
    expect(partsOf(["total", "graph", "longest_streak"], "6m")).toBe("tiles / graph / tiles");
  });

  test("sections come in the config's order", () => {
    /** The names in each row. */
    const rows = (file: Partial<ConfigFile>) => {
      const sections = buildScene(config(file), developer).board.children as Panel[];
      const byRow = Map.groupBy(sections, ({ box }) => box.y);
      return [...byRow.values()].map((row) => row.map(({ name }) => name).join(" | "));
    };
    for (const order of ORDERS) {
      expect(rows({ order, layout: "detailed" })).toEqual(order);
      expect(rows({ order, layout: "compact" })).toEqual(order);
    }
    // They share a row, whichever comes first.
    expect(rows({ order: ["metrics"] })).toEqual(["metrics | contributions", "languages"]);
    expect(rows({ order: ["languages"] })).toEqual(["languages", "contributions | metrics"]);
    // With languages in between, the order wins.
    const apart: SectionName[] = ["contributions", "languages", "metrics"];
    expect(rows({ order: apart })).toEqual(apart);
    expect(rows({ order: apart, languages: false })).toEqual(["contributions | metrics"]);
    expect(sectionsOf({ order: ["metrics"] }).slice(0, 2)).toEqual([
      { name: "metrics", x: 0, width: 213 },
      { name: "contributions", x: 229, width: 617 },
    ]);
  });

  test("a section alone in its row takes the full width", () => {
    expect(sectionsOf({ contributions: false })).toEqual([
      { name: "metrics", x: 0, width: 846 },
      { name: "languages", x: 0, width: 846 },
    ]);
    expect(sectionsOf({ metrics: false, languages: false })).toEqual([
      { name: "contributions", x: 0, width: 846 },
    ]);
  });

  test("a row that would get too narrow is stacked", () => {
    expect(sectionsOf({ width: 600 }).map(({ width }) => width)).toEqual([600, 600, 600]);
  });

  test("numbers beside a graph fill the room they get", () => {
    /** The numbers right of a heatmap. */
    const beside = (file: Partial<ConfigFile>) => {
      const found: { kind: string; box: Box }[] = [];
      const visit = (node: SceneNode) => {
        if (!("children" in node)) return;
        const numbers = node.name === "graph-and-stats" ? node.children.at(-1) : undefined;
        if (numbers !== undefined) found.push({ kind: nameOf(numbers), box: numbers.box });
        node.children.forEach(visit);
      };
      visit(buildScene(config(file), developer).board);
      return found[0];
    };
    const weeks = { contributions: { period: "6m" as const } };
    // Next to metrics, only a number below its label fits.
    expect(beside({ ...weeks, width: 798 })?.kind).toBe("stats");
    // With more room, lines go from edge to edge.
    expect(beside({ ...weeks, metrics: false })).toMatchObject({ kind: "rows" });
    expect(beside({ ...weeks, layout: "detailed" })).toMatchObject({ kind: "rows" });
    expect(beside({ layout: "compact", width: 1200 })).toMatchObject({ kind: "rows" });
    const { box } = beside({ ...weeks, metrics: false }) ?? { box: { x: 0, width: 0 } };
    expect(box.x + box.width).toBe(846 - 18);
  });

  test("detailed and compact give every section its own row", () => {
    for (const layout of ["detailed", "compact"] as const) {
      const { width } = config({ layout });
      expect(sectionsOf({ layout })).toEqual(SECTIONS.map((name) => ({ name, x: 0, width })));
    }
  });

  test("a small graph goes above a long list instead of leaving half of its card empty", () => {
    const rows = (show: ContributionItem[], metrics: number) => {
      const file = { contributions: { period: "6m", show }, metrics: METRICS.slice(0, metrics) };
      const { children } = buildScene(config(file as Partial<ConfigFile>), developer).board;
      return new Set(children.map(({ box }) => box.y)).size;
    };
    for (const show of [
      ["graph", "total"],
      ["current_streak", "graph"],
    ] as const) {
      expect(rows([...show], 8)).toBe(2);
      expect(rows([...show], 13)).toBe(3);
    }
  });

  test("hiding something makes the board shorter, never taller", () => {
    for (const layout of LAYOUTS) {
      const full = buildScene(config({ layout }), developer).board.box.height;
      for (const file of [
        { languages: false },
        // Without them beside it, the graph grows into their room.
        ...(layout === "default" ? [] : [{ metrics: false }]),
        { contributions: false },
        { contributions: { show: ["graph"] } },
        { metrics: ["stars"] },
      ] as const) {
        const less = buildScene(config({ layout, ...(file as Partial<ConfigFile>) }), developer);
        expect(less.board.box.height).toBeLessThanOrEqual(full);
      }
      const without = buildScene(config({ layout, languages: false }), developer).board.box.height;
      expect(without).toBeLessThan(full);
    }
  });

  test("tiles fill every row", () => {
    const tiles = (count: number, width: number) => {
      const scene = buildScene(
        config({ width, metrics: METRICS.slice(0, count), contributions: false, languages: false }),
        developer,
      );
      const boxes: Box[] = [];
      const collect = (node: SceneNode) => {
        if (node.type === "panel" && node.name === "tile") boxes.push(node.box);
        else if ("children" in node) node.children.forEach(collect);
      };
      collect(scene.board);
      return [...Map.groupBy(boxes, (box) => box.y).values()].map((row) => {
        const last = row.at(-1);
        expect(last && right(last)).toBeCloseTo(width - 18, 5);
        return row.length;
      });
    };
    expect(tiles(8, 846)).toEqual([4, 4]);
    expect(tiles(7, 846)).toEqual([4, 3]);
    expect(tiles(5, 846)).toEqual([5]);
    expect(tiles(10, 600)).toEqual([3, 3, 2, 2]);
  });

  test("labels are never cut off, only names from GitHub are", () => {
    const cut: string[] = [];
    const collect = (node: SceneNode) => {
      if (node.type === "text" && node.text.endsWith("…")) cut.push(node.text);
      if ("children" in node) node.children.forEach(collect);
    };
    for (const layout of LAYOUTS) {
      for (const width of [320, 500, 846]) {
        for (const font of ["system", "mono"] as const) {
          for (const period of PERIODS) {
            const settings = { layout, width, theme: { font }, metrics: [...METRICS] };
            for (const name of [
              "developer",
              "maintainer",
              "contributor",
              "large-numbers",
            ] as const) {
              collect(
                buildScene(config({ ...settings, contributions: { period } }), fixture(name)).board,
              );
            }
          }
        }
      }
    }
    expect(cut).toEqual([]);
    collect(buildScene(config(), fixture("long-names")).board);
    expect(cut).not.toBeEmpty();
  });
});
