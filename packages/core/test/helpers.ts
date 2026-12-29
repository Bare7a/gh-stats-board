import {
  type Config,
  type ConfigFile,
  parseConfig,
  parseStats,
  type Problem,
  resolveConfig,
  type StatsFile,
} from "@gh-stats-board/core";

const FIXTURES = `${import.meta.dir}/../../../fixtures`;

export const FIXTURE_NAMES = [
  "developer",
  "maintainer",
  "contributor",
  "new-account",
  "long-names",
  "large-numbers",
] as const;
export type FixtureName = (typeof FIXTURE_NAMES)[number];

const loaded = new Map<FixtureName, string>();
for (const name of FIXTURE_NAMES) {
  loaded.set(name, await Bun.file(`${FIXTURES}/${name}.json`).text());
}

/** A copy that a test can change. */
export function fixture(name: FixtureName): StatsFile {
  const result = parseStats(loaded.get(name) ?? "");
  if ("problems" in result) throw new Error(`${name}: ${JSON.stringify(result.problems)}`);
  return result.stats;
}

export function config(file: Partial<ConfigFile> = {}): Config {
  return resolveConfig({ version: 1, ...file });
}

export function parsed(yaml: string): Config {
  const result = parseConfig(yaml);
  if ("problems" in result)
    throw new Error(result.problems.map(({ message }) => message).join("\n"));
  return result.config;
}

export function problems(yaml: string): Problem[] {
  const result = parseConfig(yaml);
  return "problems" in result ? result.problems : [];
}

/** Every ordered selection, from none to all. */
export function arrangements<T>(items: readonly T[]): T[][] {
  const starting = items.flatMap((first) =>
    arrangements(items.filter((item) => item !== first)).map((rest) => [first, ...rest]),
  );
  return [[], ...starting];
}

/** Every combination, from none to all. */
export function subsets<T>(items: readonly T[]): T[][] {
  return items.reduce<T[][]>((sets, item) => [...sets, ...sets.map((set) => [...set, item])], [[]]);
}

/** The same "random" numbers on every run. */
export function createRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (Math.imul(state, 1_103_515_245) + 12_345) & 0x7fffffff;
    return state / 0x80000000;
  };
}
