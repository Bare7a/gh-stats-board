// Tags HEAD plus dist/action.js, because master has no built files. Pushes nothing.
//   bun run tag-action v0.1.0-test.1

import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

export const ACTION_FILE = "dist/action.js";

/** Throws if git fails. */
export async function git(
  root: string,
  args: readonly string[],
  variables: Record<string, string> = {},
): Promise<string> {
  const child = Bun.spawn(["git", ...args], {
    cwd: root,
    env: { ...process.env, ...variables },
    stdin: "ignore",
    stdout: "pipe",
    stderr: "pipe",
  });
  const [stdout, stderr, code] = await Promise.all([
    child.stdout.text(),
    child.stderr.text(),
    child.exited,
  ]);
  if (code !== 0) throw new Error(`git ${args.join(" ")} failed: ${stderr.trim()}`);
  return stdout.trim();
}

/** Into dist/. */
export function buildAction(root: string): void {
  const build = Bun.spawnSync([process.execPath, "run", "build:action"], {
    cwd: root,
    stdout: "pipe",
    stderr: "pipe",
  });
  if (!build.success) throw new Error(`Building the Action failed:\n${build.stderr.toString()}`);
}

/** Returns the id of the release-only commit. */
export async function commitAction(root: string, message: string): Promise<string> {
  if (!(await Bun.file(join(root, ACTION_FILE)).exists())) {
    throw new Error(`There's no ${ACTION_FILE}. Build the Action first.`);
  }
  const blob = await git(root, ["hash-object", "-w", ACTION_FILE]);
  // A separate index, so staged files stay staged.
  const folder = await mkdtemp(join(tmpdir(), "gh-stats-board-tag-"));
  const index = { GIT_INDEX_FILE: join(folder, "index") };
  try {
    await git(root, ["read-tree", "HEAD"], index);
    await git(
      root,
      ["update-index", "--add", "--cacheinfo", `100644,${blob},${ACTION_FILE}`],
      index,
    );
    const tree = await git(root, ["write-tree"], index);
    return await git(root, ["commit-tree", tree, "-p", "HEAD", "-m", message]);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}

if (import.meta.main) {
  const root = resolve(import.meta.dir, "..");
  const [tag] = process.argv.slice(2);
  if (tag === undefined || !/^v\d+\.\d+\.\d+/.test(tag)) {
    process.stderr.write("Which tag? For example: bun run tag-action v0.1.0-test.1\n");
    process.exit(2);
  }
  buildAction(root);
  const commit = await commitAction(root, `Build the Action for ${tag}`);
  await git(root, ["tag", tag, commit]);
  process.stdout.write(`Tagged ${tag}. To publish it: git push origin ${tag}\n`);
}
