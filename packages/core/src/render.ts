import { layoutBoard } from "./board/layout";
import { buildModel } from "./board/model";
import type { Scene } from "./board/nodes";
import { drawSvg } from "./board/svg";
import { phonePath } from "./config/checks";
import type { Config } from "./config/types";
import { MODES } from "./names";
import type { StatsFile } from "./stats/types";
import { resolveColors } from "./themes";

export interface Board {
  /** SVG source. */
  dark: string;
  /** SVG source. */
  light: string;
  /** In pixels, for both. */
  width: number;
  height: number;
}

/** Always the same for the same input. Throws `MissingStatsError` if a stat is missing. */
export function renderBoard(config: Config, stats: StatsFile): Board {
  const scene = buildScene(config, stats);
  const { width, height } = scene.board.box;
  return {
    dark: drawSvg(scene, resolveColors(config, "dark")),
    light: drawSvg(scene, resolveColors(config, "light")),
    width,
    height,
  };
}

export interface BoardFile {
  /** From the repo root. */
  path: string;
  /** SVG source. */
  content: string;
}

/** Every file a config asks for, phone boards included. */
export function renderFiles(config: Config, stats: StatsFile): BoardFile[] {
  const { output } = config;
  const board = renderBoard(config, stats);
  const files = MODES.map((mode) => ({ path: output[mode], content: board[mode] }));
  if (!output.phone) return files;
  const phone = renderBoard(phoneConfig(config), stats);
  return [
    ...files,
    ...MODES.map((mode) => ({ path: phonePath(output[mode]), content: phone[mode] })),
  ];
}

/** About as wide as a README on a phone. */
const PHONE_WIDTH = 320;

/** The same board, laid out for a phone. */
export function phoneConfig(config: Config): Config {
  return { ...config, layout: "compact", width: PHONE_WIDTH };
}

/** The layout before drawing, for tests. */
export function buildScene(config: Config, stats: StatsFile): Scene {
  return layoutBoard(config, buildModel(config, stats));
}
