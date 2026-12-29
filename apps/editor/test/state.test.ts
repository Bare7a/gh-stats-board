import { describe, expect, test } from "bun:test";

import {
  type Config,
  CONTRIBUTION_ITEMS,
  METRICS,
  parseConfig,
  presetConfig,
  type PresetName,
  PRESETS,
  renderBoard,
  type SectionName,
  SECTIONS,
} from "@gh-stats-board/core";

import {
  editFileUrl,
  exportFiles,
  newFileUrl,
  newRepoUrl,
  newSecretUrl,
  newTokenUrl,
} from "../src/github";
import { fromHash, toHash } from "../src/link";
import {
  canHide,
  createState,
  type EditorAction,
  type EditorState,
  isCustom,
  moveItem,
  orderSections,
  phoneProblem,
  problemWith,
  reduce,
  splitList,
  tidyPath,
  toggleContribution,
  toggleMetric,
} from "../src/state";

const start = (config: Config = presetConfig("developer")) => createState(config);
const after = (state: EditorState, ...actions: EditorAction[]) => actions.reduce(reduce, state);

describe("presets", () => {
  test("change how the board looks, not whose it is or where it goes", () => {
    const personal = {
      username: "octocat",
      timezone: "Asia/Tokyo",
      count_private: true,
      exclude_repositories: ["dotfiles"],
      output: { dark: "a.svg", light: "b.svg", phone: true },
    };
    const before = after(
      start(),
      { type: "change", change: personal },
      {
        type: "change",
        change: { languages: { limit: 3, percentages: false, exclude: ["HTML"] } },
      },
      { type: "layout", layout: "detailed" },
    );
    const { config } = after(before, { type: "preset", name: "contributor" });
    const { languages, ...rest } = presetConfig("contributor");
    expect(config).toEqual({
      ...rest,
      ...personal,
      languages: { ...(languages as object), exclude: ["HTML"] },
    } as Config);
    expect(isCustom(config)).toBeFalse();
  });

  test("a board is custom once something about its look changes", () => {
    for (const preset of PRESETS) expect(isCustom(presetConfig(preset))).toBeFalse();
    const look: Partial<Config>[] = [
      { width: 700 },
      { icons: "sections" },
      { metrics: ["stars"] },
      { theme: { ...presetConfig("developer").theme, radius: 3 } },
    ];
    for (const change of look) {
      expect(isCustom(after(start(), { type: "change", change }).config)).toBeTrue();
    }
    const personal = after(start(), {
      type: "change",
      change: { username: "a", timezone: "Asia/Tokyo" },
    });
    expect(isCustom(personal.config)).toBeFalse();
  });

  test("keep the languages someone leaves out, even past a preset that shows none", () => {
    const exclude = ["HTML", "CSS"];
    const languages = { limit: 5, percentages: true, exclude };
    const before = after(start(), { type: "change", change: { languages } });
    const minimal = after(before, { type: "preset", name: "minimal" });
    expect(minimal.config.languages).toBeFalse();
    expect(after(minimal, { type: "preset", name: "developer" }).config.languages).toEqual(
      languages,
    );
    const shown = after(minimal, { type: "section", name: "languages", isShown: true });
    expect(shown.config.languages).toEqual(languages);
  });
});

test("opening your own board again changes nothing, in whatever order you picked colours", () => {
  const { theme } = presetConfig("developer");
  const picked = after(start(), {
    type: "change",
    change: { theme: { ...theme, dark: { accent: "#111111", card: "#222222" } } },
  });
  const [file] = exportFiles(picked.config, { hour: 1, minute: 2 });
  const opened = parseConfig(file?.content ?? "");
  if ("problems" in opened) throw new Error("The exported config has problems");
  const state = after(picked, { type: "open", config: opened.config, isBorrowed: false });
  expect(state.replaced).toEqual([]);
});

describe("bringing back a replaced board", () => {
  const custom = after(start(), { type: "change", change: { icons: false, metrics: ["stars"] } });
  const undo: EditorAction = { type: "undo" };
  const preset = (name: PresetName): EditorAction => ({ type: "preset", name });
  const width = (value: number): EditorAction => ({ type: "change", change: { width: value } });
  const username = (name: string): EditorAction => ({ type: "username", username: name });
  const open = (config: Config, isBorrowed = false): EditorAction => ({
    type: "open",
    config,
    isBorrowed,
  });

  test("works after a preset, and is only offered when something was lost", () => {
    const replaced = after(custom, preset("minimal"));
    expect(replaced.config).toEqual(presetConfig("minimal"));
    expect(after(replaced, undo)).toMatchObject({ config: custom.config, replaced: [] });
    expect(after(start(), preset("minimal")).replaced).toEqual([]);
  });

  test("works after trying several presets, or changing something in between", () => {
    const tried = after(custom, preset("maintainer"), preset("contributor"));
    expect(after(tried, undo).config).toEqual(custom.config);
    const changed = after(custom, preset("maintainer"), width(700));
    expect(after(changed, undo).config).toEqual(custom.config);
  });

  test("goes back through all of them, and around to where it started", () => {
    const second = after(custom, preset("maintainer"), width(700));
    const third = after(second, preset("contributor"), width(500));
    const seen = [undo, undo, undo].map((_, index, all) =>
      after(third, ...all.slice(0, index + 1)),
    );
    expect(seen.map(({ config }) => config.width)).toEqual([700, 846, 500]);
    expect(seen[1]?.config).toEqual(custom.config);
    expect(seen[2]?.config).toEqual(third.config);
  });

  test("never offers the board that's already here, or more than anyone would go through", () => {
    let state = custom;
    for (let count = 0; count < 5; count += 1) state = after(state, preset("minimal"), undo);
    expect(state).toMatchObject({ config: custom.config, replaced: [] });
    for (let count = 0; count < 50; count += 1) {
      state = after(state, preset("minimal"), width(400 + count));
    }
    expect(state.replaced).toHaveLength(10);
    expect(after(state, undo).config.width).toBe(448);
  });

  test("when there are too many, the oldest one goes, even after going back", () => {
    const widen = (width: number): EditorAction => ({ type: "change", change: { width } });
    let state = start();
    for (let width = 501; width <= 510; width += 1) {
      state = after(state, widen(width), preset("minimal"));
    }
    // From the newest one back to 510, and then on to another preset.
    state = after(state, widen(511), undo, preset("contributor"));
    const widths = state.replaced.map(({ config }) => config.width);
    expect(widths).toEqual([502, 503, 504, 505, 506, 507, 508, 509, 511, 510]);
  });

  test("keeps what's personal and was filled in since", () => {
    const { config } = after(
      custom,
      preset("minimal"),
      username("octocat"),
      { type: "change", change: { timezone: "Asia/Tokyo" } },
      undo,
    );
    expect(config).toEqual({ ...custom.config, username: "octocat", timezone: "Asia/Tokyo" });
  });

  test("remembers what hidden sections held", () => {
    const { config } = after(
      custom,
      { type: "section", name: "metrics", isShown: false },
      preset("maintainer"),
      undo,
      { type: "section", name: "metrics", isShown: true },
    );
    expect(config.metrics).toEqual(["stars"]);
  });

  test("brings back everything after opening another config, custom or not", () => {
    const personal = after(start(), username("octocat"));
    for (const opened of [presetConfig("minimal"), custom.config]) {
      const state = after(personal, open(opened));
      expect(state.config).toEqual(opened);
      expect(after(state, undo).config).toEqual(personal.config);
    }
    // An untouched preset isn't worth it, and the same config replaces nothing.
    expect(after(start(), open(custom.config)).replaced).toEqual([]);
    expect(after(custom, open(custom.config)).replaced).toEqual([]);
  });

  test("a board from a link never pushes out your own, whatever happens to it", () => {
    const theirs = { ...presetConfig("contributor"), username: "someone-else", width: 600 };
    const own = after(custom, username("octocat"));
    const played = after(own, open(theirs, true), width(650), preset("minimal"));
    expect(after(played, undo).config).toEqual({ ...theirs, width: 650 });
    expect(after(played, undo, undo).config).toEqual(own.config);
    // Not even their name gets into it.
    const replacedByPreset = after(custom, preset("minimal"), open(theirs, true));
    expect(after(replacedByPreset, undo).config).toEqual(custom.config);
  });

  test("a board from a link stays borrowed until someone changes it", () => {
    const borrowed = after(custom, open(presetConfig("minimal"), true));
    expect(borrowed.isBorrowed).toBeTrue();
    expect(after(borrowed, open(presetConfig("minimal"), true)).isBorrowed).toBeTrue();
    expect(after(borrowed, open(presetConfig("minimal"))).isBorrowed).toBeFalse();
    expect(after(borrowed, { type: "layout", layout: "default" }).isBorrowed).toBeFalse();
    expect(after(borrowed, undo)).toMatchObject({ config: custom.config, isBorrowed: false });
    // Your own link borrows nothing.
    expect(after(custom, open(custom.config, true)).isBorrowed).toBeFalse();
  });

  test("half-typed text starts over with another config, and only then", () => {
    const { revision } = custom;
    expect(after(custom, preset("minimal"), undo, username("octocat")).revision).toBe(revision);
    const opened = after(custom, open(presetConfig("minimal")));
    expect(opened.revision).toBe(revision + 1);
    expect(after(opened, undo).revision).toBe(revision + 2);
  });
});

test("the width follows the layout until someone picks their own", () => {
  const compact = after(start(), { type: "layout", layout: "compact" });
  expect(compact.config.width).toBe(480);
  expect(after(compact, { type: "layout", layout: "detailed" }).config.width).toBe(846);
  const own = after(compact, { type: "change", change: { width: 500 } });
  expect(after(own, { type: "layout", layout: "default" }).config.width).toBe(500);
});

describe("sections", () => {
  const hide = (name: "contributions" | "metrics" | "languages"): EditorAction => ({
    type: "section",
    name,
    isShown: false,
  });
  const show = (name: "contributions" | "metrics" | "languages"): EditorAction => ({
    type: "section",
    name,
    isShown: true,
  });

  test("come back the way they were", () => {
    const own = after(start(), { type: "change", change: { metrics: ["followers", "stars"] } });
    const hidden = after(own, hide("metrics"));
    expect(hidden.config.metrics).toBeFalse();
    expect(after(hidden, show("metrics")).config.metrics).toEqual(["followers", "stars"]);
  });

  test("a section the preset hides starts from the defaults", () => {
    const { languages } = after(start(presetConfig("minimal")), show("languages")).config;
    expect(languages).toEqual({ limit: 5, percentages: true, exclude: [] });
  });

  test("the last one can't be hidden", () => {
    const one = after(start(), hide("contributions"), hide("languages"));
    expect(canHide(one.config, "metrics")).toBeFalse();
    expect(after(one, hide("metrics")).config.metrics).not.toBeFalse();
  });
});

describe("metrics", () => {
  test("are added at the end and removed in place", () => {
    expect(toggleMetric(["stars", "issues"], "commits", true)).toEqual([
      "stars",
      "issues",
      "commits",
    ]);
    expect(toggleMetric(["stars", "issues", "commits"], "issues", false)).toEqual([
      "stars",
      "commits",
    ]);
  });

  test("move to any place, and no further than the ends", () => {
    const metrics = METRICS.slice(0, 4);
    expect(moveItem(metrics, "stars", 1)).toEqual([
      "commits",
      "stars",
      "pull_requests",
      "merged_pull_requests",
    ]);
    expect(moveItem(metrics, "merged_pull_requests", 0)[0]).toBe("merged_pull_requests");
    expect(moveItem(metrics, "stars", 99).at(-1)).toBe("stars");
    expect(moveItem(metrics, "stars", -1)).toEqual([...metrics]);
  });
});

describe("the order of the sections", () => {
  test("changes for the ones that are shown, and hidden ones keep their place", () => {
    const usual = [...SECTIONS];
    expect(orderSections(usual, ["languages", "metrics", "contributions"])).toEqual([
      "languages",
      "metrics",
      "contributions",
    ]);
    // Hidden ones are back where they were.
    expect(orderSections(usual, ["languages", "metrics"])).toEqual([
      "contributions",
      "languages",
      "metrics",
    ]);
    expect(orderSections(usual, ["languages", "contributions"])).toEqual([
      "languages",
      "metrics",
      "contributions",
    ]);
  });

  test("is part of the look, so a preset replaces it", () => {
    const order: SectionName[] = ["languages", "metrics", "contributions"];
    const state = after(start(), { type: "change", change: { order } });
    expect(isCustom(state.config)).toBeTrue();
    const preset = after(state, { type: "preset", name: "developer" });
    expect(preset.config).toEqual(presetConfig("developer"));
    expect(after(preset, { type: "undo" }).config.order).toEqual(order);
  });
});

test("what's switched off and on again in the contributions section is back in its place", () => {
  for (const item of CONTRIBUTION_ITEMS) {
    const without = toggleContribution(CONTRIBUTION_ITEMS, item, false);
    expect(without).toHaveLength(3);
    expect(toggleContribution(without, item, true)).toEqual([...CONTRIBUTION_ITEMS]);
  }
  // In your own order, it goes after what it usually follows.
  expect(toggleContribution(["longest_streak", "graph"], "total", true)).toEqual([
    "longest_streak",
    "graph",
    "total",
  ]);
});

test("lists are split on commas", () => {
  expect(splitList(" HTML,CSS , ,C#, HTML,")).toEqual(["HTML", "CSS", "C#"]);
  expect(splitList("")).toEqual([]);
});

test("paths are tidied up like the config parser does it", () => {
  expect(tidyPath(presetConfig("developer"), "dark", "./boards//dark.svg")).toBe("boards/dark.svg");
});

test("a phone version needs a file name that's free", () => {
  const config = presetConfig("developer");
  expect(phoneProblem(config)).toBeUndefined();
  config.output = { dark: "a.svg", light: "a-phone.svg", phone: false };
  expect(phoneProblem(config)).toContain("the same file");
});

test("changes are judged by the config's own rules", () => {
  const config = presetConfig("developer");
  expect(problemWith(config, { username: "octocat" })).toBeUndefined();
  expect(problemWith(config, { username: "not a name" })).toBe(
    '`username` is "not a name". It has to be a GitHub username, such as octocat.',
  );
  expect(
    problemWith(config, { output: { dark: "../a.svg", light: "b.svg", phone: false } }),
  ).toContain("can't leave the repo");
});

describe("links", () => {
  const roundTrip = (config: Config) => fromHash(toHash(config));

  test("reopen the same board", () => {
    for (const preset of PRESETS) {
      expect(roundTrip(presetConfig(preset))).toEqual({ config: presetConfig(preset) });
    }
    const custom = after(
      start(),
      { type: "change", change: { username: "octocat", metrics: ["reviews"] } },
      { type: "change", change: { output: { dark: "ünï/日本.svg", light: "b.svg", phone: true } } },
    ).config;
    expect(roundTrip(custom)).toEqual({ config: custom });
  });

  test("only hold characters that survive in an address", () => {
    const hash = toHash({
      ...presetConfig("minimal"),
      exclude_repositories: ["???", ">>>", "~~~"],
    });
    expect(hash).toMatch(/^#config=[\w-]+$/);
  });

  test("hold the config and never any stats", () => {
    const hash = toHash({ ...presetConfig("developer"), username: "octocat" });
    const yaml = Buffer.from(hash.slice("#config=".length), "base64url").toString();
    expect(yaml).toBe("version: 1\npreset: developer\nusername: octocat\n");
  });

  test("other or damaged links are told apart", () => {
    expect(fromHash("")).toBeUndefined();
    expect(fromHash("#section")).toBeUndefined();
    expect(fromHash("#config=%%%")).toMatchObject({
      problems: [{ message: "This link is damaged. Part of it may be missing." }],
    });
    const wrong = `#config=${Buffer.from("version: 1\nlayout: wide\n").toString("base64url")}`;
    expect(fromHash(wrong)).toMatchObject({
      yaml: "version: 1\nlayout: wide\n",
      problems: [{ line: 2, path: "layout" }],
    });
  });
});

describe("the files to export", () => {
  const config: Config = { ...presetConfig("developer"), username: "octocat" };
  const files = exportFiles(config, { hour: 4, minute: 37 });

  test("are a config, a workflow and a README snippet", () => {
    expect(files.map(({ id, path }) => [id, path])).toEqual([
      ["config", ".github/gh-stats-board.yml"],
      ["workflow", ".github/workflows/update-stats.yml"],
      ["readme", "README.md"],
    ]);
    expect(files[1]?.content).toContain('cron: "37 4 * * *"');
  });

  test("can be opened on GitHub, filled in", () => {
    const [first] = files;
    if (first === undefined) throw new Error("No files");
    const url = new URL(newFileUrl("octocat", "main", first));
    expect(url.origin + url.pathname).toBe("https://github.com/octocat/octocat/new/main");
    expect(url.searchParams.get("filename")).toBe(".github/gh-stats-board.yml");
    expect(url.searchParams.get("value")).toBe(first.content);
    expect(editFileUrl("octocat", "master", first)).toBe(
      "https://github.com/octocat/octocat/edit/master/.github/gh-stats-board.yml",
    );
    expect(newRepoUrl("octocat")).toBe("https://github.com/new?name=octocat&visibility=public");
  });

  test("hand the workflow a token when private work counts, and say where it comes from", () => {
    const [, workflow] = exportFiles({ ...config, count_private: true }, { hour: 4, minute: 37 });
    expect(workflow?.content).toContain("token: ${{ secrets.GH_STATS_TOKEN }}");
    expect(files[1]?.content).not.toContain("token");
    const url = new URL(newTokenUrl(["read:user", "repo"]));
    expect(url.origin + url.pathname).toBe("https://github.com/settings/tokens/new");
    expect(url.searchParams.get("scopes")).toBe("read:user,repo");
    expect(url.searchParams.get("description")).toBe("gh-stats-board");
    expect(newSecretUrl("octocat")).toBe(
      "https://github.com/octocat/octocat/settings/secrets/actions/new",
    );
  });
});

test("every action leaves a config that can be drawn and exported", async () => {
  const stats = (await Bun.file(
    `${import.meta.dir}/../../../fixtures/developer.json`,
  ).json()) as never;
  let state = start();
  const actions: EditorAction[] = [
    { type: "layout", layout: "compact" },
    { type: "section", name: "contributions", isShown: false },
    { type: "section", name: "metrics", isShown: false },
    { type: "section", name: "languages", isShown: false },
    { type: "section", name: "metrics", isShown: true },
    { type: "preset", name: "minimal" },
    { type: "undo" },
    { type: "open", config: presetConfig("maintainer"), isBorrowed: true },
    { type: "section", name: "contributions", isShown: true },
  ];
  for (const action of actions) {
    state = reduce(state, action);
    expect(problemWith(state.config, {})).toBeUndefined();
    expect(renderBoard(state.config, stats).dark).toStartWith("<svg");
  }
});
