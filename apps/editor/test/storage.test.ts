import { beforeEach, describe, expect, test } from "bun:test";

import { type Config, presetConfig } from "@gh-stats-board/core";

import { createState, type EditorAction, type EditorState, reduce } from "../src/state";
import {
  forgetEverything,
  loadBranch,
  loadInitialState,
  loadWorkflowTime,
  saveBranch,
  saveState,
} from "../src/storage";

const entries = new Map<string, string>();
const storage = {
  getItem: (key: string) => entries.get(key) ?? null,
  setItem: (key: string, value: string) => void entries.set(key, value),
  removeItem: (key: string) => void entries.delete(key),
};

beforeEach(() => {
  entries.clear();
  Object.assign(globalThis, { localStorage: storage });
});

const after = (state: EditorState, ...actions: EditorAction[]) => actions.reduce(reduce, state);
const custom: Config = { ...presetConfig("contributor"), username: "octocat", width: 700 };

describe("saved work", () => {
  test("starts with the usual preset", () => {
    expect(loadInitialState(undefined)).toEqual(createState(presetConfig("developer")));
  });

  test("comes back whole, with what's hidden and the boards that were replaced", () => {
    const languages = { limit: 7, percentages: false, exclude: ["HTML", "CSS"] };
    const state = after(
      createState(custom),
      { type: "change", change: { languages, metrics: ["stars"] } },
      { type: "section", name: "metrics", isShown: false },
      { type: "preset", name: "minimal" },
    );
    saveState(state);
    const loaded = loadInitialState(undefined);
    expect(loaded.config).toEqual(state.config);
    // Minimal shows no languages, but keeps the list.
    const shown = after(loaded, { type: "preset", name: "developer" });
    expect(shown.config.languages).toMatchObject({ exclude: ["HTML", "CSS"] });
    // The replaced board knows what it had hidden.
    const undone = after(loaded, { type: "undo" });
    expect(undone.config).toMatchObject({ languages, metrics: false, width: 700 });
    const metrics = after(undone, { type: "section", name: "metrics", isShown: true });
    expect(metrics.config.metrics).toEqual(["stars"]);
  });

  test("a link goes on top of it, and isn't saved until it's changed", () => {
    saveState(createState(custom));
    const linked = loadInitialState({ config: presetConfig("minimal") });
    expect(linked).toMatchObject({ config: presetConfig("minimal"), isBorrowed: true });
    expect(after(linked, { type: "undo" }).config).toEqual(custom);
    saveState(linked);
    expect(loadInitialState(undefined).config).toEqual(custom);
    const changed = after(linked, { type: "change", change: { width: 510 } });
    saveState(changed);
    const next = loadInitialState(undefined);
    expect(next.config.width).toBe(510);
    expect(after(next, { type: "undo" }).config).toEqual(custom);
  });

  test("your own link, such as after a reload, changes nothing", () => {
    saveState(createState(custom));
    expect(loadInitialState({ config: custom })).toEqual(createState(custom));
  });

  test.each([
    ["nonsense", "{", "["],
    ["a config from the future", "version: 99", '{"replaced":[{"config":"version: 99"}]}'],
    ["other JSON", "[]", '{"full":"","replaced":[{"config":"","full":""}]}'],
  ])("%s in the storage is passed over", (_, config, extras) => {
    entries.set("gh-stats-board:config", config);
    entries.set("gh-stats-board:extras", extras);
    expect(loadInitialState(undefined)).toEqual(createState(presetConfig("developer")));
  });

  test("can be thrown away, and only that", () => {
    saveState(createState(custom));
    const time = loadWorkflowTime();
    saveBranch("master");
    forgetEverything();
    expect(loadInitialState(undefined)).toEqual(createState(presetConfig("developer")));
    expect(loadWorkflowTime()).toEqual(time);
    expect(loadBranch()).toBe("master");
  });

  test("isn't needed, for browsers that keep nothing", () => {
    const refuse = () => {
      throw new Error("Blocked");
    };
    const blocked = { getItem: refuse, setItem: refuse, removeItem: refuse };
    Object.assign(globalThis, { localStorage: blocked });
    saveState(createState(custom));
    saveBranch("master");
    forgetEverything();
    expect(loadBranch()).toBe("main");
    expect(loadInitialState(undefined).config).toEqual(presetConfig("developer"));
    expect(loadWorkflowTime().hour).toBeWithin(0, 24);
  });
});
