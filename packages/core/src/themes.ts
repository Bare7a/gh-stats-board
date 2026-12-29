import type { Config, ThemeColors } from "./config/types";
import type { Mode, ThemeName } from "./names";

export interface Theme {
  label: string;
  dark: ThemeColors;
  light: ThemeColors;
}

export const THEME_COLORS: Readonly<Record<ThemeName, Theme>> = {
  github: {
    label: "GitHub",
    dark: {
      background: "#0d1117",
      card: "#151b23",
      border: "#30363d",
      text: "#f0f6fc",
      muted: "#9198a1",
      accent: "#58a6ff",
      graph: ["#262c36", "#0f4a26", "#1a7f37", "#2ea043", "#56d364"],
    },
    light: {
      background: "#ffffff",
      card: "#f6f8fa",
      border: "#d1d9e0",
      text: "#1f2328",
      muted: "#59636e",
      accent: "#0969da",
      graph: ["#e3e8ed", "#a0e6b0", "#4ac26b", "#2da44e", "#116329"],
    },
  },
  catppuccin: {
    label: "Catppuccin",
    dark: {
      background: "#1e1e2e",
      card: "#181825",
      border: "#313244",
      text: "#cdd6f4",
      muted: "#a6adc8",
      accent: "#cba6f7",
      graph: ["#313244", "#4f4568", "#77659a", "#a186c9", "#cba6f7"],
    },
    light: {
      background: "#eff1f5",
      card: "#e6e9ef",
      border: "#ccd0da",
      text: "#4c4f69",
      muted: "#5c5f77",
      accent: "#8839ef",
      graph: ["#d3d7e0", "#cdb5f3", "#b58cf2", "#9e62f0", "#8839ef"],
    },
  },
  gruvbox: {
    label: "Gruvbox",
    dark: {
      background: "#282828",
      card: "#32302f",
      border: "#504945",
      text: "#ebdbb2",
      muted: "#bdae93",
      accent: "#fe8019",
      graph: ["#4a4440", "#6b4423", "#9c5317", "#d65d0e", "#fe8019"],
    },
    light: {
      background: "#fbf1c7",
      card: "#f2e5bc",
      border: "#d5c4a1",
      text: "#3c3836",
      muted: "#665c54",
      accent: "#af3a03",
      graph: ["#dfd0a5", "#eab676", "#dd8a45", "#c9601f", "#af3a03"],
    },
  },
};

/** GitHub's page, which shines through a see-through board. */
export const PAGE_COLORS: Readonly<Record<Mode, string>> = { dark: "#0d1117", light: "#ffffff" };

/** The config's colours on top of the theme's. */
export function resolveColors(config: Config, mode: Mode): ThemeColors {
  return { ...THEME_COLORS[config.theme.name][mode], ...config.theme[mode] };
}
