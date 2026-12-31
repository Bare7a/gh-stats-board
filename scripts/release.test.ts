import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import { checkVersion, prepareRelease, publishRelease, withVersion } from "./release";
import { commitAction, git } from "./tag-action";

// Releases a pretend project in a repo of its own.

setDefaultTimeout(60_000);

let base: string;
let root: string;
let remote: string;
const releases: string[] = [];

const build = () => undefined;
const createRelease = (tag: string, isPrerelease: boolean, previous = "the start") => {
  releases.push(`${tag}${isPrerelease ? " (prerelease)" : ""} since ${previous}`);
  return Promise.resolve();
};

async function release(version: string): Promise<void> {
  await prepareRelease(root, version, build);
  await publishRelease(root, version, createRelease);
}

/** The lockfile has other versions too. */
const manifest = (version: string) =>
  `{\n  "name": "gh-stats-board",\n  "version": "${version}",\n  "dependencies": { "yaml": "2.9.1" }\n}\n`;
const lockfile = (version: string) =>
  `{ "workspaces": { "packages/cli": { "name": "gh-stats-board",\n "version": "${version}" } },\n "packages": { "yaml": ["yaml@2.9.1"] } }\n`;

beforeAll(async () => {
  base = await mkdtemp(join(tmpdir(), "gh-stats-board-release-"));
  root = join(base, "repo");
  remote = join(base, "remote.git");
  await git(base, ["init", "--quiet", "--bare", "--initial-branch=master", remote]);
  await git(base, ["clone", "--quiet", remote, root]);
  for (const [key, value] of [
    ["user.name", "Releaser"],
    ["user.email", "releaser@example.com"],
    ["commit.gpgsign", "false"],
    ["tag.gpgsign", "false"],
    ["core.autocrlf", "false"],
  ] as const) {
    await git(root, ["config", key, value]);
  }
  await Bun.write(join(root, "packages/cli/package.json"), manifest("0.9.0"));
  await Bun.write(join(root, "bun.lock"), lockfile("0.9.0"));
  await Bun.write(join(root, ".gitignore"), "dist\n");
  await Bun.write(join(root, "action.yml"), "name: pretend\n");
  await git(root, ["add", "--all"]);
  await git(root, ["commit", "--quiet", "--message", "Start"]);
  await git(root, ["push", "--quiet", "origin", "HEAD:refs/heads/master"]);
  // Never part of master.
  await Bun.write(join(root, "dist/action.js"), "console.log('built');\n");
});

afterAll(async () => {
  // Only ever the folder made above.
  await rm(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});

const onGitHub = (...args: string[]) => git(remote, args);
const filesIn = async (ref: string) =>
  (await onGitHub("ls-tree", "-r", "--name-only", ref)).split("\n");

test("a release commits the version, and tags it with the built Action inside", async () => {
  await release("1.0.0");
  expect((await onGitHub("log", "--format=%s", "master")).split("\n")).toEqual([
    "Release v1.0.0",
    "Start",
  ]);
  expect(await onGitHub("show", "master:packages/cli/package.json")).toBe(manifest("1.0.0").trim());
  expect(await onGitHub("show", "master:bun.lock")).toBe(lockfile("1.0.0").trim());

  // The tag has all of master, plus the Action.
  const source = [".gitignore", "action.yml", "bun.lock", "packages/cli/package.json"];
  expect(await filesIn("master")).toEqual(source);
  expect(await filesIn("v1.0.0")).toEqual([
    ".gitignore",
    "action.yml",
    "bun.lock",
    "dist/action.js",
    "packages/cli/package.json",
  ]);
  expect(await onGitHub("show", "v1.0.0:dist/action.js")).toBe("console.log('built');");
  expect(await onGitHub("rev-parse", "v1.0.0^")).toBe(await onGitHub("rev-parse", "master"));
  expect(await onGitHub("rev-parse", "v1")).toBe(await onGitHub("rev-parse", "v1.0.0"));
  expect(releases).toEqual(["v1.0.0 since the start"]);
  expect(await git(root, ["status", "--porcelain"])).toBe("");
});

test("the next one moves the major tag, and a prerelease doesn't", async () => {
  await release("1.1.0");
  expect(await onGitHub("rev-parse", "v1")).toBe(await onGitHub("rev-parse", "v1.1.0"));
  await release("1.2.0-beta.1");
  await release("1.2.0-beta.2");
  expect(await onGitHub("rev-parse", "v1")).toBe(await onGitHub("rev-parse", "v1.1.0"));
  expect(await onGitHub("rev-parse", "v1.0.0")).not.toBe(await onGitHub("rev-parse", "v1.1.0"));
  expect(releases.slice(1)).toEqual([
    "v1.1.0 since v1.0.0",
    "v1.2.0-beta.1 (prerelease) since v1.1.0",
    "v1.2.0-beta.2 (prerelease) since v1.2.0-beta.1",
  ]);
});

test("nothing is public until everything is ready", async () => {
  const before = await onGitHub("for-each-ref");
  const start = await git(root, ["rev-parse", "HEAD"]);
  await prepareRelease(root, "1.3.0", build);
  expect(await onGitHub("for-each-ref")).toBe(before);
  // Packing failed, so the next run starts over.
  await git(root, ["tag", "--delete", "v1.3.0"]);
  await git(root, ["reset", "--quiet", "--hard", start]);
  expect(releases).toHaveLength(4);
});

test("a run that failed after the push can be run again", async () => {
  const start = await git(root, ["rev-parse", "HEAD"]);
  await prepareRelease(root, "1.3.0", build);
  const unlucky = () => Promise.reject(new Error("GitHub is down"));
  await expect(publishRelease(root, "1.3.0", unlucky)).rejects.toThrow("GitHub is down");
  const pushed = await onGitHub("for-each-ref");
  // Later work doesn't change what the second run gets.
  const later = join(base, "later");
  await git(base, ["clone", "--quiet", remote, later]);
  await git(later, [
    ...["-c", "user.name=Someone", "-c", "user.email=someone@example.com"],
    ...["commit", "--quiet", "--allow-empty", "--message", "Later work"],
  ]);
  await git(later, ["push", "--quiet", "origin", "HEAD:refs/heads/master"]);
  await git(root, ["checkout", "--quiet", "-B", "master", start]);

  const neverAgain = () => {
    throw new Error("It's built already");
  };
  await prepareRelease(root, "1.3.0", neverAgain);
  // What the npm package is made from.
  expect(await Bun.file(join(root, "packages/cli/package.json")).text()).toBe(manifest("1.3.0"));
  await publishRelease(root, "1.3.0", createRelease);
  // Not since the betas, or the notes would leave out what those brought.
  expect(releases.at(-1)).toBe("v1.3.0 since v1.1.0");
  expect(await onGitHub("log", "-1", "--format=%s", "master")).toBe("Later work");
  const tags = (refs: string) => refs.split("\n").filter((ref) => ref.includes("refs/tags/"));
  expect(tags(await onGitHub("for-each-ref"))).toEqual(tags(pushed));
});

test("nothing is released from a folder with changes, or under a name that's taken", async () => {
  await Bun.write(join(root, "action.yml"), "name: changed\n");
  await expect(release("2.0.0")).rejects.toThrow("There are changes that aren't committed.");
  await git(root, ["checkout", "--quiet", "--", "action.yml"]);
  await git(root, ["tag", "v2.0.0"]);
  await expect(release("2.0.0")).rejects.toThrow("v2.0.0 already exists.");
  expect((await onGitHub("tag", "--list")).split("\n")).toEqual([
    "v1",
    "v1.0.0",
    "v1.1.0",
    "v1.2.0-beta.1",
    "v1.2.0-beta.2",
    "v1.3.0",
  ]);
});

test("tagging a test version leaves the branch, the files and what's staged alone", async () => {
  await Bun.write(join(root, "staged.txt"), "staged");
  await git(root, ["add", "staged.txt"]);
  const head = await git(root, ["rev-parse", "HEAD"]);
  const commit = await commitAction(root, "Build the Action for v0.0.1-test");
  expect(await git(root, ["rev-parse", "HEAD"])).toBe(head);
  expect(await git(root, ["status", "--porcelain"])).toBe("A  staged.txt");
  const files = await git(root, ["ls-tree", "-r", "--name-only", commit]);
  expect(files).toContain("dist/action.js");
  expect(files).not.toContain("staged.txt");
});

describe("versions", () => {
  const good = ["1.2.3", "10.0.0", "1.2.3-beta.1", "2.0.0-rc.1", "1.0.0-0", "1.0.0-01a"];
  test.each(good)("%s is one", (version) => {
    expect(() => checkVersion(version, "0.9.0")).not.toThrow();
  });
  const bad = ["", "1.2", "v1.2.3", "1.2.3; rm", "01.2.3", "1.2.3+build", "latest"];
  test.each([...bad, "1.0.0-beta.01", "1.0.0-", "1.0.0-a..b"])("%j isn't", (version) => {
    expect(() => checkVersion(version, "0.9.0")).toThrow("isn't a version like 1.2.3.");
  });
  test("only go up", () => {
    expect(() => checkVersion("0.9.0", "0.9.0")).toThrow("0.9.0 isn't newer than 0.9.0.");
    expect(() => checkVersion("1.0.0-beta.1", "1.0.0")).toThrow("isn't newer");
  });
  test("have to match in every file", async () => {
    expect(() => withVersion(lockfile("0.8.0"), "0.9.0", "1.0.0")).toThrow(
      "The version isn't 0.9.0 everywhere.",
    );
    const here = resolve(import.meta.dir, "..");
    const text = await Bun.file(join(here, "packages/cli/package.json")).text();
    const { version } = JSON.parse(text) as { version: string };
    for (const path of ["packages/cli/package.json", "bun.lock"]) {
      const file = await Bun.file(join(here, path)).text();
      expect(withVersion(file, version, "99.0.0")).toContain('"version": "99.0.0"');
    }
  });
});
