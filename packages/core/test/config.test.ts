import { describe, expect, setDefaultTimeout, test } from "bun:test";

import {
  type Config,
  configYaml,
  CONTRIBUTION_ITEMS,
  type ContributionItem,
  FONTS,
  fullConfigYaml,
  LAYOUTS,
  METRICS,
  PERIODS,
  presetConfig,
  PRESETS,
  SECTIONS,
  THEMES,
} from "@gh-stats-board/core";

import { config, createRandom, parsed, problems } from "./helpers";

// Fast, but a busy machine can be slow.
setDefaultTimeout(30_000);

describe("reading a config", () => {
  test("a version is all it needs", () => {
    expect(parsed("version: 1")).toEqual(presetConfig("developer"));
  });

  test("groups merge key by key", () => {
    const { contributions, languages, theme, output } = parsed(`
version: 1
contributions:
  period: 30d
languages:
  exclude: [HTML]
theme:
  radius: 0
output:
  dark: a.svg
`);
    expect(contributions).toEqual({
      period: "30d",
      show: ["graph", "total", "current_streak", "longest_streak"],
    });
    expect(languages).toEqual({ limit: 5, percentages: true, exclude: ["HTML"] });
    expect(theme).toEqual({
      name: "github",
      frame: false,
      radius: 0,
      font: "system",
      dark: {},
      light: {},
    });
    expect(output).toEqual({
      dark: "a.svg",
      light: "assets/gh-stats-board/light.svg",
      phone: false,
    });
  });

  test("lists replace the whole list, and keep their order", () => {
    expect(parsed("version: 1\nmetrics: [followers, stars]").metrics).toEqual([
      "followers",
      "stars",
    ]);
  });

  test("sections can come in any order, and naming the first ones is enough", () => {
    const orderOf = (names: string) => parsed(`version: 1\norder: [${names}]`).order;
    expect(parsed("version: 1").order).toEqual(["contributions", "metrics", "languages"]);
    expect(orderOf("languages")).toEqual(["languages", "contributions", "metrics"]);
    expect(orderOf("metrics, languages")).toEqual(["metrics", "languages", "contributions"]);
    expect(orderOf("languages, metrics, contributions")).toEqual([
      "languages",
      "metrics",
      "contributions",
    ]);
  });

  test("a section the preset hides starts from the defaults when it's turned on", () => {
    const { languages } = parsed("version: 1\npreset: minimal\nlanguages:\n  limit: 3");
    expect(languages).toEqual({ limit: 3, percentages: true, exclude: [] });
  });

  test("the default width follows the layout", () => {
    expect(parsed("version: 1").width).toBe(846);
    expect(parsed("version: 1\nlayout: detailed").width).toBe(846);
    expect(parsed("version: 1\nlayout: compact").width).toBe(500);
    expect(parsed("version: 1\npreset: minimal").width).toBe(500);
    expect(parsed("version: 1\npreset: minimal\nlayout: default").width).toBe(846);
    expect(parsed("version: 1\nlayout: compact\nwidth: 600").width).toBe(600);
  });

  test("changing a config doesn't change its preset", () => {
    const first = presetConfig("developer");
    if (first.metrics !== false) first.metrics.pop();
    first.theme.dark.accent = "#ffffff";
    expect(presetConfig("developer").metrics).toHaveLength(8);
    expect(presetConfig("developer").theme.dark).toEqual({});
  });

  test("output paths are tidied up", () => {
    const { output } = parsed("version: 1\noutput:\n  dark: ./a//b.svg\n  light: c.SVG");
    expect(output).toEqual({ dark: "a/b.svg", light: "c.SVG", phone: false });
  });
});

// Part of the contract: only changes with a major version.
test("presets hold what people rely on", () => {
  const all = ["graph", "total", "current_streak", "longest_streak"] satisfies ContributionItem[];
  const summary = Object.fromEntries(
    PRESETS.map((name) => {
      const { layout, contributions, metrics, languages, icons, theme, width } = presetConfig(name);
      return [name, { layout, contributions, metrics, languages, icons, theme: theme.name, width }];
    }),
  );
  for (const name of PRESETS) expect(presetConfig(name).order).toEqual([...SECTIONS]);
  expect(summary).toEqual({
    developer: {
      layout: "default",
      contributions: { period: "12m", show: all },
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
      languages: { limit: 5, percentages: true, exclude: [] },
      icons: true,
      theme: "github",
      width: 846,
    },
    maintainer: {
      layout: "detailed",
      contributions: { period: "12m", show: all },
      metrics: ["stars", "followers", "repositories", "merged_pull_requests", "reviews", "issues"],
      languages: { limit: 8, percentages: true, exclude: [] },
      icons: true,
      theme: "github",
      width: 846,
    },
    contributor: {
      layout: "default",
      contributions: { period: "12m", show: all },
      metrics: [
        "merged_pull_requests",
        "pull_requests",
        "reviews",
        "contributed_to",
        "issues",
        "commits",
      ],
      languages: { limit: 5, percentages: true, exclude: [] },
      icons: true,
      theme: "github",
      width: 846,
    },
    minimal: {
      layout: "compact",
      contributions: { period: "6m", show: ["graph", "total"] },
      metrics: ["stars", "commits", "pull_requests", "followers"],
      languages: false,
      icons: false,
      theme: "github",
      width: 500,
    },
  });
});

describe("problems", () => {
  /** The file, the place and the message. */
  const cases: [name: string, yaml: string, at: string, message: string][] = [
    ["empty file", "", "1:1", "The config is empty. It needs at least `version: 1`."],
    [
      "only comments",
      "# version: 1\n",
      "1:1",
      "The config is empty. It needs at least `version: 1`.",
    ],
    [
      "not a group",
      "- version: 1",
      "1:1",
      "A config is a group of settings, such as `version: 1`.",
    ],
    ["no version", "layout: compact", "1:1", "`version` is missing. Add `version: 1` at the top."],
    [
      "a later version",
      "layout: x\nversion: 2",
      "2:10",
      "`version` is 2, which needs release 2 of gh-stats-board. This release reads version 1.",
    ],
    ["version as text", 'version: "1"', "1:10", '`version` is "1". It has to be 1.'],
    ["empty version", "version:", "1:1", "`version` is empty. It has to be 1."],
    [
      "unknown preset",
      "version: 1\npreset: developr",
      "2:9",
      '`preset` is "developr". It has to be developer, maintainer, contributor or minimal. Did you mean developer?',
    ],
    [
      "unknown layout",
      "version: 1\nlayout: wide",
      "2:9",
      '`layout` is "wide". It has to be default, compact or detailed.',
    ],
    [
      "too narrow",
      "version: 1\nwidth: 319",
      "2:8",
      "`width` is 319. It has to be a whole number from 320 to 1200.",
    ],
    [
      "too wide",
      "version: 1\nwidth: 1201",
      "2:8",
      "`width` is 1201. It has to be a whole number from 320 to 1200.",
    ],
    [
      "part of a pixel",
      "version: 1\nwidth: 800.5",
      "2:8",
      "`width` is 800.5. It has to be a whole number from 320 to 1200.",
    ],
    [
      "username that's a number",
      "version: 1\nusername: 1234",
      "2:11",
      "`username` is 1234. It has to be a GitHub username in quotes.",
    ],
    [
      "username that can't be one",
      "version: 1\nusername: not a name",
      "2:11",
      '`username` is "not a name". It has to be a GitHub username, such as octocat.',
    ],
    [
      "unknown time zone",
      "version: 1\ntimezone: America/NewYork",
      "2:11",
      '`timezone` is "America/NewYork". It has to be a time zone name such as UTC or America/New_York. Did you mean America/New_York?',
    ],
    [
      "offset instead of a time zone",
      "version: 1\ntimezone: +02:00",
      "2:11",
      '`timezone` is "+02:00". It has to be a time zone name such as UTC or America/New_York.',
    ],
    [
      "unknown setting",
      "version: 1\nmetrix: [stars]",
      "2:1",
      "There's no setting called `metrix`. Did you mean `metrics`?",
    ],
    [
      "setting with another name",
      "version: 1\nlogin: octocat",
      "2:1",
      "There's no setting called `login`. Did you mean `username`?",
    ],
    [
      "a setting by a shorter name",
      "version: 1\nprivate: true",
      "2:1",
      "There's no setting called `private`. Did you mean `count_private`?",
    ],
    [
      "a switch that's neither on nor off",
      "version: 1\ncount_private: commits",
      "2:16",
      '`count_private` is "commits". It has to be true or false.',
    ],
    [
      "setting in the wrong place",
      "version: 1\nradius: 4",
      "2:1",
      "There's no setting called `radius`. Did you mean `theme.radius`?",
    ],
    [
      "setting nothing comes close to",
      "version: 1\noutput:\n  gif: a.gif",
      "3:3",
      "There's no setting called `output.gif`. Settings here are dark, light, phone.",
    ],
    [
      "unknown period",
      "version: 1\ncontributions:\n  period: 1y",
      "3:11",
      '`contributions.period` is "1y". It has to be 30d, 6m, 12m or all. Did you mean 12m?',
    ],
    [
      "nothing to show",
      "version: 1\ncontributions:\n  show: []",
      "3:9",
      "`contributions.show` is an empty list. Name at least one, or write `contributions: false` to hide the section.",
    ],
    [
      "section that's true",
      "version: 1\ncontributions: true",
      "2:16",
      "`contributions` is true. It has to be a group with period and show, or false to hide it.",
    ],
    [
      "section that's a list",
      "version: 1\nlanguages: [Go]",
      "2:12",
      "`languages` is a list of 1. It has to be a group with limit, percentages and exclude, or false to hide it.",
    ],
    [
      "section left empty",
      "version: 1\ncontributions:\nmetrics: [stars]",
      "2:1",
      "`contributions` is empty. It has to be a group with period and show, or false to hide it.",
    ],
    [
      "unknown metric",
      "version: 1\nmetrics:\n  - stars\n  - star",
      "4:5",
      '`metrics[1]` is "star". Did you mean stars?',
    ],
    [
      "metric written another way",
      "version: 1\nmetrics: [Pull-Requests]",
      "2:11",
      '`metrics[0]` is "Pull-Requests". Did you mean pull_requests?',
    ],
    [
      "metric that doesn't exist",
      "version: 1\nmetrics: [karma]",
      "2:11",
      '`metrics[0]` is "karma". It has to be stars, commits, pull_requests, merged_pull_requests, reviews, issues, contributed_to, repositories, followers, account_age, contributions, current_streak or longest_streak.',
    ],
    [
      "metric listed twice",
      "version: 1\nmetrics: [stars, commits, stars]",
      "2:27",
      '`metrics[2]` is "stars". It is already in the list.',
    ],
    [
      "section that doesn't exist, in the order",
      "version: 1\norder: [graph]",
      "2:9",
      '`order[0]` is "graph". It has to be contributions, metrics or languages.',
    ],
    [
      "section written another way, in the order",
      "version: 1\norder:\n  - Metric",
      "3:5",
      '`order[0]` is "Metric". It has to be contributions, metrics or languages. Did you mean metrics?',
    ],
    [
      "section that comes twice",
      "version: 1\norder: [metrics, metrics]",
      "2:18",
      '`order[1]` is "metrics". It is already in the list.',
    ],
    [
      "order without any sections",
      "version: 1\norder: []",
      "2:8",
      "`order` is an empty list. It has to name at least one.",
    ],
    [
      "order as text",
      "version: 1\norder: metrics",
      "2:8",
      '`order` is "metrics". It has to be a list of sections.',
    ],
    [
      "metrics as text",
      "version: 1\nmetrics: stars",
      "2:10",
      '`metrics` is "stars". It has to be a list of metrics, or false to hide them.',
    ],
    [
      "too many languages",
      "version: 1\nlanguages:\n  limit: 11",
      "3:10",
      "`languages.limit` is 11. It has to be a whole number from 1 to 10.",
    ],
    [
      "percentages that aren't true or false",
      "version: 1\nlanguages:\n  percentages: 1",
      "3:16",
      "`languages.percentages` is 1. It has to be true or false.",
    ],
    [
      "one exclusion without a list",
      "version: 1\nlanguages:\n  exclude: HTML",
      "3:12",
      '`languages.exclude` is "HTML". It has to be a list of languages.',
    ],
    [
      "repo with its owner",
      "version: 1\nexclude_repositories: [octocat/dotfiles]",
      "2:24",
      '`exclude_repositories[0]` is "octocat/dotfiles". It has to be a repo name without its owner, such as dotfiles.',
    ],
    [
      "YAML 1.1 booleans",
      "version: 1\nicons: no",
      "2:8",
      '`icons` is "no". It has to be true, false, sections or metrics. Did you mean false?',
    ],
    [
      "unknown theme",
      "version: 1\ntheme:\n  name: gruvbx",
      "3:9",
      '`theme.name` is "gruvbx". It has to be github, catppuccin or gruvbox. Did you mean gruvbox?',
    ],
    [
      "a frame that's neither on nor off",
      "version: 1\ntheme:\n  frame: thin",
      "3:10",
      '`theme.frame` is "thin". It has to be true or false.',
    ],
    [
      "corners that are too round",
      "version: 1\ntheme:\n  radius: 25",
      "3:11",
      "`theme.radius` is 25. It has to be a whole number from 0 to 24.",
    ],
    [
      "colour without quotes",
      "version: 1\ntheme:\n  dark:\n    accent: #58a6ff",
      "4:5",
      '`theme.dark.accent` is empty. Put the colour in quotes, as in "#58a6ff", because YAML reads # as the start of a comment.',
    ],
    [
      "colour by name",
      "version: 1\ntheme:\n  light:\n    text: red",
      "4:11",
      '`theme.light.text` is "red". It has to be a colour written as #rgb, #rrggbb or #rrggbbaa.',
    ],
    [
      "markup instead of a colour",
      `version: 1\ntheme:\n  dark:\n    card: '"/><script>alert(1)</script>'`,
      "4:11",
      '`theme.dark.card` is "\\"/><script>alert(1)</script>". It has to be a colour written as #rgb, #rrggbb or #rrggbbaa.',
    ],
    [
      "too few shades",
      'version: 1\ntheme:\n  dark:\n    graph: ["#000", "#111"]',
      "4:12",
      "`theme.dark.graph` is a list of 2. It has to be a list of five colours: empty, then four shades from quiet to busy.",
    ],
    [
      "path out of the repo",
      "version: 1\noutput:\n  dark: assets/../../dark.svg",
      "3:9",
      '`output.dark` is "assets/../../dark.svg". It can\'t leave the repo.',
    ],
    [
      "absolute path",
      "version: 1\noutput:\n  dark: /etc/dark.svg",
      "3:9",
      '`output.dark` is "/etc/dark.svg". It has to be a path from the repo root, such as assets/dark.svg.',
    ],
    [
      "path with a drive",
      "version: 1\noutput:\n  light: C:/light.svg",
      "3:10",
      '`output.light` is "C:/light.svg". It has to be a path from the repo root, such as assets/dark.svg.',
    ],
    [
      "Windows path",
      "version: 1\noutput:\n  light: assets\\light.svg",
      "3:10",
      '`output.light` is "assets\\\\light.svg". It has to use / between folders.',
    ],
    [
      "path into .git",
      "version: 1\noutput:\n  light: .git/light.svg",
      "3:10",
      '`output.light` is ".git/light.svg". It can\'t be inside .git.',
    ],
    [
      "path that isn't an SVG",
      "version: 1\noutput:\n  light: light.png",
      "3:10",
      '`output.light` is "light.png". It has to end in .svg.',
    ],
    [
      "folder instead of a file",
      "version: 1\noutput:\n  light: assets/.svg",
      "3:10",
      '`output.light` is "assets/.svg". It has to end in .svg.',
    ],
    [
      "half a character in a path",
      'version: 1\noutput:\n  dark: "a\\uD800.svg"',
      "3:9",
      '`output.dark` is "a\\ud800.svg". It contains half a character.',
    ],
    [
      "both boards in one file",
      "version: 1\noutput:\n  dark: board.svg\n  light: ./Board.svg",
      "4:10",
      "`output.dark` and `output.light` are the same file. Give each board its own path.",
    ],
    [
      "one board in a folder that's the other one",
      "version: 1\noutput:\n  dark: a.svg\n  light: A.svg/b.svg",
      "4:10",
      "`output.dark` and `output.light` can't both be there, because one is a folder of the other. Give each board its own path.",
    ],
    [
      "the same with a phone version",
      "version: 1\noutput:\n  dark: a-phone.svg/b.svg\n  light: a.svg\n  phone: true",
      "4:10",
      "`output.dark` and `output.light` can't both be there, because one is a folder of the other. Give each board its own path.",
    ],
    [
      "an empty list where a list belongs",
      "version: 1\ncontributions:\n  show: []",
      "3:9",
      "`contributions.show` is an empty list. Name at least one, or write `contributions: false` to hide the section.",
    ],
    [
      "an empty list of colours",
      "version: 1\ntheme:\n  dark:\n    graph: []",
      "4:12",
      "`theme.dark.graph` is an empty list. It has to be a list of five colours: empty, then four shades from quiet to busy.",
    ],
    [
      "an empty list instead of a number",
      "version: 1\nwidth: []",
      "2:8",
      "`width` is an empty list. It has to be a whole number from 320 to 1200.",
    ],
    [
      "an empty list instead of a section",
      "version: 1\nlanguages: []",
      "2:12",
      "`languages` is an empty list. It has to be a group with limit, percentages and exclude, or false to hide it.",
    ],
    [
      "a number that's too large to count with",
      "version: 1\nwidth: 99999999999999999999",
      "2:8",
      "`width` is 100000000000000000000. It has to be a whole number from 320 to 1200.",
    ],
    [
      "a name with a line break, which could pass for a line of its own",
      'version: 1\n"x\\n::error::y": 1',
      "2:1",
      "There's no setting called `x\\n::error::y`. Settings here are version, preset, username, timezone, count_private, layout, width, order, contributions, metrics, languages, exclude_repositories, icons, theme, output.",
    ],
    [
      "a name that goes on and on",
      `version: 1\n${"long".repeat(20)}: 1`,
      "2:1",
      "There's no setting called `longlonglonglonglonglonglonglonglonglong…`. Settings here are version, preset, username, timezone, count_private, layout, width, order, contributions, metrics, languages, exclude_repositories, icons, theme, output.",
    ],
    [
      "phone version that would replace another board",
      "version: 1\noutput:\n  dark: Board.svg\n  light: board-phone.svg\n  phone: true",
      "4:10",
      "`output.dark` and `output.light` or their phone versions are the same file. Give each board its own path.",
    ],
    [
      "phone that isn't true or false",
      "version: 1\noutput:\n  phone: 320",
      "3:10",
      "`output.phone` is 320. It has to be true or false.",
    ],
    [
      "everything hidden",
      "version: 1\ncontributions: false\nmetrics: false\nlanguages: false",
      "4:1",
      "Every section is hidden. Turn on contributions, metrics or languages.",
    ],
    [
      "the last section of a preset hidden",
      "version: 1\npreset: minimal\nmetrics: false\ncontributions: false",
      "3:1",
      "Every section is hidden. Turn on contributions, metrics or languages.",
    ],
    [
      "setting written twice",
      "version: 1\nwidth: 400\nwidth: 500",
      "3:1",
      "This setting is already in the file. Keep one of the two.",
    ],
    [
      "tabs",
      "version: 1\ntheme:\n\tradius: 4",
      "3:1",
      "Indent with spaces. YAML doesn't allow tabs here.",
    ],
    [
      "two documents",
      "version: 1\n---\nversion: 1",
      "2:1",
      "A config is one YAML document. Remove the `---` line and what follows it.",
    ],
    [
      "alias to nowhere",
      "version: 1\nmetrics: *mine",
      "1:1",
      "This isn't valid YAML: an alias (*) can't be resolved.",
    ],
  ];

  test.each(cases)("%s", (_, yaml, at, message) => {
    const found = problems(yaml);
    expect(found.map((problem) => problem.message)).toEqual([message]);
    expect(`${found[0]?.line}:${found[0]?.column}`).toBe(at);
  });

  test("are reported together, in the order of the file", () => {
    const found = problems(`version: 1
layout: wide
theme:
  radius: 99
  dark:
    accent: blue
nope: 1
metrics: [star, stars]
`);
    expect(found.map(({ line, path }) => `${line} ${path}`)).toEqual([
      "2 layout",
      "4 theme.radius",
      "6 theme.dark.accent",
      "7 nope",
      "8 metrics[0]",
    ]);
  });

  test("other problems are still found when the version is missing", () => {
    expect(problems("layout: wide").map(({ path }) => path)).toEqual(["", "layout"]);
  });

  test("broken YAML says so", () => {
    const [problem] = problems('version: 1\nusername: "octo');
    expect(problem?.message).toStartWith("This isn't valid YAML: ");
    expect(problem?.line).toBe(2);
  });

  test("a value behind an alias points at the alias", () => {
    const [problem] = problems("version: 1\ntheme:\n  dark: &mine\n    text: red\n  light: *mine");
    expect(problem).toMatchObject({ path: "theme.dark.text", line: 4, column: 11 });
  });

  test("a file built to blow up is refused", () => {
    const levels = Array.from({ length: 12 }, (_, i) =>
      i === 0
        ? "a0: &a0 [x, x]"
        : `a${i}: &a${i} [${Array(9)
            .fill(`*a${i - 1}`)
            .join(", ")}]`,
    );
    expect(problems(["version: 1", ...levels].join("\n"))).not.toBeEmpty();
  });

  test("keys that look like object internals are just unknown", () => {
    expect(problems("version: 1\n__proto__:\n  layout: compact")[0]?.message).toContain(
      "__proto__",
    );
    expect(problems("version: 1\nconstructor: 1")[0]?.message).toContain("constructor");
  });
});

describe("writing a config", () => {
  test("only holds what differs from the preset", () => {
    expect(configYaml(presetConfig("maintainer")))
      .toBe(`# yaml-language-server: $schema=https://bare7a.github.io/gh-stats-board/schema/v1.json
version: 1
preset: maintainer
`);
  });

  test("reads like one written by hand", () => {
    const yaml = configYaml(
      config({
        preset: "developer",
        username: "octocat",
        timezone: "Europe/Sofia",
        count_private: true,
        order: ["metrics"],
        contributions: { period: "6m", show: ["graph", "total"] },
        metrics: ["followers", "stars"],
        languages: false,
        exclude_repositories: ["dotfiles", "2048"],
        theme: { name: "gruvbox", dark: { accent: "#ffffff" } },
        output: { dark: "board-dark.svg" },
      }),
    );
    expect(yaml)
      .toBe(`# yaml-language-server: $schema=https://bare7a.github.io/gh-stats-board/schema/v1.json
version: 1
preset: developer
username: octocat
timezone: Europe/Sofia
count_private: true

order:
  - metrics
  - contributions
  - languages

contributions:
  period: 6m
  show:
    - graph
    - total

metrics:
  - followers
  - stars

languages: false

exclude_repositories:
  - dotfiles
  - "2048"

theme:
  name: gruvbox
  dark:
    accent: "#ffffff"

output:
  dark: board-dark.svg
`);
  });

  test("has every list one item per line, unless it's empty", () => {
    const colors = ["#000000", "#111111", "#222222", "#333333", "#444444"];
    const yaml = fullConfigYaml(
      config({
        languages: { exclude: ["HTML", "C#"] },
        theme: { dark: { graph: colors as [string, string, string, string, string] } },
      }),
    );
    expect(yaml.match(/^.*\[.*$/gm)).toEqual(["exclude_repositories: []"]);
    expect(yaml).toContain("  exclude:\n    - HTML\n    - C#\n");
    expect(yaml).toContain('    graph:\n      - "#000000"\n      - "#111111"\n');
  });

  test("doesn't depend on which colour was picked first", () => {
    const written = (dark: object) => configYaml(config({ theme: { dark } }));
    expect(written({ accent: "#111111", card: "#222222" })).toBe(
      written({ card: "#222222", accent: "#111111" }),
    );
  });

  test("the full version reads back as the same config", () => {
    for (const preset of PRESETS) {
      expect(parsed(fullConfigYaml(presetConfig(preset)))).toEqual(presetConfig(preset));
    }
  });

  test("any config reads back as itself", () => {
    const random = createRandom(42);
    for (let round = 0; round < 200; round += 1) {
      const original = randomConfig(random);
      expect(parsed(configYaml(original))).toEqual(original);
      expect(parsed(fullConfigYaml(original))).toEqual(original);
    }
  });
});

/** A valid config, left to chance. */
function randomConfig(random: () => number): Config {
  const maybe = () => random() < 0.5;
  const number = (min: number, max: number) => min + Math.floor(random() * (max - min + 1));
  const pick = <T>(items: readonly T[]): T => items[number(0, items.length - 1)] as T;
  const some = <T>(items: readonly T[]): T[] => {
    const shuffled = items.map((item) => ({ item, order: random() }));
    shuffled.sort((a, b) => a.order - b.order);
    return shuffled.slice(0, number(1, items.length)).map(({ item }) => item);
  };
  const color = () => `#${number(0, 0xffffff).toString(16).padStart(6, "0")}`;
  const colors = () => ({
    ...(maybe() ? { accent: color() } : {}),
    ...(maybe() ? { background: `${color()}80` } : {}),
    ...(maybe()
      ? {
          graph: [color(), color(), color(), color(), color()] as [
            string,
            string,
            string,
            string,
            string,
          ],
        }
      : {}),
  });
  const result = config({
    preset: pick(PRESETS),
    ...(maybe() ? { username: pick(["octocat", "1234", "null", "true", "0x1f", "a-b_c"]) } : {}),
    ...(maybe() ? { timezone: pick(["Asia/Tokyo", "UTC", "Etc/GMT+5"]) } : {}),
    ...(maybe() ? { count_private: maybe() } : {}),
    ...(maybe() ? { layout: pick(LAYOUTS) } : {}),
    ...(maybe() ? { width: number(320, 1200) } : {}),
    ...(maybe() ? { order: some(SECTIONS) } : {}),
    ...(maybe() ? { metrics: maybe() ? false : some(METRICS) } : {}),
    ...(maybe()
      ? {
          languages: maybe()
            ? false
            : {
                limit: number(1, 10),
                percentages: maybe(),
                exclude: maybe() ? [] : ["C#", "HTML", "yes", "Ren'Py", "1C Enterprise"],
              },
        }
      : {}),
    ...(maybe() ? { exclude_repositories: ["dotfiles", "2048", "0.1"] } : {}),
    ...(maybe() ? { icons: pick([true, false, "sections", "metrics"] as const) } : {}),
    theme: {
      name: pick(THEMES),
      frame: maybe(),
      radius: number(0, 24),
      font: pick(FONTS),
      dark: colors(),
      light: colors(),
    },
    ...(maybe()
      ? { output: { dark: "my board/dark.svg", light: "it's.svg", phone: maybe() } }
      : {}),
  });
  if (maybe() || (result.metrics === false && result.languages === false)) {
    result.contributions = { period: pick(PERIODS), show: some(CONTRIBUTION_ITEMS) };
  }
  return result;
}
