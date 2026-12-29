import { type LayoutName, type PresetName, type SectionName, SECTIONS } from "../names";
import type { Config, ConfigFile, ContributionsConfig, LanguagesConfig } from "./types";

type PresetConfig = Pick<Config, "layout" | "contributions" | "metrics" | "languages" | "icons">;

// Part of the contract: a change needs a major version.

/** Also for a section the preset hides and the file turns on. */
const CONTRIBUTIONS: ContributionsConfig = {
  period: "12m",
  show: ["graph", "total", "current_streak", "longest_streak"],
};
const LANGUAGES: LanguagesConfig = { limit: 5, percentages: true, exclude: [] };

export const PRESET_CONFIGS: Readonly<Record<PresetName, PresetConfig>> = {
  developer: {
    layout: "default",
    contributions: CONTRIBUTIONS,
    metrics: [
      "stars",
      "commits",
      "pull_requests",
      "merged_pull_requests",
      "issues",
      "repositories",
      "followers",
      "account_age",
    ],
    languages: LANGUAGES,
    icons: true,
  },
  maintainer: {
    layout: "detailed",
    contributions: CONTRIBUTIONS,
    metrics: ["stars", "followers", "repositories", "merged_pull_requests", "reviews", "issues"],
    languages: { ...LANGUAGES, limit: 8 },
    icons: true,
  },
  contributor: {
    layout: "default",
    contributions: CONTRIBUTIONS,
    metrics: [
      "merged_pull_requests",
      "pull_requests",
      "reviews",
      "contributed_to",
      "issues",
      "commits",
    ],
    languages: LANGUAGES,
    icons: true,
  },
  minimal: {
    layout: "compact",
    contributions: { period: "6m", show: ["graph", "total"] },
    metrics: ["stars", "commits", "pull_requests", "followers"],
    languages: false,
    icons: false,
  },
};

export const DEFAULT_PRESET: PresetName = "developer";

/** At these, a year's squares sit on whole pixels, so they look sharp. */
export const DEFAULT_WIDTHS: Readonly<Record<LayoutName, number>> = {
  default: 846,
  detailed: 846,
  compact: 500,
};

/** Defaults, then the preset, then the file. Groups merge, lists replace. */
export function resolveConfig(file: ConfigFile): Config {
  const name = file.preset ?? DEFAULT_PRESET;
  const preset = PRESET_CONFIGS[name];
  const layout = file.layout ?? preset.layout;
  // Copied, so presets never change.
  const config: Config = structuredCopy({
    version: 1,
    preset: name,
    timezone: file.timezone ?? "UTC",
    count_private: file.count_private ?? false,
    layout,
    width: file.width ?? DEFAULT_WIDTHS[layout],
    order: completeOrder(file.order ?? []),
    contributions: mergeSection(CONTRIBUTIONS, preset.contributions, file.contributions),
    metrics: file.metrics ?? preset.metrics,
    languages: mergeSection(LANGUAGES, preset.languages, file.languages),
    exclude_repositories: file.exclude_repositories ?? [],
    icons: file.icons ?? preset.icons,
    theme: {
      name: file.theme?.name ?? "github",
      frame: file.theme?.frame ?? false,
      radius: file.theme?.radius ?? 12,
      font: file.theme?.font ?? "system",
      dark: withoutUndefined(file.theme?.dark ?? {}),
      light: withoutUndefined(file.theme?.light ?? {}),
    },
    output: {
      dark: file.output?.dark ?? "assets/gh-stats-board/dark.svg",
      light: file.output?.light ?? "assets/gh-stats-board/light.svg",
      phone: file.output?.phone ?? false,
    },
  });
  if (file.username !== undefined) config.username = file.username;
  return config;
}

/** Adds the sections that aren't named. */
function completeOrder(named: readonly SectionName[]): SectionName[] {
  return [...named, ...SECTIONS.filter((name) => !named.includes(name))];
}

/** A preset with nothing else set. */
export function presetConfig(name: PresetName): Config {
  return resolveConfig({ version: 1, preset: name });
}

function mergeSection<T extends object>(
  defaults: T,
  preset: T | false,
  file: Partial<T> | false | undefined,
): T | false {
  if (file === undefined) return preset;
  if (file === false) return false;
  return { ...defaults, ...(preset === false ? {} : preset), ...withoutUndefined(file) };
}

function withoutUndefined<T extends object>(value: T): T {
  return Object.fromEntries(Object.entries(value).filter(([, entry]) => entry !== undefined)) as T;
}

function structuredCopy<T>(value: T): T {
  if (Array.isArray(value)) return value.map(structuredCopy) as T;
  if (typeof value !== "object" || value === null) return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, entry]) => [key, structuredCopy(entry)]),
  ) as T;
}
