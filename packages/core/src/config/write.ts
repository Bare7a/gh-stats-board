import { Document, isMap, isScalar, isSeq, type YAMLMap } from "yaml";

import { THEME_COLORS } from "../themes";
import { DEFAULT_WIDTHS, presetConfig } from "./presets";
import type { Config, ThemeColors } from "./types";

/** Never changes, because it's in everyone's config. GitHub leads it to the site's own address. */
export const SCHEMA_URL = "https://bare7a.github.io/gh-stats-board/schema/v1.json";

/** Only what differs from the preset. */
export function configYaml(config: Config): string {
  const base = { ...presetConfig(config.preset), width: DEFAULT_WIDTHS[config.layout] };
  const { version, preset, ...rest } = inOrder(config);
  return toYaml({ version, preset, ...differences(base, rest) });
}

/** With every setting. */
export function fullConfigYaml(config: Config): string {
  return toYaml(inOrder(config));
}

/** Always the same, whatever was changed first. */
function inOrder({ version, preset, username, theme, output, ...rest }: Config): Config {
  const { dark, light } = theme;
  return {
    version,
    preset,
    ...(username === undefined ? {} : { username }),
    ...rest,
    theme: { ...theme, dark: inThemeOrder(dark), light: inThemeOrder(light) },
    output,
  };
}

function inThemeOrder(colors: Partial<ThemeColors>): Partial<ThemeColors> {
  const names = Object.keys(THEME_COLORS.github.dark) as (keyof ThemeColors)[];
  return Object.fromEntries(
    names.filter((name) => colors[name] !== undefined).map((name) => [name, colors[name]]),
  );
}

/** Groups differ setting by setting, everything else as a whole. */
function differences(base: object, value: object): object {
  const before = new Map<string, unknown>(Object.entries(base));
  const changed = Object.entries(value).filter(([key, entry]) => !isSame(entry, before.get(key)));
  return Object.fromEntries(
    changed.map(([key, entry]: [string, unknown]) => {
      const old = before.get(key);
      return [key, isGroup(entry) && isGroup(old) ? differences(old, entry) : entry];
    }),
  );
}

function isGroup(value: unknown): value is object {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isSame(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

function toYaml(file: object): string {
  const document = new Document(file);
  document.commentBefore = ` yaml-language-server: $schema=${SCHEMA_URL}`;
  if (isMap(document.contents)) separateGroups(document.contents);
  return document.toString({ lineWidth: 0 }).replace(/^(#.*)\n\n/, "$1\n");
}

/** Blank lines around whatever takes more than one line. */
function separateGroups(map: YAMLMap): void {
  let previousIsGroup = false;
  for (const [index, { key, value }] of map.items.entries()) {
    const isGroup = (isMap(value) || isSeq(value)) && value.items.length > 0;
    if (index > 0 && (isGroup || previousIsGroup) && isScalar(key)) key.spaceBefore = true;
    previousIsGroup = isGroup;
  }
}
