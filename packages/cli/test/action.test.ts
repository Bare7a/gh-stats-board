import { afterAll, describe, expect, setDefaultTimeout, test } from "bun:test";
import { chmod, cp } from "node:fs/promises";

import { execute, type Result, Sandbox, TOKEN } from "./sandbox";

// Dozens of git processes per test are slow on Windows.
setDefaultTimeout(60_000);

const DARK = "assets/gh-stats-board/dark.svg";
const LIGHT = "assets/gh-stats-board/light.svg";
const CONFIG = ".github/gh-stats-board.yml";
const BOT = "github-actions[bot] <41898282+github-actions[bot]@users.noreply.github.com>";

/** No settings from this machine. */
const GIT_VARIABLES = {
  GIT_CONFIG_NOSYSTEM: "1",
  GIT_CONFIG_GLOBAL: `${import.meta.dir}/no-git-settings`,
  GIT_TERMINAL_PROMPT: "0",
};

async function git(cwd: string, ...args: string[]): Promise<string> {
  const command = [
    "git",
    "-c",
    "user.name=Someone",
    "-c",
    "user.email=someone@example.com",
    ...args,
  ];
  const { code, stdout, stderr } = await execute(command, cwd, GIT_VARIABLES);
  if (code !== 0) throw new Error(`git ${args.join(" ")}: ${stderr}`);
  return stdout.trim();
}

const DEFAULT_CONFIG = "version: 1\nusername: someone\n";

afterAll(() => Profile.removeTemplate());

/** Runs what action.yml runs. */
function runAction(sandbox: Sandbox, variables: Record<string, string>): Promise<Result> {
  return sandbox.run(["src/action.ts"], {
    ...GIT_VARIABLES,
    FAKE_GITHUB: "developer",
    GITHUB_TOKEN: TOKEN,
    GITHUB_ACTIONS: "true",
    GITHUB_REPOSITORY_OWNER: "the-owner",
    INPUT_CONFIG: "",
    INPUT_USERNAME: "",
    INPUT_COMMIT: "true",
    INPUT_COMMIT_MESSAGE: "Update stats board",
    ...variables,
  });
}

/** A profile repo on "GitHub", and a checkout of it. */
class Profile implements AsyncDisposable {
  readonly sandbox: Sandbox;
  readonly remote: string;

  private constructor(sandbox: Sandbox) {
    this.sandbox = sandbox;
    this.remote = sandbox.outside("remote.git");
  }

  /** Like `fetch-depth: 0`. */
  async checkOutEverything(): Promise<void> {
    await git(this.sandbox.path, "fetch", "--quiet", "--unshallow", "--tags");
  }

  static async create(config = DEFAULT_CONFIG): Promise<Profile> {
    const profile = new Profile(await Sandbox.create());
    if (config === DEFAULT_CONFIG) {
      // Git is slow on Windows, so most tests copy a ready one.
      await profile.copyFrom(await (Profile.#template ??= Profile.#prepare(DEFAULT_CONFIG)));
    } else {
      await profile.#setUp(config);
    }
    return profile;
  }

  static #template: Promise<Profile> | undefined;

  static async #prepare(config: string): Promise<Profile> {
    const profile = new Profile(await Sandbox.create());
    await profile.#setUp(config);
    return profile;
  }

  static async removeTemplate(): Promise<void> {
    await (await Profile.#template)?.[Symbol.asyncDispose]();
  }

  async #setUp(config: string): Promise<void> {
    const { path } = this.sandbox;
    await git(path, "init", "--quiet", "--bare", "--initial-branch=main", this.remote);
    await this.pushFromElsewhere({ "README.md": "# Hello\n", [CONFIG]: config });
    // Only the last commit, like actions/checkout. That takes a real URL.
    await git(path, "clone", "--quiet", "--depth=1", Bun.pathToFileURL(this.remote).href, ".");
  }

  private async copyFrom(template: Profile): Promise<void> {
    await cp(template.remote, this.remote, { recursive: true });
    await cp(template.sandbox.path, this.sandbox.path, { recursive: true });
    const settings = await this.sandbox.read(".git/config");
    const [before, after] = [template, this].map(({ remote }) => Bun.pathToFileURL(remote).href);
    await this.sandbox.write(".git/config", settings.replace(before ?? "", after ?? ""));
  }

  async [Symbol.asyncDispose](): Promise<void> {
    await this.sandbox[Symbol.asyncDispose]();
  }

  /** Someone else's commit. */
  async pushFromElsewhere(files: Record<string, string>): Promise<void> {
    await this.elsewhere(async (folder) => {
      for (const [path, content] of Object.entries(files))
        await Bun.write(`${folder}/${path}`, content);
      await git(folder, "add", "--all");
      await git(folder, "commit", "--quiet", "--message", "Someone else's work");
      await git(folder, "push", "--quiet", "origin", "HEAD:refs/heads/main");
    });
  }

  /** Other work in someone else's clone. */
  async elsewhere(work: (folder: string) => Promise<void>): Promise<void> {
    const folder = this.sandbox.outside(`other-${Bun.randomUUIDv7()}`);
    await git(this.sandbox.path, "clone", "--quiet", this.remote, folder);
    await work(folder);
  }

  async update(variables: Record<string, string> = {}): Promise<Result & { changed: string }> {
    const outputs = this.sandbox.outside(`outputs-${Bun.randomUUIDv7()}`);
    const result = await runAction(this.sandbox, { GITHUB_OUTPUT: outputs, ...variables });
    const file = Bun.file(outputs);
    return { ...result, changed: (await file.exists()) ? await file.text() : "" };
  }

  /** What's on GitHub, newest first. */
  async log(): Promise<string[]> {
    return (await git(this.remote, "log", "--format=%s", "main")).split("\n");
  }

  async onGitHub(path: string): Promise<string> {
    return git(this.remote, "show", `main:${path}`);
  }

  async hook(repo: "remote" | "checkout", name: string, script: string): Promise<void> {
    const folder = repo === "remote" ? this.remote : `${this.sandbox.path}/.git`;
    await Bun.write(`${folder}/hooks/${name}`, `#!/bin/sh\n${script}\n`);
    await chmod(`${folder}/hooks/${name}`, 0o755);
  }
}

describe.concurrent("the Action", () => {
  test("commits the first board as GitHub's bot, and pushes it", async () => {
    await using profile = await Profile.create();
    const { code, stdout, stderr, changed } = await profile.update();
    expect(stderr).toEndWith("Committed the new board to main\n");
    expect({ code, stdout, changed }).toEqual({ code: 0, stdout: "", changed: "changed=true\n" });
    expect(await profile.log()).toEqual(["Update stats board", "Someone else's work"]);
    const [author, committer, ...files] = (
      await git(profile.remote, "show", "--name-only", "--format=%an <%ae>%n%cn <%ce>%n", "main")
    )
      .split("\n")
      .filter((line) => line !== "");
    expect([author, committer]).toEqual([BOT, BOT]);
    expect(files).toEqual([DARK, LIGHT]);
    expect(await profile.onGitHub(DARK)).toStartWith("<svg ");
  });

  test("the commit is the bot's and the token stays out of git, whatever the job sets", async () => {
    await using profile = await Profile.create();
    await profile.hook("checkout", "pre-push", "env > ../seen-by-the-hook");
    const { code } = await profile.update({
      GIT_AUTHOR_NAME: "Someone",
      GIT_AUTHOR_EMAIL: "someone@example.com",
      GIT_COMMITTER_NAME: "Someone",
      GIT_COMMITTER_EMAIL: "someone@example.com",
    });
    expect(code).toBe(0);
    const people = await git(profile.remote, "log", "-1", "--format=%an <%ae>|%cn <%ce>", "main");
    expect(people).toBe(`${BOT}|${BOT}`);
    const seen = await Bun.file(profile.sandbox.outside("seen-by-the-hook")).text();
    expect(seen).toContain("GITHUB_ACTIONS=true");
    expect(seen).not.toContain(TOKEN);
  });

  test("commits nothing when there's nothing new", async () => {
    await using profile = await Profile.create();
    await profile.update();
    const { code, stderr, changed } = await profile.update();
    expect(code).toBe(0);
    expect(stderr).toEndWith("Nothing changed since the last time\nThere's nothing to commit\n");
    expect(changed).toBe("changed=false\n");
    expect(await profile.log()).toHaveLength(2);
  });

  test("keeps its hands off everything else in the repo", async () => {
    await using profile = await Profile.create();
    await profile.sandbox.write("staged.txt", "from an earlier step");
    await git(profile.sandbox.path, "add", "staged.txt");
    await profile.sandbox.write("README.md", "changed, but not staged");
    await profile.sandbox.write("new.txt", "not even known to git");
    const { code } = await profile.update();
    expect(code).toBe(0);
    const files = await git(profile.remote, "show", "--name-only", "--format=", "main");
    expect(files.split("\n")).toEqual([DARK, LIGHT]);
    const status = await git(profile.sandbox.path, "status", "--short");
    expect(status.split("\n").map((line) => line.trim())).toEqual([
      "M README.md",
      "A  staged.txt",
      "?? new.txt",
    ]);
  });

  test("commits boards even if a .gitignore covers them", async () => {
    await using profile = await Profile.create();
    await profile.sandbox.write(".gitignore", "*.svg\n");
    const { code, changed } = await profile.update();
    expect({ code, changed }).toEqual({ code: 0, changed: "changed=true\n" });
    expect(await profile.onGitHub(LIGHT)).toStartWith("<svg ");
  });

  test("commits the phone boards too", async () => {
    await using profile = await Profile.create("version: 1\noutput:\n  phone: true\n");
    expect((await profile.update()).code).toBe(0);
    const files = await git(profile.remote, "show", "--name-only", "--format=", "main");
    expect(files.split("\n")).toEqual([
      "assets/gh-stats-board/dark-phone.svg",
      DARK,
      "assets/gh-stats-board/light-phone.svg",
      LIGHT,
    ]);
  });

  test("commit: false writes the files and leaves the rest to you", async () => {
    await using profile = await Profile.create();
    const first = await profile.update({ INPUT_COMMIT: "false" });
    expect(first).toMatchObject({ code: 0, changed: "changed=true\n" });
    expect(await profile.sandbox.files()).toContain(DARK);
    expect(await profile.log()).toEqual(["Someone else's work"]);
    const second = await profile.update({ INPUT_COMMIT: "false" });
    expect(second).toMatchObject({ code: 0, changed: "changed=false\n" });
  });

  test("uses the commit message it's given, whatever is in it", async () => {
    await using profile = await Profile.create();
    const message = 'New "board" $(exit 1) `exit 1`; --amend';
    await profile.update({ INPUT_COMMIT_MESSAGE: message });
    expect((await profile.log())[0]).toBe(message);
  });
});

describe.concurrent("when someone else pushes first", () => {
  test("the board goes on top of their work", async () => {
    await using profile = await Profile.create();
    await profile.pushFromElsewhere({ "README.md": "# Hello again\n" });
    await profile.pushFromElsewhere({ "other.txt": "more\n" });
    const { code, stderr, changed } = await profile.update();
    expect(stderr).toContain("Someone else pushed to main first. Trying again on top of that\n");
    expect({ code, changed }).toEqual({ code: 0, changed: "changed=true\n" });
    expect(await profile.log()).toEqual([
      "Update stats board",
      "Someone else's work",
      "Someone else's work",
      "Someone else's work",
    ]);
    expect(await profile.onGitHub("README.md")).toBe("# Hello again");
    expect(await git(profile.remote, "log", "-1", "--format=%cn <%ce>", "main")).toBe(BOT);
  });

  test("the newer board wins if they changed it too", async () => {
    await using profile = await Profile.create();
    await profile.update();
    // An old board in the checkout, and another one pushed meanwhile.
    await git(profile.sandbox.path, "reset", "--quiet", "--hard", "HEAD");
    await profile.pushFromElsewhere({
      [DARK]: "<svg>theirs</svg>\n",
      [LIGHT]: "<svg>theirs</svg>\n",
    });
    const { code } = await profile.update({ FAKE_GITHUB: "maintainer" });
    expect(code).toBe(0);
    expect(await profile.onGitHub(DARK)).toContain("GitHub stats for sample-maintainer");
    expect(await profile.log()).toHaveLength(4);
  });

  test("other changes in the checkout don't get in the way, or in the commit", async () => {
    await using profile = await Profile.create();
    await profile.update();
    // They clear out the old boards.
    await profile.elsewhere(async (folder) => {
      await git(folder, "rm", "--quiet", "-r", "assets");
      await git(folder, "commit", "--quiet", "--message", "Tidy up");
      await git(folder, "push", "--quiet", "origin", "HEAD:refs/heads/main");
    });
    await profile.sandbox.write("staged.txt", "from an earlier step");
    await git(profile.sandbox.path, "add", "staged.txt");
    await profile.sandbox.write("README.md", "changed, but not staged");
    const { code } = await profile.update({ FAKE_GITHUB: "maintainer" });
    expect(code).toBe(0);
    expect((await profile.log()).slice(0, 2)).toEqual(["Update stats board", "Tidy up"]);
    const files = await git(profile.remote, "show", "--name-only", "--format=", "main");
    expect(files.split("\n")).toEqual([DARK, LIGHT]);
    const status = await git(profile.sandbox.path, "status", "--short");
    expect(status.split("\n").map((line) => line.trim())).toEqual(["M README.md", "A  staged.txt"]);
  });

  test("there's nothing left to do if they pushed the very same board", async () => {
    await using profile = await Profile.create();
    const { path } = profile.sandbox;
    const old = await git(path, "rev-parse", "HEAD");
    await profile.update();
    await git(path, "reset", "--quiet", "--hard", old);
    await git(path, "update-ref", "refs/remotes/origin/main", old);
    const { code, stderr, changed } = await profile.update();
    expect(stderr).toEndWith("There's nothing to commit\n");
    expect({ code, changed }).toEqual({ code: 0, changed: "changed=false\n" });
    expect(await profile.log()).toHaveLength(2);
  });

  // Runs before each push, so ours is always too late.
  const pushMeanwhile = (times: number) => `
count=$(cat .git/races 2>/dev/null || echo 0)
[ "$count" -ge ${times} ] && exit 0
echo $((count + 1)) > .git/races
unset GIT_DIR GIT_INDEX_FILE GIT_WORK_TREE GIT_PREFIX
cd "$(git rev-parse --show-toplevel)/../racer" || exit 1
git pull --quiet origin main
echo "$count" >> race.txt
git add race.txt
git -c user.name=Racer -c user.email=racer@example.com commit --quiet --message "Race $count"
git push --quiet origin HEAD:refs/heads/main
exit 0`;

  test("it tries again up to 3 times", async () => {
    await using profile = await Profile.create();
    await git(
      profile.sandbox.path,
      "clone",
      "--quiet",
      profile.remote,
      profile.sandbox.outside("racer"),
    );
    await profile.hook("checkout", "pre-push", pushMeanwhile(3));
    const { code, stderr } = await profile.update();
    expect(stderr.match(/Trying again/g)).toHaveLength(3);
    expect(code).toBe(0);
    expect(await profile.log()).toEqual([
      "Update stats board",
      "Race 2",
      "Race 1",
      "Race 0",
      "Someone else's work",
    ]);
  });

  test("then it gives up, without ever forcing", async () => {
    await using profile = await Profile.create();
    await git(
      profile.sandbox.path,
      "clone",
      "--quiet",
      profile.remote,
      profile.sandbox.outside("racer"),
    );
    await profile.hook("checkout", "pre-push", pushMeanwhile(99));
    const { code, stderr, changed } = await profile.update();
    expect(code).toBe(2);
    expect(changed).toBe("");
    expect(stderr).toContain("Error: main kept changing, so the push failed 4 times.");
    expect(await profile.log()).toEqual([
      "Race 3",
      "Race 2",
      "Race 1",
      "Race 0",
      "Someone else's work",
    ]);
  });
});

describe.concurrent("when the history changes during a run", () => {
  test("a commit that was replaced doesn't come back", async () => {
    await using profile = await Profile.create();
    await profile.pushFromElsewhere({ "notes.txt": "a password\n", "README.md": "# Tpyo\n" });
    await git(profile.sandbox.path, "pull", "--quiet");
    await profile.elsewhere(async (folder) => {
      await git(folder, "rm", "--quiet", "notes.txt");
      await Bun.write(`${folder}/README.md`, "# Typo\n");
      await git(folder, "commit", "--quiet", "--all", "--amend", "--message", "Amended");
      await git(folder, "push", "--quiet", "--force", "origin", "HEAD:refs/heads/main");
    });
    const { code, changed } = await profile.update();
    expect({ code, changed }).toEqual({ code: 0, changed: "changed=true\n" });
    expect(await profile.log()).toEqual(["Update stats board", "Amended", "Someone else's work"]);
    expect(await profile.onGitHub("README.md")).toBe("# Typo");
    expect(await git(profile.remote, "ls-tree", "-r", "--name-only", "main")).not.toContain(
      "notes.txt",
    );
  });

  test("neither does one that was dropped, even though git would take it for a normal push", async () => {
    await using profile = await Profile.create();
    await profile.pushFromElsewhere({ "notes.txt": "a password\n" });
    await git(profile.sandbox.path, "pull", "--quiet");
    await profile.checkOutEverything();
    await profile.elsewhere(async (folder) => {
      await git(folder, "push", "--quiet", "--force", "origin", "HEAD~1:refs/heads/main");
    });
    expect((await profile.update()).code).toBe(0);
    expect(await profile.log()).toEqual(["Update stats board", "Someone else's work"]);
  });

  test("a branch that's gone stays gone", async () => {
    await using profile = await Profile.create();
    await git(profile.remote, "update-ref", "-d", "refs/heads/main");
    const { code, stderr } = await profile.update();
    expect(code).toBe(2);
    expect(stderr).toContain("couldn't find remote ref refs/heads/main");
    expect(await git(profile.remote, "for-each-ref")).toBe("");
  });

  test("an earlier step that went back in time can't take anything away", async () => {
    await using profile = await Profile.create();
    await profile.pushFromElsewhere({ "other.txt": "more\n" });
    await git(profile.sandbox.path, "pull", "--quiet");
    await profile.checkOutEverything();
    await git(profile.sandbox.path, "reset", "--quiet", "--hard", "HEAD~1");
    expect((await profile.update()).code).toBe(0);
    expect(await profile.log()).toEqual([
      "Update stats board",
      "Someone else's work",
      "Someone else's work",
    ]);
    expect(await profile.onGitHub("other.txt")).toBe("more");
  });
});

describe.concurrent("in an unusual checkout", () => {
  test("a tag named like the branch isn't mistaken for it", async () => {
    await using profile = await Profile.create();
    await git(profile.remote, "tag", "main", "main");
    await profile.checkOutEverything();
    await profile.pushFromElsewhere({ "other.txt": "more\n" });
    const { code, stderr } = await profile.update();
    expect(stderr).toEndWith("Committed the new board to main\n");
    expect(code).toBe(0);
    const refs = await git(profile.remote, "for-each-ref", "--format=%(refname)");
    expect(refs.split("\n")).toEqual(["refs/heads/main", "refs/tags/main"]);
    const log = await git(profile.remote, "log", "--format=%s", "refs/heads/main");
    expect(log.split("\n")).toEqual([
      "Update stats board",
      "Someone else's work",
      "Someone else's work",
    ]);
  });

  test("a sparse one that leaves out the boards' folder gets them anyway", async () => {
    await using profile = await Profile.create();
    await profile.update();
    await git(profile.sandbox.path, "sparse-checkout", "set", ".github");
    expect(await profile.sandbox.files()).not.toContain(DARK);
    const { code, changed } = await profile.update({ FAKE_GITHUB: "maintainer" });
    expect({ code, changed }).toEqual({ code: 0, changed: "changed=true\n" });
    expect(await profile.onGitHub(DARK)).toContain("GitHub stats for sample-maintainer");
    expect(await git(profile.remote, "ls-tree", "--name-only", "main")).toBe(
      [".github", "README.md", "assets"].join("\n"),
    );
  });

  test("work of earlier steps stays, and commits of theirs go along", async () => {
    await using profile = await Profile.create();
    const { path } = profile.sandbox;
    await profile.sandbox.write("first.txt", "committed");
    await git(path, "add", "first.txt");
    await git(path, "commit", "--quiet", "--message", "An earlier step");
    await profile.sandbox.write("README.md", "changed, but not staged");
    expect((await profile.update()).code).toBe(0);
    expect(await profile.log()).toEqual([
      "Update stats board",
      "An earlier step",
      "Someone else's work",
    ]);
    // Also for commands that don't look at the files again.
    expect(await git(path, "diff-index", "--name-only", "HEAD")).toBe("README.md");
    expect(await git(path, "status", "--short", "--branch")).toBe(
      "## main...origin/main\n M README.md",
    );
  });
});

describe.concurrent("when it can't work", () => {
  test("a refused push says what the workflow needs", async () => {
    await using profile = await Profile.create();
    await profile.hook("remote", "pre-receive", 'echo "Permission denied to bot" >&2; exit 1');
    const { code, stderr, changed } = await profile.update();
    expect(code).toBe(2);
    expect(changed).toBe("");
    expect(stderr).toContain(
      "Error: The push was refused. The workflow needs `permissions: contents: write`, and main has to accept pushes from workflows.",
    );
    expect(stderr).toContain("Permission denied to bot");
    expect(stderr).not.toContain("Trying again");
  });

  test("a run that isn't on a branch stops before it asks GitHub for anything", async () => {
    await using profile = await Profile.create();
    await git(profile.sandbox.path, "checkout", "--quiet", "--detach");
    const log = profile.sandbox.outside("requests.log");
    const { code, stderr } = await profile.update({ FAKE_GITHUB_LOG: log });
    expect(code).toBe(2);
    expect(stderr).toContain("Error: This run isn't on a branch, so there's nowhere to push to.");
    expect(await Bun.file(log).exists()).toBeFalse();

    const without = await profile.update({ INPUT_COMMIT: "false" });
    expect(without.code).toBe(0);
  });

  test("so does one without a checkout", async () => {
    await using sandbox = await Sandbox.create();
    const variables = { ...GIT_VARIABLES, FAKE_GITHUB: "developer", GITHUB_TOKEN: TOKEN };
    const { code, stderr } = await sandbox.run(["src/action.ts"], {
      ...variables,
      GIT_CEILING_DIRECTORIES: sandbox.outside(""),
    });
    expect(code).toBe(2);
    expect(stderr).toContain(
      "Error: This isn't a git repo. Run actions/checkout before this action.",
    );
  });

  test("a board behind a link has to go somewhere else", async () => {
    await using profile = await Profile.create();
    const { path } = profile.sandbox;
    // In git only: Windows doesn't let everyone make links.
    await profile.sandbox.write("target.txt", "real");
    const id = await git(path, "hash-object", "-w", "target.txt");
    await git(path, "update-index", "--add", "--cacheinfo", `120000,${id},assets`);
    await git(path, "commit", "--quiet", "--message", "Add a link");
    const { code, stderr } = await profile.update();
    expect(code).toBe(2);
    expect(stderr).toContain(
      "Error: Git can't add the boards. If a folder in their path is a link, or a file in the repo, change `output` in the config.",
    );
    expect(await profile.log()).toEqual(["Someone else's work"]);
  });

  test("other reasons why git won't work here are git's to explain", async () => {
    await using profile = await Profile.create();
    // As in a container, where another user owns the files.
    const { code, stderr } = await profile.update({ GIT_TEST_ASSUME_DIFFERENT_OWNER: "1" });
    expect(code).toBe(2);
    expect(stderr).toContain("detected dubious ownership in repository");
    expect(stderr).not.toContain("This isn't a git repo");
  });

  test("a problem with the config shows up on the file, and nothing is committed", async () => {
    await using profile = await Profile.create("version: 1\nwidth: 5\n");
    const { code, stderr } = await profile.update();
    expect(code).toBe(2);
    expect(stderr).toContain(
      `::error title=gh-stats-board,file=${CONFIG},line=2,col=8::\`width\` is 5. It has to be a whole number from 320 to 1200.`,
    );
    expect(await profile.log()).toHaveLength(1);
  });

  test("a problem with GitHub leaves the old board in place", async () => {
    await using profile = await Profile.create();
    await profile.update();
    const before = await profile.onGitHub(DARK);
    const { code, stderr } = await profile.update({ FAKE_GITHUB: "bad-token" });
    expect(code).toBe(3);
    expect(stderr).toContain("::error title=gh-stats-board::GitHub refused the token.");
    expect(await profile.onGitHub(DARK)).toBe(before);
  });

  test("a config that was named has to exist, and commit has to be true or false", async () => {
    await using profile = await Profile.create();
    const missing = await profile.update({ INPUT_CONFIG: "stats.yml" });
    expect(missing.code).toBe(2);
    expect(missing.stderr).toContain("Error: There's no config at stats.yml.");
    const odd = await profile.update({ INPUT_COMMIT: "yes" });
    expect(odd.code).toBe(2);
    expect(odd.stderr).toContain('Error: `commit` is "yes". It has to be true or false.');
  });
});

test.concurrent("whose stats: the input, then the config, then the owner of the repo", async () => {
  await using profile = await Profile.create("version: 1\nusername: from-the-config\n");
  const variables = { FAKE_GITHUB_ECHO: "1", INPUT_COMMIT: "false" };
  const input = await profile.update({ ...variables, INPUT_USERNAME: "from-the-input" });
  expect(input.stderr).toContain("Fetched the profile of from-the-input\n");
  const config = await profile.update(variables);
  expect(config.stderr).toContain("Fetched the profile of from-the-config\n");
  await profile.sandbox.write(CONFIG, "version: 1\n");
  const owner = await profile.update(variables);
  expect(owner.stderr).toContain("Fetched the profile of the-owner\n");
});

describe.concurrent("private work", () => {
  const config = "version: 1\nusername: someone\ncount_private: true\n";
  const none = { INPUT_COMMIT: "false" };

  test("counts with the user's own token", async () => {
    await using sandbox = await Sandbox.create();
    await sandbox.write(CONFIG, config);
    const variables = { ...none, FAKE_GITHUB_PERMISSIONS: "read:user, repo" };
    const { code, stderr } = await runAction(sandbox, variables);
    expect(code).toBe(0);
    expect(stderr).toEndWith("Drew the board for sample-developer, 2 files\n");
    // The log is public.
    expect(stderr).not.toContain("sample-developer/");
    expect(await sandbox.files()).toContain(DARK);
  });

  test.each([
    [
      "the workflow's own token",
      {},
      "Counting private work takes sample-developer's own token, a classic one with the permissions `read:user` and `repo`.",
    ],
    [
      "a secret that isn't there",
      { GITHUB_TOKEN: "" },
      "The `token` input is empty. Check that this repo has a secret with exactly the name the workflow uses.",
    ],
    [
      "a token that has expired",
      { FAKE_GITHUB: "bad-token" },
      "GitHub refused the token. Check that it's valid and hasn't expired.",
    ],
  ])("%s leaves the old board in place", async (_, variables, message) => {
    await using sandbox = await Sandbox.create();
    await sandbox.write(CONFIG, config);
    await sandbox.write(DARK, "the old board");
    const { code, stderr } = await runAction(sandbox, { ...none, ...variables });
    expect(code).toBe(3);
    expect(stderr).toContain(`Error: ${message}`);
    expect(stderr).toContain("\n::error title=gh-stats-board::");
    expect(await sandbox.read(DARK)).toBe("the old board");
  });
});

describe("action.yml", () => {
  interface ActionFile {
    inputs: Record<string, { default: string }>;
    outputs: Record<string, { value: string }>;
    runs: { steps: { uses?: string; with?: Record<string, string>; run?: string; env?: object }[] };
  }
  const root = `${import.meta.dir}/../../..`;
  const read = async () => {
    const text = await Bun.file(`${root}/action.yml`).text();
    return { text, action: Bun.YAML.parse(text) as ActionFile };
  };

  test("has the inputs and the output from the docs", async () => {
    const { action } = await read();
    const docs = await Bun.file(`${root}/docs/action.md`).text();
    for (const name of Object.keys(action.inputs)) expect(docs).toContain(`| \`${name}\` |`);
    expect(Object.keys(action.inputs)).toEqual([
      "token",
      "config",
      "username",
      "commit",
      "commit-message",
    ]);
    expect(action.inputs.token?.default).toBe("${{ github.token }}");
    expect(action.inputs.commit?.default).toBe("true");
    expect(action.inputs["commit-message"]?.default).toBe("Update stats board");
    expect(action.outputs).toEqual({
      changed: { description: expect.any(String), value: "${{ steps.update.outputs.changed }}" },
    } as never);
  });

  test("uses the Bun version of this repo, from a pinned commit", async () => {
    const { text, action } = await read();
    const manifest = (await Bun.file(`${root}/package.json`).json()) as { packageManager: string };
    expect(action.runs.steps[0]?.with?.["bun-version"]).toBe(
      manifest.packageManager.replace("bun@", ""),
    );
    expect(text).toMatch(/uses: oven-sh\/setup-bun@[0-9a-f]{40} # v\d+\.\d+\.\d+\n/);
  });

  test("never pastes an input into a script", async () => {
    const { action } = await read();
    const scripts = action.runs.steps.flatMap((step) => step.run ?? []);
    expect(scripts).toHaveLength(1);
    for (const script of scripts) expect(script).not.toContain("${{");
  });
});
