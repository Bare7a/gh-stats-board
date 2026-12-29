import {
  type Config,
  configYaml,
  parseConfig,
  presetConfig,
  SECTIONS,
  type WorkflowTime,
  workflowTime,
} from "@gh-stats-board/core";

import type { Branch } from "./github";
import type { OpenedLink } from "./link";
import { type Board, createState, type EditorState, reduce } from "./state";

const CONFIG_KEY = "gh-stats-board:config";
const EXTRAS_KEY = "gh-stats-board:extras";
const TIME_KEY = "gh-stats-board:time";
const BRANCH_KEY = "gh-stats-board:branch";

/** Boards are saved as YAML, so they're checked like any config. */
interface Extras {
  /** With hidden sections shown, which a config can't hold while they're off. */
  full: string;
  replaced: { config: string; full: string; isLookOnly: boolean; isPassed: boolean }[];
}

/** The last visit's work or the usual preset, with a link on top. */
export function loadInitialState(link: OpenedLink | undefined): EditorState {
  const saved = loadState();
  if (link === undefined || !("config" in link)) return saved;
  return reduce(saved, { type: "open", config: link.config, isBorrowed: true });
}

/** What this tab last read or wrote. Anything else is another tab's work. */
let known: string | null = null;

function loadState(): EditorState {
  const extras = readExtras();
  known = read(CONFIG_KEY);
  const saved = toBoard(known ?? "", extras.full);
  const { config, hidden } = saved ?? { config: presetConfig("developer"), hidden: {} };
  const replaced = extras.replaced.flatMap(({ config: yaml, full, isLookOnly, isPassed }) => {
    const board = toBoard(yaml, full);
    return board === undefined ? [] : [{ ...board, isLookOnly, isPassed }];
  });
  return { ...createState(config, replaced), hidden };
}

/** Returns what another tab has saved since, so it isn't lost. */
export function saveState(state: EditorState): Board | undefined {
  if (state.isBorrowed) return undefined;
  const stored = read(CONFIG_KEY);
  const other = stored === known ? undefined : toBoard(stored ?? "", readExtras().full);
  const extras: Extras = {
    full: fullYaml(state),
    replaced: state.replaced.map((board) => ({
      config: configYaml(board.config),
      full: fullYaml(board),
      isLookOnly: board.isLookOnly,
      isPassed: board.isPassed,
    })),
  };
  write(CONFIG_KEY, configYaml(state.config));
  write(EXTRAS_KEY, JSON.stringify(extras));
  known = read(CONFIG_KEY);
  return other;
}

function fullYaml({ config, hidden }: Board): string {
  return configYaml({ ...config, ...hidden });
}

function toBoard(yaml: string, fullYaml: string): Board | undefined {
  const config = readConfig(yaml);
  if (config === undefined) return undefined;
  const full = readConfig(fullYaml) ?? config;
  const hidden = SECTIONS.filter((name) => config[name] === false);
  return { config, hidden: Object.fromEntries(hidden.map((name) => [name, full[name]])) };
}

function readConfig(yaml: string): Config | undefined {
  const result = parseConfig(yaml);
  return "config" in result ? result.config : undefined;
}

function readExtras(): Extras {
  const none: Extras = { full: "", replaced: [] };
  try {
    return { ...none, ...(JSON.parse(read(EXTRAS_KEY) ?? "{}") as Partial<Extras>) };
  } catch {
    return none;
  }
}

/** For starting over after a crash. */
export function forgetEverything(): void {
  remove(CONFIG_KEY);
  remove(EXTRAS_KEY);
}

/** Random, but the same on every visit. */
export function loadWorkflowTime(): WorkflowTime {
  const saved = /^(\d{1,2}):(\d{1,2})$/.exec(read(TIME_KEY) ?? "");
  if (saved !== null) {
    const time = { hour: Number(saved[1]), minute: Number(saved[2]) };
    if (time.hour < 24 && time.minute < 60) return time;
  }
  const time = workflowTime(Math.random);
  write(TIME_KEY, `${time.hour}:${time.minute}`);
  return time;
}

export function loadBranch(): Branch {
  return read(BRANCH_KEY) === "master" ? "master" : "main";
}

export function saveBranch(branch: Branch): void {
  write(BRANCH_KEY, branch);
}

// Storage can be full or blocked. The editor works without it.

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // The link in the address still holds the work.
  }
}

function remove(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    // Nothing was in it either.
  }
}
