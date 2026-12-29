import { mkdir, mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";

/** Must never be printed. Not shaped like a real one, or GitHub would refuse the push. */
export const TOKEN = "an-invented-token-that-nobody-may-see";

const PACKAGE = resolve(import.meta.dir, "..");
const FAKE_GITHUB = join(import.meta.dir, "fake-github.ts");

export interface Result {
  code: number;
  stdout: string;
  stderr: string;
}

/** An empty folder to run the CLI in. */
export class Sandbox {
  readonly path: string;
  readonly #base: string;

  private constructor(base: string) {
    this.#base = base;
    this.path = join(base, "repo");
  }

  static async create(): Promise<Sandbox> {
    const base = await mkdtemp(join(tmpdir(), "gh-stats-board-"));
    const sandbox = new Sandbox(base);
    await mkdir(sandbox.path);
    return sandbox;
  }

  async [Symbol.asyncDispose](): Promise<void> {
    // Only ever the folder made above. Windows can need a moment.
    await rm(this.#base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }

  /** Next to the repo, not in it. */
  outside(path: string): string {
    return join(this.#base, path);
  }

  async write(path: string, content: string): Promise<void> {
    const target = join(this.path, path);
    await mkdir(dirname(target), { recursive: true });
    await Bun.write(target, content);
  }

  async read(path: string): Promise<string> {
    return Bun.file(join(this.path, path)).text();
  }

  /** With `/` on every system. */
  async files(): Promise<string[]> {
    const entries = await readdir(this.path, { recursive: true, withFileTypes: true });
    return entries
      .filter((entry) => entry.isFile())
      .map((entry) => join(entry.parentPath, entry.name).slice(this.path.length + 1))
      .map((path) => path.replaceAll("\\", "/"))
      .filter((path) => !path.startsWith(".git/"))
      .toSorted();
  }

  async cli(args: readonly string[], variables: Record<string, string> = {}): Promise<Result> {
    return this.run(["src/main.ts", ...args], variables);
  }

  /** With GitHub replaced. */
  async run(args: readonly string[], variables: Record<string, string> = {}): Promise<Result> {
    const [program = "", ...rest] = args;
    const command = [process.execPath, "--preload", FAKE_GITHUB, join(PACKAGE, program), ...rest];
    const result = await execute(command, this.path, variables);
    if (`${result.stdout}${result.stderr}`.includes(TOKEN))
      throw new Error("The token was printed");
    return result;
  }
}

export async function execute(
  command: string[],
  cwd: string,
  variables: Record<string, string> = {},
): Promise<Result> {
  const child = Bun.spawn(command, {
    cwd,
    // Nothing from this machine.
    env: {
      PATH: process.env.PATH ?? "",
      SystemRoot: process.env.SystemRoot ?? "",
      TEMP: tmpdir(),
      TMPDIR: tmpdir(),
      ...variables,
    },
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
