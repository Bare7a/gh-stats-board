import { describe, expect, setDefaultTimeout, test } from "bun:test";
import { mkdir, stat, symlink } from "node:fs/promises";

import {
  configYaml,
  fullConfigYaml,
  parseConfig,
  parseStats,
  presetConfig,
  readmeSnippet,
  renderBoard,
} from "@gh-stats-board/core";

import packageJson from "../package.json";
import { writeFiles } from "../src/files";
import { Sandbox, TOKEN } from "./sandbox";

// Real processes in folders of their own, so they run at the same time.
setDefaultTimeout(30_000);

const DARK = "assets/gh-stats-board/dark.svg";
const LIGHT = "assets/gh-stats-board/light.svg";
const CONFIG = ".github/gh-stats-board.yml";
const WORKFLOW = ".github/workflows/update-stats.yml";

const fixture = (name: string) =>
  Bun.file(`${import.meta.dir}/../../../fixtures/${name}.json`).text();

async function sampleBoard(name: string) {
  const result = parseStats(await fixture(name));
  if ("problems" in result) throw new Error("The sample is broken");
  return renderBoard(presetConfig("developer"), result.stats);
}

describe.concurrent("the command line", () => {
  test("explains itself", async () => {
    await using sandbox = await Sandbox.create();
    for (const args of [["--help"], ["-h"], ["help"], ["render", "--help"]]) {
      const { code, stdout, stderr } = await sandbox.cli(args);
      expect(code).toBe(0);
      expect(stderr).toBe("");
      for (const command of [
        "init",
        "validate",
        "fetch",
        "render",
        "generate",
        "snippet readme",
        "config",
      ]) {
        expect(stdout).toContain(`\n  ${command} `);
      }
    }
  });

  test("knows its version", async () => {
    await using sandbox = await Sandbox.create();
    expect(await sandbox.cli(["--version"])).toEqual({
      code: 0,
      stdout: `${packageJson.version}\n`,
      stderr: "",
    });
  });

  test.each([
    [[], "Which command? Run gh-stats-board --help to see all of them."],
    [["draw"], 'There\'s no command "draw". Run gh-stats-board --help to see all of them.'],
    [["snippet"], 'There\'s no command "snippet". Run gh-stats-board --help to see all of them.'],
    [["constructor"], 'There\'s no command "constructor".'],
    [["render", "--outdir", "x"], "There's no option --outdir."],
    [["render", "-o", "x"], "There's no option -o."],
    [["render", "--input"], "--input needs a value: --input <path>"],
    [["render", "--input="], "--input needs a value: --input <path>"],
    [["init", "--username", "--force"], "--username needs a value: --username <name>"],
    [["init", "--force=yes"], "--force doesn't take a value."],
    [["render", "--input", "a", "--input", "b"], "--input is there twice."],
    [
      ["generate", "--input", "a"],
      "`generate` doesn't take --input. It takes --config, --username, --out-dir.",
    ],
    [["config", "--config", "nope.yml"], "There's no config at nope.yml."],
  ] as [string[], string][])("%j is a mistake", async (args, message) => {
    await using sandbox = await Sandbox.create();
    const { code, stdout, stderr } = await sandbox.cli(args);
    expect(stderr).toStartWith("Error: ");
    expect(stderr).toContain(message);
    expect(stdout).toBe("");
    expect(code).toBe(2);
    expect(await sandbox.files()).toEqual([]);
  });
});

describe.concurrent("init", () => {
  test("writes a config and a workflow, and prints the snippet", async () => {
    await using sandbox = await Sandbox.create();
    const { code, stdout } = await sandbox.cli(["init", "--username", "octocat"]);
    expect(code).toBe(0);
    expect(await sandbox.files()).toEqual([CONFIG, WORKFLOW]);
    const config = { ...presetConfig("developer"), username: "octocat" };
    expect(await sandbox.read(CONFIG)).toBe(configYaml(config));
    expect(stdout).toBe(readmeSnippet(config));

    const workflow = await sandbox.read(WORKFLOW);
    const [, minute, hour] = /cron: "(\d+) (\d+) \* \* \*"/.exec(workflow) ?? [];
    // Not around the start of an hour.
    expect(Number(minute)).toBeWithin(5, 56);
    expect(Number(hour)).toBeWithin(0, 24);
  });

  test("takes a preset and another place for the config", async () => {
    await using sandbox = await Sandbox.create();
    const { code } = await sandbox.cli(["init", "--preset=minimal", "--config", "stats/board.yml"]);
    expect(code).toBe(0);
    expect(parseConfig(await sandbox.read("stats/board.yml"))).toEqual({
      config: presetConfig("minimal"),
    });
    const workflow = await sandbox.read(WORKFLOW);
    expect(workflow).toContain("      - stats/board.yml\n");
    expect(workflow).toContain("        with:\n          config: stats/board.yml\n");
  });

  test("only replaces files when it's told to", async () => {
    await using sandbox = await Sandbox.create();
    await sandbox.write(WORKFLOW, "mine");
    const refused = await sandbox.cli(["init"]);
    expect(refused.code).toBe(2);
    expect(refused.stderr).toBe(`Error: ${WORKFLOW} is already there. Use --force to replace.\n`);
    expect(await sandbox.files()).toEqual([WORKFLOW]);
    expect(await sandbox.read(WORKFLOW)).toBe("mine");

    expect((await sandbox.cli(["init", "--force"])).code).toBe(0);
    expect(await sandbox.read(WORKFLOW)).toStartWith("name: Update stats board");
  });

  test.each([
    [
      ["--preset", "huge"],
      'There\'s no preset "huge". There are developer, maintainer, contributor, minimal.',
    ],
    [["--username", "not a name"], "It has to be a GitHub username, such as octocat."],
  ])("%j writes nothing", async (args, message) => {
    await using sandbox = await Sandbox.create();
    const { code, stderr } = await sandbox.cli(["init", ...args]);
    expect(code).toBe(2);
    expect(stderr).toContain(message);
    expect(await sandbox.files()).toEqual([]);
  });
});

describe.concurrent("validate", () => {
  const broken = "version: 1\nlayout: wide\ntheme:\n  dark:\n    accent: #58a6ff\n";

  test("says when all is well", async () => {
    await using sandbox = await Sandbox.create();
    await sandbox.write(CONFIG, "version: 1\n");
    expect(await sandbox.cli(["validate"])).toEqual({
      code: 0,
      stdout: "",
      stderr: `${CONFIG} is fine\n`,
    });
  });

  test("lists every problem with its place", async () => {
    await using sandbox = await Sandbox.create();
    await sandbox.write("my.yml", broken);
    const { code, stdout, stderr } = await sandbox.cli(["validate", "--config", "my.yml"]);
    expect(code).toBe(2);
    expect(stdout).toBe("");
    expect(stderr).toBe(`my.yml has 2 problems:
  2:9  \`layout\` is "wide". It has to be default, compact or detailed.
  5:5  \`theme.dark.accent\` is empty. Put the colour in quotes, as in "#58a6ff", because YAML reads # as the start of a comment.
`);
  });

  test("shows them on the file in a pull request", async () => {
    await using sandbox = await Sandbox.create();
    await sandbox.write(CONFIG, "version: 1\nusername: 100%\n");
    const { code, stderr } = await sandbox.cli(["validate"], { GITHUB_ACTIONS: "true" });
    expect(code).toBe(2);
    expect(stderr).toContain(
      `\n::error title=gh-stats-board,file=${CONFIG},line=2,col=11::\`username\` is "100%25". It has to be`,
    );
  });

  test("a config can't give GitHub's log any commands", async () => {
    await using sandbox = await Sandbox.create();
    const config = 'version: 1\n"x\\n::add-mask::a": 1\nlayout: "##[add-mask]b"\npreset: "::c::"\n';
    await sandbox.write(CONFIG, config);
    const { stderr } = await sandbox.cli(["validate"], { GITHUB_ACTIONS: "true" });
    const commands = stderr.split("\n").filter((line) => /^\s*::|##\[/.test(line));
    expect(commands).toHaveLength(3);
    for (const command of commands) expect(command).toStartWith("::error title=gh-stats-board,");
  });

  test("needs a config to look at", async () => {
    await using sandbox = await Sandbox.create();
    const { code, stderr } = await sandbox.cli(["validate"]);
    expect(code).toBe(2);
    expect(stderr).toBe(`Error: There's no config at ${CONFIG}.\n`);
  });
});

describe.concurrent("render", () => {
  test("draws both boards from a stats file, without a network", async () => {
    await using sandbox = await Sandbox.create();
    await sandbox.write("stats.json", await fixture("developer"));
    const { code, stdout, stderr } = await sandbox.cli(["render"], { FAKE_GITHUB: "offline" });
    expect(code).toBe(0);
    expect(stdout).toBe(`${DARK}\n${LIGHT}\n`);
    expect(stderr).toContain("This is sample data, not someone's real stats");
    const board = await sampleBoard("developer");
    expect(await sandbox.read(DARK)).toBe(board.dark);
    expect(await sandbox.read(LIGHT)).toBe(board.light);
  });

  test("leaves files alone when nothing changed", async () => {
    await using sandbox = await Sandbox.create();
    await sandbox.write("numbers.json", await fixture("developer"));
    await sandbox.cli(["render", "--input", "numbers.json"]);
    const before = await stat(`${sandbox.path}/${DARK}`);
    const { stderr } = await sandbox.cli(["render", "--input", "numbers.json"]);
    expect(stderr).toContain("Nothing changed since the last time");
    expect((await stat(`${sandbox.path}/${DARK}`)).mtimeMs).toBe(before.mtimeMs);
  });

  test("follows the config", async () => {
    await using sandbox = await Sandbox.create();
    await sandbox.write("stats.json", await fixture("developer"));
    await sandbox.write(
      CONFIG,
      "version: 1\npreset: minimal\noutput:\n  dark: img/night.svg\n  light: img/day.svg\n",
    );
    const { stdout } = await sandbox.cli(["render"]);
    expect(stdout).toBe("img/night.svg\nimg/day.svg\n");
    expect(await sandbox.read("img/day.svg")).toContain('width="500"');
  });

  test("writes a pair for phones when the config wants one", async () => {
    await using sandbox = await Sandbox.create();
    await sandbox.write("stats.json", await fixture("developer"));
    await sandbox.write(CONFIG, "version: 1\noutput:\n  phone: true\n");
    const { stdout } = await sandbox.cli(["render"]);
    const phones = [DARK, LIGHT].map((path) => path.replace(".svg", "-phone.svg"));
    expect(stdout.trim().split("\n")).toEqual([DARK, LIGHT, ...phones]);
    for (const path of phones) expect(await sandbox.read(path)).toContain('width="320"');
  });

  test("--out-dir can lead anywhere", async () => {
    await using sandbox = await Sandbox.create();
    await sandbox.write("stats.json", await fixture("new-account"));
    const { code, stdout } = await sandbox.cli(["render", "--out-dir", "../elsewhere"]);
    expect(code).toBe(0);
    expect(stdout.split("\n")[0]).toEndWith(`/elsewhere/${DARK}`);
    expect(await Bun.file(sandbox.outside(`elsewhere/${DARK}`)).exists()).toBeTrue();
    expect(await sandbox.files()).toEqual(["stats.json"]);
  });

  test("nothing else can, not even through a link", async () => {
    await using sandbox = await Sandbox.create();
    await sandbox.write("stats.json", await fixture("new-account"));
    await mkdir(sandbox.outside("target"));
    await symlink(sandbox.outside("target"), `${sandbox.path}/assets`, "junction");
    const { code, stderr } = await sandbox.cli(["render"]);
    expect(code).toBe(2);
    expect(stderr).toContain(`Error: ${DARK} is outside of this folder.`);
    expect(await Bun.file(sandbox.outside("target/gh-stats-board/dark.svg")).exists()).toBeFalse();
  });

  test("a failure never leaves one new board and one old", async () => {
    await using sandbox = await Sandbox.create();
    await sandbox.write("a.svg", "old");
    // Twice the same file, so the second one fails after the first is in place.
    const files = ["new", "newer"].map((content) => ({ path: "a.svg", content }));
    await expect(writeFiles(sandbox.path, files)).rejects.toThrow();
    expect(await sandbox.read("a.svg")).toBe("old");
    expect(await sandbox.files()).toEqual(["a.svg"]);
  });

  test.each([
    [["render"], `There's a folder where ${LIGHT} should go.`],
    [["render", "--out-dir", "stats.json"], "There's a file where stats.json needs a folder."],
    [["init", "--config", "assets"], "There's a folder where assets should go."],
    [
      ["init", "--config", "stats.json/a.yml"],
      "There's a file where stats.json/a.yml needs a folder.",
    ],
  ])("%j changes nothing when something is in the way", async (args, message) => {
    await using sandbox = await Sandbox.create();
    await sandbox.write("stats.json", await fixture("developer"));
    await sandbox.write(DARK, "the old dark board");
    await sandbox.write(`${LIGHT}/in-the-way.txt`, "");
    const before = await sandbox.files();
    const { code, stdout, stderr } = await sandbox.cli(args);
    expect({ code, stdout }).toEqual({ code: 2, stdout: "" });
    expect(stderr).toContain(`Error: ${message}`);
    expect(await sandbox.files()).toEqual(before);
    expect(await sandbox.read(DARK)).toBe("the old dark board");
  });

  test("a folder's name may start with two dots", async () => {
    await using sandbox = await Sandbox.create();
    await sandbox.write("stats.json", await fixture("new-account"));
    await sandbox.write(CONFIG, "version: 1\noutput:\n  dark: ..boards/dark.svg\n");
    const { stdout } = await sandbox.cli(["render"]);
    expect(stdout).toBe(`..boards/dark.svg\n${LIGHT}\n`);
  });

  test.each([
    [
      "no stats file",
      undefined,
      "There's no stats file at stats.json. Make one with `gh-stats-board fetch`.",
    ],
    ["something else", "version: 1", "This isn't a stats file: it isn't valid JSON."],
    ["a broken stats file", '{"version":1,"source":"github"}', "`counts` is missing."],
  ])("%s is a problem with the input", async (_, content, message) => {
    await using sandbox = await Sandbox.create();
    if (content !== undefined) await sandbox.write("stats.json", content);
    const { code, stderr } = await sandbox.cli(["render"]);
    expect(code).toBe(2);
    expect(stderr).toContain(message);
    expect(await sandbox.files()).toEqual(content === undefined ? [] : ["stats.json"]);
  });

  test("a stats file that lacks something the config shows isn't drawn", async () => {
    await using sandbox = await Sandbox.create();
    const { history: _, ...rest } = JSON.parse(await fixture("developer")) as Record<
      string,
      unknown
    >;
    await sandbox.write("stats.json", JSON.stringify(rest));
    const { code, stderr } = await sandbox.cli(["render"]);
    expect(code).toBe(2);
    expect(stderr).toContain(
      "Error: The stats file is missing the full history, for streaks, commits.",
    );
    expect(await sandbox.files()).toEqual(["stats.json"]);
  });
});

describe.concurrent("fetch and generate", () => {
  const github = (scenario: string) => ({ FAKE_GITHUB: scenario, GITHUB_TOKEN: TOKEN });

  test.each(["developer", "maintainer", "new-account"])(
    "fetch saves %s's numbers",
    async (name) => {
      await using sandbox = await Sandbox.create();
      const args = ["fetch", "--username", "someone", "--output", "data/mine.json"];
      const { code, stdout } = await sandbox.cli(args, github(name));
      expect(code).toBe(0);
      expect(stdout).toBe("data/mine.json\n");
      expect(JSON.parse(await sandbox.read("data/mine.json"))).toEqual({
        ...(JSON.parse(await fixture(name)) as object),
        source: "github",
        fetchedAt: "2026-12-29T04:37:00.000Z",
      });
    },
  );

  test("fetch only saves inside the folder", async () => {
    await using sandbox = await Sandbox.create();
    const args = ["fetch", "--username", "a", "--output", "../stats.json"];
    const { code, stderr } = await sandbox.cli(args, github("new-account"));
    expect(code).toBe(2);
    expect(stderr).toContain("../stats.json is outside of this folder.");
  });

  test("private work is only counted when the config wants it", async () => {
    await using sandbox = await Sandbox.create();
    const own = { ...github("developer"), FAKE_GITHUB_PERMISSIONS: "read:user, repo" };
    await sandbox.write(CONFIG, "version: 1\nusername: someone\ncount_private: true\n");
    const refused = await sandbox.cli(["fetch"], github("developer"));
    expect(refused.code).toBe(3);
    expect(refused.stderr).toContain("Error: Counting private work takes sample-developer's own");
    expect(await sandbox.files()).toEqual([CONFIG]);

    const fetched = await sandbox.cli(["fetch"], own);
    expect({ code: fetched.code, stdout: fetched.stdout }).toEqual({
      code: 0,
      stdout: "stats.json\n",
    });
    expect(fetched.stderr).toEndWith(
      "This file names your private repos, so don't commit or share it\n",
    );
    expect(JSON.parse(await sandbox.read("stats.json"))).toMatchObject({ private: "everything" });
    expect((await sandbox.cli(["render"])).code).toBe(0);

    // It can't end up on a public board by mistake.
    await sandbox.write(CONFIG, "version: 1\nusername: someone\n");
    const { code, stderr } = await sandbox.cli(["render"]);
    expect(code).toBe(2);
    expect(stderr).toContain(
      "Error: The stats file counts private work, and `count_private` is off.",
    );
  });

  test("generate draws what fetch and render would", async () => {
    await using sandbox = await Sandbox.create();
    await sandbox.write(CONFIG, "version: 1\nusername: someone\n");
    const { code, stdout, stderr } = await sandbox.cli(["generate"], github("developer"));
    expect(code).toBe(0);
    expect(stdout).toBe(`${DARK}\n${LIGHT}\n`);
    expect(stderr).toBe(`Fetched the profile of sample-developer
Fetched 27 repositories
Fetched contributions for 2017 to 2026
Drew the board for sample-developer, 2 files
`);
    const board = await sampleBoard("developer");
    expect(await sandbox.read(DARK)).toBe(board.dark);
    expect(await sandbox.read(LIGHT)).toBe(board.light);
  });

  test("GH_TOKEN works too, and --username beats the config", async () => {
    await using sandbox = await Sandbox.create();
    await sandbox.write(CONFIG, "version: 1\nusername: from-the-config\n");
    const variables = { FAKE_GITHUB: "new-account", GH_TOKEN: TOKEN, FAKE_GITHUB_ECHO: "1" };
    const first = await sandbox.cli(["generate"], variables);
    expect(first.stderr).toContain("Fetched the profile of from-the-config\n");
    const second = await sandbox.cli(["generate", "--username", "from-the-command"], variables);
    expect(second.stderr).toContain("Fetched the profile of from-the-command\n");
  });

  test("only asks for what the config shows", async () => {
    await using sandbox = await Sandbox.create();
    await sandbox.write(
      CONFIG,
      "version: 1\ncontributions: false\nlanguages: false\nmetrics: [followers]\n",
    );
    const log = sandbox.outside("requests.log");
    await sandbox.cli(["generate", "--username", "a"], {
      ...github("developer"),
      FAKE_GITHUB_LOG: log,
    });
    expect((await Bun.file(log).text()).trim().split("\n")).toHaveLength(1);
  });

  test("generate needs to know whose stats to draw", async () => {
    await using sandbox = await Sandbox.create();
    const { code, stderr } = await sandbox.cli(["generate"], github("developer"));
    expect(code).toBe(2);
    expect(stderr).toContain(
      "Error: Whose stats? Set `username` in the config, or pass --username.",
    );
  });

  test.each([
    ["bad-token", "GitHub refused the token."],
    [
      "rate-limit",
      "GitHub's rate limit for this token is used up. It resets at 2026-12-29 04:38 UTC, in 2 minutes.",
    ],
    [
      "unknown-user",
      "There's no GitHub user called \"someone\". Organisation accounts aren't supported.",
    ],
    ["partial", "GitHub couldn't answer: Too heavy"],
  ])("%s ends with 3 and leaves the old board in place", async (scenario, message) => {
    await using sandbox = await Sandbox.create();
    await sandbox.write(DARK, "old dark");
    await sandbox.write(LIGHT, "old light");
    const { code, stdout, stderr } = await sandbox.cli(["generate", "--username", "someone"], {
      ...github(scenario),
      GITHUB_ACTIONS: "true",
    });
    expect(code).toBe(3);
    expect(stdout).toBe("");
    expect(stderr).toContain(`Error: ${message}`);
    expect(stderr).toContain("\n::error title=gh-stats-board::");
    expect(await sandbox.read(DARK)).toBe("old dark");
    expect(await sandbox.read(LIGHT)).toBe("old light");
  });

  test("no token ends with 3", async () => {
    await using sandbox = await Sandbox.create();
    const { code, stderr } = await sandbox.cli(["generate", "--username", "a"], {
      GITHUB_TOKEN: "",
    });
    expect(code).toBe(3);
    expect(stderr).toContain("Error: GitHub needs a token. Set GITHUB_TOKEN or GH_TOKEN.");
  });

  test("anything unexpected ends with 1", async () => {
    await using sandbox = await Sandbox.create();
    const { code, stderr } = await sandbox.cli(["generate", "--username", "a"], github("crash"));
    expect(code).toBe(1);
    expect(stderr).toContain("Unexpected error: TypeError");
  });
});

describe.concurrent("printing", () => {
  test("config prints everything the config leaves out", async () => {
    await using sandbox = await Sandbox.create();
    await sandbox.write(CONFIG, "version: 1\npreset: minimal\n");
    const { code, stdout, stderr } = await sandbox.cli(["config"]);
    expect({ code, stderr }).toEqual({ code: 0, stderr: "" });
    expect(stdout).toBe(fullConfigYaml(presetConfig("minimal")));
  });

  test("without a config, that's the developer preset", async () => {
    await using sandbox = await Sandbox.create();
    const { code, stdout, stderr } = await sandbox.cli(["config"]);
    expect(code).toBe(0);
    expect(stdout).toBe(fullConfigYaml(presetConfig("developer")));
    expect(stderr).toBe(`There's no config at ${CONFIG}, so this uses the developer preset.\n`);
  });

  test("snippet readme and snippet workflow only print the snippet", async () => {
    await using sandbox = await Sandbox.create();
    await sandbox.write(CONFIG, "version: 1\nusername: octocat\n");
    const readme = await sandbox.cli(["snippet", "readme"]);
    expect(readme.stdout).toBe(
      readmeSnippet({ ...presetConfig("developer"), username: "octocat" }),
    );
    const workflow = await sandbox.cli(["snippet", "workflow"]);
    expect(workflow.stdout).toStartWith("name: Update stats board\n");
    expect(workflow.stdout).not.toContain("with:");
    await sandbox.write(CONFIG, "version: 1\ncount_private: true\n");
    expect((await sandbox.cli(["snippet", "workflow"])).stdout).toEndWith(
      "        with:\n          token: ${{ secrets.GH_STATS_TOKEN }}\n",
    );
    expect(await sandbox.files()).toEqual([CONFIG]);
  });
});
