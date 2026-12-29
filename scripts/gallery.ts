// One page with every sample, layout, theme and period, for checking by eye.

import { mkdir, rm } from "node:fs/promises";
import { join, resolve } from "node:path";

import {
  type ConfigFile,
  FONTS,
  LAYOUTS,
  METRICS,
  MODES,
  PAGE_COLORS,
  PERIOD_LABELS,
  PERIODS,
  PRESETS,
  renderBoard,
  resolveConfig,
  THEME_COLORS,
  THEMES,
} from "@gh-stats-board/core";

import { createFixtures } from "./fixtures";

const OUTPUT = resolve(import.meta.dir, "../dist/gallery");

const samples = createFixtures();
const files: Promise<number>[] = [];

await rm(OUTPUT, { recursive: true, force: true });
await mkdir(OUTPUT, { recursive: true });

const sections = [
  section(
    "Presets",
    PRESETS.map((preset) => {
      const sample = preset === "minimal" ? "developer" : preset;
      return board(preset, sample, { preset });
    }),
  ),
  ...Object.keys(samples).map((sample) =>
    section(
      `Every layout and theme: ${sample}`,
      LAYOUTS.flatMap((layout) =>
        THEMES.map((name) =>
          board(`${layout}, ${THEME_COLORS[name].label}`, sample, { layout, theme: { name } }),
        ),
      ),
    ),
  ),
  section(
    "Every period",
    LAYOUTS.flatMap((layout) =>
      PERIODS.map((period) =>
        board(`${layout}, ${PERIOD_LABELS[period].toLowerCase()}`, "developer", {
          layout,
          contributions: { period },
        }),
      ),
    ),
  ),
  section("Frames, fonts, icons and corners", [
    ...THEMES.map((name) =>
      board(`frame, ${THEME_COLORS[name].label}`, "developer", { theme: { name, frame: true } }),
    ),
    ...FONTS.map((font) => board(`${font} font`, "developer", { theme: { font } })),
    ...([false, "sections", "metrics"] as const).map((icons) =>
      board(`icons: ${icons}`, "developer", { icons }),
    ),
    ...[0, 24].map((radius) => board(`radius ${radius}`, "developer", { theme: { radius } })),
    board("see-through frame", "developer", {
      theme: { frame: true, dark: { background: "#00000000" }, light: { background: "#ffffff00" } },
    }),
  ]),
  section("Hiding things", [
    board("only the graph", "developer", {
      contributions: { show: ["graph"] },
      metrics: false,
      languages: false,
    }),
    board("no graph", "developer", { contributions: { show: ["total", "longest_streak"] } }),
    board("no contributions, every metric", "developer", {
      contributions: false,
      metrics: [...METRICS],
    }),
    board("one metric", "developer", { metrics: ["stars"], languages: false }),
    board("languages without shares", "maintainer", {
      contributions: false,
      metrics: false,
      languages: { limit: 10, percentages: false },
    }),
  ]),
  section(
    "Narrow and wide",
    LAYOUTS.flatMap((layout) =>
      [320, 600, 1200].map((width) =>
        board(`${layout}, ${width} wide`, "developer", { layout, width }),
      ),
    ),
  ),
];

await Bun.write(
  join(OUTPUT, "index.html"),
  `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width">
<title>gh-stats-board gallery</title>
<style>
body { margin: 0; font: 14px system-ui, sans-serif; color: #1f2328; background: #f6f8fa; }
h1, h2 { margin: 0; padding: 24px 16px 8px; }
figure { margin: 0 0 16px; }
figcaption { padding: 8px 16px; font-weight: 600; }
.pair { display: flex; flex-wrap: wrap; }
.pair a { padding: 16px; }
img { display: block; max-width: 100%; }
</style>
</head>
<body>
<h1>gh-stats-board gallery</h1>
${sections.join("\n")}
</body>
</html>
`,
);
await Promise.all(files);
process.stdout.write(`${join(OUTPUT, "index.html")}\n`);

function section(title: string, boards: readonly string[]): string {
  return `<h2>${title}</h2>\n${boards.join("\n")}`;
}

/** Saves both files, and returns HTML that shows them. */
function board(title: string, sample: string, settings: Omit<ConfigFile, "version">): string {
  const stats = samples[sample];
  if (stats === undefined) throw new Error(`There's no sample called ${sample}`);
  const drawn = renderBoard(resolveConfig({ version: 1, ...settings }), stats);
  const name = `${String(files.length / 2 + 1).padStart(3, "0")}-${sample}`;
  const images = MODES.map((mode) => {
    const file = `${name}-${mode}.svg`;
    files.push(Bun.write(join(OUTPUT, file), drawn[mode]));
    const size = `${drawn.width}×${drawn.height}, ${(drawn[mode].length / 1024).toFixed(1)} KB`;
    return `<a href="${file}" title="${size}" style="background:${PAGE_COLORS[mode]}"><img src="${file}" alt="${mode} board" width="${drawn.width}" height="${drawn.height}" loading="lazy"></a>`;
  });
  return `<figure><figcaption>${title} (${sample})</figcaption><div class="pair">${images.join("")}</div></figure>`;
}
