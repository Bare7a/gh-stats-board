import { mkdir, realpath, rename, rm, stat, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, relative, resolve, sep } from "node:path";

import type { BoardFile } from "@gh-stats-board/core";

import { UsageError } from "./errors";

/** Undefined if there's no such file. */
export async function readText(path: string): Promise<string | undefined> {
  const file = Bun.file(path);
  return (await file.exists()) ? file.text() : undefined;
}

/** From the working folder, with `/` on every system. */
export function displayPath(root: string, path: string): string {
  const fromRoot = relative(root, resolve(root, path));
  const shown = leadsOut(fromRoot) ? resolve(root, path) : fromRoot;
  return shown.split(sep).join("/");
}

function leadsOut(relativePath: string): boolean {
  return relativePath === ".." || relativePath.startsWith(`..${sep}`) || isAbsolute(relativePath);
}

/** All files or none. Returns whether any changed. */
export async function writeFiles(root: string, files: readonly BoardFile[]): Promise<boolean> {
  const changes: { target: string; temporary: string; before: string | undefined }[] = [];
  const done: typeof changes = [];
  try {
    for (const { path, content } of files) {
      const target = resolve(root, path);
      await assertInside(root, target, path);
      if (await isFolder(target)) {
        throw new UsageError(`There's a folder where ${path} should go.`);
      }
      const before = await readText(target);
      if (before === content) continue;
      await makeFolder(dirname(target), path);
      const temporary = `${target}.${process.pid}.tmp`;
      changes.push({ target, temporary, before });
      await writeFile(temporary, content);
    }
    for (const change of changes) {
      await rename(change.temporary, change.target);
      done.push(change);
    }
  } catch (error) {
    for (const { target, before } of done) {
      if (before === undefined) await rm(target, { force: true });
      else await writeFile(target, before);
    }
    throw error;
  } finally {
    await Promise.all(changes.map(({ temporary }) => rm(temporary, { force: true })));
  }
  return changes.length > 0;
}

/** Follows links, so none can lead out of the root. */
async function assertInside(root: string, target: string, shown: string): Promise<void> {
  let folder = dirname(target);
  while (!(await isFolder(folder))) {
    const parent = dirname(folder);
    if (parent === folder) break;
    folder = parent;
  }
  if (leadsOut(relative(await realpath(root), await realpath(folder)))) {
    throw new UsageError(
      `${shown} is outside of this folder. Only boards can go somewhere else, with --out-dir.`,
    );
  }
}

async function isFolder(path: string): Promise<boolean> {
  try {
    return (await stat(path)).isDirectory();
  } catch {
    return false;
  }
}

export async function ensureFolder(root: string, path: string): Promise<string> {
  const folder = resolve(root, path);
  await makeFolder(folder, path);
  return folder;
}

async function makeFolder(folder: string, shown: string): Promise<void> {
  try {
    await mkdir(folder, { recursive: true });
  } catch (error) {
    // Which one depends on the system.
    const code = error instanceof Error && "code" in error ? error.code : undefined;
    if (code !== "EEXIST" && code !== "ENOTDIR") throw error;
    throw new UsageError(`There's a file where ${shown} needs a folder.`);
  }
}
