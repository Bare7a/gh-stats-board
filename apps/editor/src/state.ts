// What controls do to a config, without a browser.

import {
  type Config,
  configYaml,
  CONTRIBUTION_ITEMS,
  type ContributionItem,
  DEFAULT_WIDTHS,
  type LayoutName,
  type MetricName,
  type Mode,
  parseConfig,
  presetConfig,
  type PresetName,
  type SectionName,
  SECTIONS,
} from "@gh-stats-board/core";

export interface EditorState {
  config: Config;
  /** What hidden sections held, for when they're back. */
  hidden: HiddenSections;
  /** Boards to bring back, the latest last. */
  replaced: readonly ReplacedBoard[];
  /** From a link and not changed yet, so it isn't saved over your own board. */
  isBorrowed: boolean;
  /** Goes up with another config, to drop half-typed text. */
  revision: number;
}

export type HiddenSections = Partial<Pick<Config, SectionName>>;

export type Board = Pick<EditorState, "config" | "hidden">;

export interface ReplacedBoard extends Board {
  /** Set after a preset: whose numbers, which ones count and the files stay as they are now. */
  isLookOnly: boolean;
  /** Set by undoing past it: newer than its place at the start says. */
  isPassed: boolean;
}

export type EditorAction =
  | { type: "change"; change: Partial<Config> }
  | { type: "username"; username: string }
  | { type: "layout"; layout: LayoutName }
  | { type: "section"; name: SectionName; isShown: boolean }
  | { type: "preset"; name: PresetName }
  | { type: "open"; config: Config; isBorrowed: boolean }
  | { type: "undo" }
  | { type: "keep"; board: Board };

/** Few enough to save on every change. */
const MAX_REPLACED = 10;

export function createState(config: Config, replaced: readonly ReplacedBoard[] = []): EditorState {
  return { config, hidden: {}, replaced, isBorrowed: false, revision: 0 };
}

export function reduce(state: EditorState, action: EditorAction): EditorState {
  const { config } = state;
  switch (action.type) {
    case "change":
      return editConfig(state, { ...config, ...action.change });
    case "username":
      return editConfig(state, withUsername(config, action.username));
    case "layout":
      return editConfig(state, changeLayout(config, action.layout));
    case "section":
      return toggleSection(state, action.name, action.isShown);
    case "preset":
      return replaceBoard(state, applyPreset(state, action.name), true, [
        ...byAge(state.replaced),
        ...toReplaced(state, true),
      ]);
    case "open":
      return openConfig(state, action.config, action.isBorrowed);
    case "undo":
      return undo(state);
    case "keep":
      return keep(state, action.board);
  }
}

/** Changing a board makes it your own. */
function editConfig(state: EditorState, config: Config): EditorState {
  return isSame(config, state.config) ? state : { ...state, config, isBorrowed: false };
}

function openConfig(state: EditorState, config: Config, isBorrowed: boolean): EditorState {
  // Such as after a reload, with your own link in the address.
  if (isSame(config, state.config)) {
    return { ...state, isBorrowed: state.isBorrowed && isBorrowed };
  }
  const replaced = [...byAge(state.replaced), ...toReplaced(state, false)];
  // Such as after going back to your own board, which a link can't hold completely.
  const known = replaced.find((board) => isSame(board.config, config));
  const board = { config, hidden: known?.hidden ?? {} };
  return { ...replaceBoard(state, board, false, replaced), isBorrowed };
}

/** Another tab's board, which this one is saved over. */
function keep(state: EditorState, { config, hidden }: Board): EditorState {
  if (isUntouched(config) || isSame(config, state.config)) return state;
  const others = byAge(state.replaced).filter((board) => !isSame(board.config, config));
  const board = { config, hidden, isLookOnly: false, isPassed: false };
  return { ...state, replaced: [...others, board].slice(-MAX_REPLACED) };
}

/** The current board goes to the other end, so undoing goes around. */
function undo(state: EditorState): EditorState {
  const last = state.replaced.at(-1);
  if (last === undefined) return state;
  const { isLookOnly } = last;
  const next = isLookOnly ? withPersonal(last, state) : last;
  const passed = toReplaced(state, isLookOnly).map((board) => ({ ...board, isPassed: true }));
  return replaceBoard(state, next, isLookOnly, [...passed, ...state.replaced.slice(0, -1)]);
}

/** Oldest first again, because the limit drops the first ones. */
function byAge(replaced: readonly ReplacedBoard[]): ReplacedBoard[] {
  const passed = replaced.filter(({ isPassed }) => isPassed);
  return [
    ...replaced.filter(({ isPassed }) => !isPassed),
    ...passed.map((board) => ({ ...board, isPassed: false })),
  ];
}

/** Empty if there's nothing in it to lose. */
function toReplaced({ config, hidden }: Board, isLookOnly: boolean): ReplacedBoard[] {
  const isPlain = isLookOnly ? !isCustom(config) : isUntouched(config);
  return isPlain ? [] : [{ config, hidden, isLookOnly, isPassed: false }];
}

function replaceBoard(
  state: EditorState,
  { config, hidden }: Board,
  isLookOnly: boolean,
  replaced: readonly ReplacedBoard[],
): EditorState {
  return {
    config,
    hidden,
    replaced: replaced
      // So someone else's name can't get into your board later.
      .map((board) =>
        board.isLookOnly && !isLookOnly
          ? { ...board, ...withPersonal(board, state), isLookOnly: false }
          : board,
      )
      .filter((board) => !isSame(board.config, config))
      .slice(-MAX_REPLACED),
    isBorrowed: false,
    revision: isLookOnly ? state.revision : state.revision + 1,
  };
}

function isSame(a: Config, b: Config): boolean {
  return configYaml(a) === configYaml(b);
}

/** No name means the owner of the Action's repo. */
function withUsername({ username: _, ...rest }: Config, username: string | undefined): Config {
  return username === undefined || username === "" ? rest : { ...rest, username };
}

/** The width follows the layout until it's changed. */
function changeLayout(config: Config, layout: LayoutName): Config {
  const isDefault = config.width === DEFAULT_WIDTHS[config.layout];
  return { ...config, layout, width: isDefault ? DEFAULT_WIDTHS[layout] : config.width };
}

function toggleSection(state: EditorState, name: SectionName, isShown: boolean): EditorState {
  const { config, hidden } = state;
  if (isShown) {
    const section = hidden[name] || sectionDefaults(config.preset, name);
    return editConfig(state, { ...config, [name]: section });
  }
  if (!canHide(config, name)) return state;
  return {
    ...editConfig(state, { ...config, [name]: false }),
    hidden: { ...hidden, [name]: config[name] },
  };
}

/** The preset's section, or the defaults if it hides it. */
function sectionDefaults<T extends SectionName>(
  preset: PresetName,
  name: T,
): Exclude<Config[T], false> {
  const section = presetConfig(preset)[name] || presetConfig("developer")[name];
  if (section === false) throw new Error(`The developer preset shows ${name}`);
  return section as Exclude<Config[T], false>;
}

/** One section has to stay. */
export function canHide(config: Config, name: SectionName): boolean {
  return SECTIONS.some((section) => section !== name && config[section] !== false);
}

/** Changes the look, not whose board it is or where it goes. */
function applyPreset(board: Board, name: PresetName): Board {
  return withPersonal({ config: presetConfig(name), hidden: {} }, board);
}

/** One board's look, another's personal settings. */
function withPersonal(look: Board, personal: Board): Board {
  const { username, timezone, count_private, exclude_repositories, output } = personal.config;
  const config = {
    ...withUsername(look.config, username),
    timezone,
    count_private,
    exclude_repositories,
    output,
  };
  const own = languagesOf(look) ?? sectionDefaults(config.preset, "languages");
  const languages = { ...own, exclude: (languagesOf(personal) ?? own).exclude };
  // A look without languages can't hold the list, so `hidden` does.
  return config.languages === false
    ? { config, hidden: { ...look.hidden, languages } }
    : { config: { ...config, languages }, hidden: look.hidden };
}

function languagesOf({ config, hidden }: Board): Exclude<Config["languages"], false> | undefined {
  return config.languages || hidden.languages || undefined;
}

/** Whether the look differs from the preset. */
export function isCustom(config: Config): boolean {
  return !isSame(config, applyPreset({ config, hidden: {} }, config.preset).config);
}

/** A preset with nothing changed, not even a username. */
function isUntouched(config: Config): boolean {
  return isSame(config, presetConfig(config.preset));
}

/** New ones go to the end. */
export function toggleMetric(
  metrics: readonly MetricName[],
  name: MetricName,
  isShown: boolean,
): MetricName[] {
  const others = metrics.filter((metric) => metric !== name);
  return isShown ? [...others, name] : others;
}

/** Places past either end mean the end. */
export function moveItem<T extends string>(items: readonly T[], item: T, to: number): T[] {
  const others = items.filter((other) => other !== item);
  const place = Math.min(Math.max(to, 0), others.length);
  return others.toSpliced(place, 0, item);
}

/** Hidden sections keep their place. */
export function orderSections(
  order: readonly SectionName[],
  shown: readonly SectionName[],
): SectionName[] {
  const next = [...shown];
  return order.map((name) => (shown.includes(name) ? (next.shift() ?? name) : name));
}

/** Goes back to its usual place, so the graph returns to the top. */
export function toggleContribution(
  show: readonly ContributionItem[],
  item: ContributionItem,
  isShown: boolean,
): ContributionItem[] {
  const others = show.filter((other) => other !== item);
  if (!isShown) return others;
  const earlier = CONTRIBUTION_ITEMS.slice(0, CONTRIBUTION_ITEMS.indexOf(item));
  const place = others.findLastIndex((other) => earlier.includes(other)) + 1;
  return others.toSpliced(place, 0, item);
}

/** Without empty or repeated entries. */
export function splitList(text: string): string[] {
  const entries = text.split(",").map((entry) => entry.trim());
  return [...new Set(entries)].filter((entry) => entry !== "");
}

export function joinList(entries: readonly string[]): string {
  return entries.join(", ");
}

/** The parser's verdict on a change, so the editor has the same rules and words. */
export function problemWith(config: Config, part: Partial<Config>): string | undefined {
  const result = parseConfig(configYaml({ ...config, ...part }));
  return "problems" in result ? result.problems[0]?.message : undefined;
}

/** Such as a file name that's taken. */
export function phoneProblem(config: Config): string | undefined {
  return problemWith(config, { output: { ...config.output, phone: true } });
}

/** As the parser reads it: `.//a.svg` is `a.svg`. */
export function tidyPath(config: Config, mode: Mode, path: string): string {
  const output = { ...config.output, [mode]: path };
  const result = parseConfig(configYaml({ ...config, output }));
  return "config" in result ? result.config.output[mode] : path;
}
