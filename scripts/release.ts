// The release workflow runs both, and packs the npm package in between:
//   bun scripts/release.ts prepare 1.2.3   commits and tags, nothing public yet
//   bun scripts/release.ts publish 1.2.3   pushes it all and creates the release

import { join, resolve } from "node:path";

import { buildAction, commitAction, git } from "./tag-action";

const MANIFEST = "packages/cli/package.json";
const LOCKFILE = "bun.lock";
const BRANCH = "master";

/** Everything before the push. `build` puts the Action into dist/. */
export async function prepareRelease(
  root: string,
  version: string,
  build: (root: string) => void,
): Promise<void> {
  const manifest = await Bun.file(join(root, MANIFEST)).text();
  const current = (JSON.parse(manifest) as { version: string }).version;
  const tag = `v${version}`;
  checkVersion(version, current);
  if ((await git(root, ["status", "--porcelain"])) !== "") {
    throw new Error("There are changes that aren't committed. Commit or remove them first.");
  }
  if ((await git(root, ["tag", "--list", tag])) !== "") return resume(root, tag);

  await Bun.write(join(root, MANIFEST), withVersion(manifest, current, version));
  const lockfile = await Bun.file(join(root, LOCKFILE)).text();
  await Bun.write(join(root, LOCKFILE), withVersion(lockfile, current, version));
  await git(root, ["commit", "--message", `Release ${tag}`, "--", MANIFEST, LOCKFILE]);
  build(root);
  await git(root, ["tag", tag, await commitAction(root, `Build the Action for ${tag}`)]);
}

/** For a release that failed after its push, from the same commit. */
async function resume(root: string, tag: string): Promise<void> {
  // The tag is the built Action, on the new version, on the released commit.
  const source = await git(root, ["rev-list", "--first-parent", "--skip=2", "--max-count=1", tag]);
  if (source !== (await git(root, ["rev-parse", "HEAD"]))) {
    throw new Error(`${tag} already exists. Pick another version.`);
  }
  await git(root, ["checkout", "--quiet", "--detach", `${tag}~1`]);
}

/** Makes a prepared release public. */
export async function publishRelease(
  root: string,
  version: string,
  createRelease: (tag: string, isPrerelease: boolean, previous?: string) => Promise<void>,
): Promise<void> {
  const tag = `v${version}`;
  const isPrerelease = version.includes("-");
  if ((await git(root, ["ls-remote", "origin", `refs/tags/${tag}`])) === "") {
    const refs = [`${tag}~1:refs/heads/${BRANCH}`, `refs/tags/${tag}`];
    // `@v1` follows every release but prereleases.
    if (!isPrerelease) refs.push(`+refs/tags/${tag}:refs/tags/v${version.split(".")[0]}`);
    // All of it or nothing.
    await git(root, ["push", "--atomic", "origin", ...refs]);
  }
  await createRelease(tag, isPrerelease, await previousTag(root, tag));
}

/** Where the notes start. GitHub can't tell by itself, as no tag is in a later one's history. */
async function previousTag(root: string, tag: string): Promise<string | undefined> {
  const subjects = await git(root, ["log", "--format=%s", `${tag}~2`]);
  const tags = subjects.match(/(?<=^Release )v\d\S*$/gm) ?? [];
  // So that 1.2.0 also lists what its betas brought.
  return tag.includes("-") ? tags[0] : tags.find((other) => !other.includes("-"));
}

/** npm refuses leading zeros, as in `1.0.0-beta.01`. */
const NUMBER = "(?:0|[1-9]\\d*)";
const LABEL = `(?:${NUMBER}|\\d*[A-Za-z-][0-9A-Za-z-]*)`;
const VERSION = new RegExp(`^${NUMBER}\\.${NUMBER}\\.${NUMBER}(?:-${LABEL}(?:\\.${LABEL})*)?$`);

/** Versions only go up. */
export function checkVersion(version: string, current: string): void {
  if (!VERSION.test(version)) throw new Error(`"${version}" isn't a version like 1.2.3.`);
  if (Bun.semver.order(version, current) !== 1) {
    throw new Error(`${version} isn't newer than ${current}.`);
  }
}

/** Only our package's version. */
export function withVersion(text: string, current: string, version: string): string {
  const pattern = /("name": "gh-stats-board",\s*"version": ")([^"]+)(")/;
  if (pattern.exec(text)?.[2] !== current) {
    throw new Error(
      `The version isn't ${current} everywhere. Run \`bun install\` and commit the lockfile.`,
    );
  }
  return text.replace(
    pattern,
    (_, before: string, __, after: string) => `${before}${version}${after}`,
  );
}

async function createRelease(tag: string, isPrerelease: boolean, previous?: string): Promise<void> {
  const gh = async (...args: string[]) =>
    Bun.spawn(["gh", "release", ...args], { stdout: "inherit", stderr: "inherit" }).exited;
  if ((await gh("view", tag)) === 0) return;
  const flags = ["--title", `GH Stats Board ${tag}`, "--verify-tag", "--generate-notes"];
  if (previous !== undefined) flags.push("--notes-start-tag", previous);
  if (isPrerelease) flags.push("--prerelease");
  if ((await gh("create", tag, ...flags)) !== 0) {
    throw new Error(`${tag} is tagged, but has no release yet. Run this again.`);
  }
}

if (import.meta.main) {
  const root = resolve(import.meta.dir, "..");
  const [step, version = ""] = process.argv.slice(2);
  if (step === "prepare") await prepareRelease(root, version, buildAction);
  else if (step === "publish") await publishRelease(root, version, createRelease);
  else throw new Error("Which step? Either `prepare 1.2.3` or `publish 1.2.3`.");
}
