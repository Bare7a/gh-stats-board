import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { UsageError } from "./errors";
import type { Environment } from "./output";

const BOT = "github-actions[bot]";
const BOT_EMAIL = `41898282+${BOT}@users.noreply.github.com`;

/** GitHub's own bot, so commits don't count as the user's. Beats any settings of the job. */
const AUTHOR = {
  GIT_AUTHOR_NAME: BOT,
  GIT_AUTHOR_EMAIL: BOT_EMAIL,
  GIT_COMMITTER_NAME: BOT,
  GIT_COMMITTER_EMAIL: BOT_EMAIL,
};

/** After a push that lost a race. */
const MAX_RETRIES = 3;

/** How git says the branch has moved. */
const LOST_RACE = /\[rejected\]|cannot lock ref|incorrect old value|failed to update ref/;

/** Fails before anything is fetched. */
export async function currentBranch(environment: Environment): Promise<string> {
  if (Bun.which("git", { PATH: environment.variables.PATH ?? "" }) === null) {
    throw new UsageError(
      "Committing needs git, which isn't installed here. Install it before actions/checkout runs, or set `commit: false`.",
    );
  }
  const inside = await run(environment, ["rev-parse", "--is-inside-work-tree"]);
  if (inside.code !== 0) {
    throw new UsageError(
      inside.stderr.includes("not a git repository")
        ? "This isn't a git repo. Run actions/checkout before this action."
        : `Git can't work in this folder.\n${inside.stderr.trim()}`,
    );
  }
  // Full name: the short one differs when a tag has the same name.
  const head = await run(environment, ["symbolic-ref", "--quiet", "HEAD"]);
  if (head.code !== 0) {
    throw new UsageError(
      "This run isn't on a branch, so there's nowhere to push to. Set `commit: false`, or don't run it for pull requests and tags.",
    );
  }
  return head.stdout.trim().replace(/^refs\/heads\//, "");
}

/** If the branch has moved, only these files go on top: what else it lacks was removed on purpose. */
export async function commitAndPush(
  environment: Environment,
  branch: string,
  files: readonly string[],
  message: string,
): Promise<boolean> {
  const ref = `refs/heads/${branch}`;
  const boards = await storeFiles(environment, files);
  const head = await git(environment, ["rev-parse", "HEAD"]);
  const local = await commitBoards(environment, boards, message, head);
  if (local === undefined) return false;
  // For steps after this one.
  await git(environment, ["update-ref", "HEAD", local]);
  await git(environment, ["update-index", "--add", ...boards]);
  // So later steps don't take the files for changed.
  await run(environment, ["update-index", "-q", "--refresh"]);

  const known = await run(environment, ["rev-parse", "--verify", `refs/remotes/origin/${branch}`]);
  const start = known.code === 0 ? known.stdout.trim() : head;
  // Earlier steps' commits go along if they only add to the branch.
  const addsUp = await run(environment, ["merge-base", "--is-ancestor", start, head]);
  let next = { commit: local, parent: start };
  if (addsUp.code !== 0) {
    const onTop = await commitOnTop(environment, ref, boards, message);
    if (onTop === undefined) return false;
    next = onTop;
  }

  for (let tries = 0; ; tries += 1) {
    const push = await run(environment, [
      "push",
      "--porcelain",
      // Only makes the push stricter: `next` always adds to its parent.
      `--force-with-lease=${ref}:${next.parent}`,
      "origin",
      `${next.commit}:${ref}`,
    ]);
    if (push.code === 0) return true;
    const said = `${push.stdout}\n${push.stderr}`.trim();
    if (!LOST_RACE.test(said)) {
      throw new UsageError(
        `The push was refused. The workflow needs \`permissions: contents: write\`, and ${branch} has to accept pushes from workflows.\n${said}`,
      );
    }
    if (tries === MAX_RETRIES) {
      throw new UsageError(
        `${branch} kept changing, so the push failed ${tries + 1} times.\n${said}`,
      );
    }
    environment.output.message(
      `Someone else pushed to ${branch} first. Trying again on top of that`,
    );
    const onTop = await commitOnTop(environment, ref, boards, message);
    // The same boards, such as from another run.
    if (onTop === undefined) return false;
    next = onTop;
  }
}

/** Arguments that make `update-index` use the files. */
async function storeFiles(environment: Environment, files: readonly string[]): Promise<string[]> {
  const folder = await git(environment, ["rev-parse", "--show-prefix"]);
  const entries: string[] = [];
  for (const file of files) {
    const id = await git(environment, ["hash-object", "-w", "--", file]);
    // Not stopped by .gitignore or a sparse checkout, unlike `git add`.
    entries.push("--cacheinfo", `100644,${id},${folder}${file}`);
  }
  return entries;
}

/** Undefined if they're in the branch already. */
async function commitOnTop(
  environment: Environment,
  ref: string,
  boards: readonly string[],
  message: string,
): Promise<{ commit: string; parent: string } | undefined> {
  await git(environment, ["fetch", "--quiet", "--no-tags", "origin", ref]);
  const parent = await git(environment, ["rev-parse", "FETCH_HEAD"]);
  const commit = await commitBoards(environment, boards, message, parent);
  return commit === undefined ? undefined : { commit, parent };
}

/** Undefined if nothing changed. */
async function commitBoards(
  environment: Environment,
  boards: readonly string[],
  message: string,
  parent: string,
): Promise<string | undefined> {
  const folder = await mkdtemp(join(tmpdir(), "gh-stats-board-"));
  // A separate index, so nothing staged gets in.
  const index = { GIT_INDEX_FILE: join(folder, "index") };
  try {
    await git(environment, ["read-tree", parent], index);
    const added = await run(environment, ["update-index", "--add", ...boards], index);
    // Partial clones lack other files' content, which is fine.
    const written = await run(environment, ["write-tree", "--missing-ok"], index);
    // Which one fails depends on git's version.
    if (added.code !== 0 || written.code !== 0) {
      throw new UsageError(
        `Git can't add the boards. If a folder in their path is a link, or a file in the repo, change \`output\` in the config.\n${(added.stderr || written.stderr).trim()}`,
      );
    }
    const tree = written.stdout.trim();
    if (tree === (await git(environment, ["rev-parse", `${parent}^{tree}`]))) return undefined;
    return await git(environment, ["commit-tree", tree, "-p", parent, "-m", message], AUTHOR);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}

interface GitResult {
  code: number;
  stdout: string;
  stderr: string;
}

async function run(
  { cwd, variables }: Environment,
  args: readonly string[],
  extra: Record<string, string> = {},
): Promise<GitResult> {
  const child = Bun.spawn(["git", ...args], {
    cwd,
    // English, because we read it, no prompts, and no token for hooks to see.
    env: { ...variables, GITHUB_TOKEN: undefined, LC_ALL: "C", GIT_TERMINAL_PROMPT: "0", ...extra },
    stdin: "ignore",
    stdout: "pipe",
    stderr: "pipe",
  });
  const [stdout, stderr, code] = await Promise.all([
    child.stdout.text(),
    child.stderr.text(),
    child.exited,
  ]);
  return { code, stdout, stderr };
}

/** Throws if git fails. */
async function git(
  environment: Environment,
  args: readonly string[],
  extra: Record<string, string> = {},
): Promise<string> {
  const { code, stdout, stderr } = await run(environment, args, extra);
  if (code !== 0) {
    throw new UsageError(`git ${args[0]} failed.\n${`${stdout}\n${stderr}`.trim()}`);
  }
  return stdout.trim();
}
