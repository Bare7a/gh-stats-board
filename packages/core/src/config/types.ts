import type {
  ContributionItem,
  FontName,
  LayoutName,
  MetricName,
  Period,
  PresetName,
  SectionName,
  ThemeName,
} from "../names";

/** With defaults and the preset applied. Keys match the YAML. */
export interface Config {
  version: 1;
  preset: PresetName;
  /** Left out for the owner of the Action's repo. */
  username?: string;
  timezone: string;
  /** Also count work in private repos. Takes the user's own token. */
  count_private: boolean;
  layout: LayoutName;
  width: number;
  /** All sections. Hidden ones keep their place. */
  order: SectionName[];
  contributions: false | ContributionsConfig;
  /** In display order. */
  metrics: false | MetricName[];
  languages: false | LanguagesConfig;
  exclude_repositories: string[];
  icons: IconsConfig;
  theme: ThemeConfig;
  output: OutputConfig;
}

export interface ContributionsConfig {
  period: Period;
  show: ContributionItem[];
}

export interface LanguagesConfig {
  limit: number;
  percentages: boolean;
  exclude: string[];
}

/** Everywhere, nowhere, on headings or on metrics. */
export type IconsConfig = boolean | "sections" | "metrics";

export interface ThemeConfig {
  name: ThemeName;
  /** A box around the whole board. */
  frame: boolean;
  radius: number;
  font: FontName;
  /** Replace the theme's colours on the dark board. */
  dark: Partial<ThemeColors>;
  /** The same for the light board. */
  light: Partial<ThemeColors>;
}

export interface ThemeColors {
  background: string;
  card: string;
  border: string;
  text: string;
  muted: string;
  accent: string;
  /** Empty, then four shades from quiet to busy. */
  graph: GraphColors;
}

export type GraphColors = [string, string, string, string, string];

/** From the repo root. */
export interface OutputConfig {
  dark: string;
  light: string;
  /** Also write a narrow pair for phones. */
  phone: boolean;
}

type DeepPartial<T> = T extends readonly unknown[]
  ? T
  : T extends object
    ? { [K in keyof T]?: DeepPartial<T[K]> }
    : T;

/** A version, and any part of a config. */
export type ConfigFile = { version: 1 } & Omit<DeepPartial<Config>, "version">;
