// Writes the samples, the config reference and the docs' pictures. A test checks them.

import { join, resolve } from "node:path";

import {
  type ConfigFile,
  MODES,
  PRESETS,
  renderBoard,
  resolveConfig,
  THEMES,
} from "@gh-stats-board/core";

import { configReference } from "./config-reference";
import { createFixtures, formatFixture } from "./fixtures";

export const ROOT = resolve(import.meta.dir, "..");

/** By path from the repo root. */
export function generateFiles(): Map<string, string> {
  const samples = createFixtures();
  const files = new Map<string, string>();
  for (const [name, stats] of Object.entries(samples)) {
    files.set(`fixtures/${name}.json`, formatFixture(stats));
  }
  files.set("docs/config.md", configReference());

  const draw = (name: string, sample: string, settings: Omit<ConfigFile, "version">) => {
    const stats = samples[sample];
    if (stats === undefined) throw new Error(`There's no sample called ${sample}`);
    const board = renderBoard(resolveConfig({ version: 1, ...settings }), stats);
    for (const mode of MODES) files.set(`docs/images/${name}-${mode}.svg`, board[mode]);
  };
  for (const preset of PRESETS) {
    draw(`preset-${preset}`, preset === "minimal" ? "developer" : preset, { preset });
  }
  for (const name of THEMES) {
    // The presets' pictures show the github theme.
    if (name !== "github") draw(`theme-${name}`, "developer", { theme: { name } });
  }
  return files;
}

if (import.meta.main) {
  let changed = 0;
  for (const [path, content] of generateFiles()) {
    const file = Bun.file(join(ROOT, path));
    if ((await file.exists()) && (await file.text()) === content) continue;
    await Bun.write(file, content);
    process.stdout.write(`${path}\n`);
    changed += 1;
  }
  process.stdout.write(
    changed === 0
      ? "Everything is up to date\n"
      : `Wrote ${changed} ${changed === 1 ? "file" : "files"}\n`,
  );
}
