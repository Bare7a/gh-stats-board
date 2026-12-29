import { resolve } from "node:path";

import {
  type Config,
  CONFIG_PATH,
  parseConfig,
  parseStats,
  presetConfig,
  type StatsFile,
} from "@gh-stats-board/core";

import { FileProblems, UsageError } from "./errors";
import { displayPath, readText } from "./files";
import type { Environment } from "./output";

/** Without a config in the usual place, it's the default preset. */
export async function loadConfig(
  { cwd, output }: Environment,
  path: string | undefined,
): Promise<Config> {
  const text = await readText(resolve(cwd, path ?? CONFIG_PATH));
  if (text !== undefined) return readConfig(displayPath(cwd, path ?? CONFIG_PATH), text);
  if (path !== undefined) throw new UsageError(`There's no config at ${path}.`);
  output.message(`There's no config at ${CONFIG_PATH}, so this uses the developer preset.`);
  return presetConfig("developer");
}

export function readConfig(file: string, text: string): Config {
  const result = parseConfig(text);
  if ("problems" in result) throw new FileProblems(file, result.problems);
  return result.config;
}

export async function loadStats({ cwd }: Environment, path: string): Promise<StatsFile> {
  const text = await readText(resolve(cwd, path));
  if (text === undefined) {
    throw new UsageError(
      `There's no stats file at ${path}. Make one with \`gh-stats-board fetch\`.`,
    );
  }
  const result = parseStats(text);
  if ("problems" in result) throw new FileProblems(displayPath(cwd, path), result.problems);
  return result.stats;
}
