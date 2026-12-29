import { afterAll, beforeAll, expect, setDefaultTimeout, test } from "bun:test";
import { mkdir, mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import {
  configYaml,
  parseConfig,
  parseStats,
  presetConfig,
  readmeSnippet,
  renderBoard,
} from "@gh-stats-board/core";

import packageJson from "../package.json";
import { execute } from "./sandbox";

// The package as people get it: built, packed, installed, and used from Bun, Node and a browser.

setDefaultTimeout(60_000);

const PACKAGE = resolve(import.meta.dir, "..");
const FIXTURE = resolve(import.meta.dir, "../../../fixtures/developer.json");

let base: string;
let project: string;
let installed: string;

async function run(command: string[], cwd: string): Promise<string> {
  // For the package cache and the network.
  const variables = Object.fromEntries(
    Object.entries(process.env).filter(
      (entry): entry is [string, string] => entry[1] !== undefined,
    ),
  );
  const { code, stdout, stderr } = await execute(command, cwd, variables);
  if (code !== 0) throw new Error(`${command.join(" ")} failed:\n${stdout}\n${stderr}`);
  return stdout;
}

beforeAll(async () => {
  base = await mkdtemp(join(tmpdir(), "gh-stats-board-package-"));
  project = join(base, "project");
  const built = join(base, "built");
  await run([process.execPath, "build.ts", "--outdir", built], PACKAGE);
  await run([process.execPath, "pm", "pack", "--destination", base], built);
  await mkdir(project);
  await Bun.write(join(project, "package.json"), '{ "name": "project", "type": "module" }\n');
  const tarball = join(base, `gh-stats-board-${packageJson.version}.tgz`);
  await run([process.execPath, "add", tarball], project);
  installed = join(project, "node_modules/gh-stats-board");
  await Bun.write(join(project, "stats.json"), Bun.file(FIXTURE));
});

afterAll(async () => {
  // Only ever the folder made above.
  await rm(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});

/** The same file runs everywhere. */
const PROGRAM = `
import * as library from "gh-stats-board";
import { fetchStats, GitHubError } from "gh-stats-board/github";

export async function use(json) {
  const { stats } = library.parseStats(json);
  const { config } = library.parseConfig("version: 1\\npreset: maintainer\\nusername: octocat\\n");
  const failure = await fetchStats(
    { username: "octocat", token: "none", needs: library.neededData(config) },
    { fetch: async () => new Response("{}", { status: 401 }) },
  ).catch((error) => error);
  return {
    board: library.renderBoard(config, stats),
    yaml: library.configYaml(config),
    snippet: library.readmeSnippet(config),
    failure: failure instanceof GitHubError ? failure.kind : String(failure),
    names: Object.keys(library).sort(),
  };
}
`;

async function expected() {
  const stats = parseStats(await Bun.file(FIXTURE).text());
  const config = parseConfig("version: 1\npreset: maintainer\nusername: octocat\n");
  if ("problems" in stats || "problems" in config) throw new Error("The sample is broken");
  return {
    board: renderBoard(config.config, stats.stats),
    yaml: configYaml(config.config),
    snippet: readmeSnippet(config.config),
    failure: "token",
  };
}

const MAIN = `
import { readFile } from "node:fs/promises";
import { use } from "./program.js";
console.log(JSON.stringify(await use(await readFile("stats.json", "utf8"))));
`;

test("holds what it should, and nothing private", async () => {
  const files = await readdir(installed, { recursive: true });
  const top = files.map((file) => file.split(/[\\/]/)[0]);
  for (const name of [
    "index.js",
    "index.d.ts",
    "github.js",
    "github.d.ts",
    "main.js",
    "README.md",
    "LICENSE",
    "THIRD_PARTY_NOTICES.md",
  ]) {
    expect(top).toContain(name);
  }
  const manifest = (await Bun.file(join(installed, "package.json")).json()) as Record<
    string,
    unknown
  >;
  expect(manifest).toMatchObject({
    name: "gh-stats-board",
    version: packageJson.version,
    license: "GPL-3.0-only",
    type: "module",
    bin: { "gh-stats-board": "./main.js" },
    // npm compares this letter by letter.
    repository: { type: "git", url: "git+https://github.com/Bare7a/gh-stats-board.git" },
    dependencies: packageJson.dependencies,
  });
  // Only what's built can be published.
  expect(packageJson.private).toBeTrue();
  expect(manifest).not.toContainKey("private");
  expect(Object.keys(manifest.exports as object)).toEqual([".", "./github", "./package.json"]);
  for (const name of files.filter((file) => /\.(?:js|json|d\.ts)$/.test(file))) {
    expect(await Bun.file(join(installed, name)).text()).not.toMatch(
      /from "@gh-stats-board|workspace:/,
    );
  }
});

test("has a README whose links and pictures work on npm", async () => {
  const readme = await Bun.file(join(installed, "README.md")).text();
  const targets = [...readme.matchAll(/\]\(([^)]+)\)|(?:src|srcset|href)="([^"]+)"/g)].map(
    (match) => match[1] ?? match[2] ?? "",
  );
  expect(targets.length).toBeGreaterThan(10);
  for (const target of targets) expect(target).toStartWith("https://");
  const root = resolve(PACKAGE, "../..");
  // The others lead to issues, releases and badges.
  const paths = targets.flatMap(
    (link) => /Bare7a\/gh-stats-board\/(?:blob\/)?master\/([^#]+)/.exec(link)?.[1] ?? [],
  );
  expect(paths.length).toBeGreaterThan(10);
  for (const path of paths) expect(await Bun.file(join(root, path)).exists()).toBeTrue();
});

test("runs in Bun and in Node, and does the same in both", async () => {
  await Bun.write(join(project, "program.js"), PROGRAM);
  await Bun.write(join(project, "main.js"), MAIN);
  const node = Bun.which("node");
  // CI always has Node. Elsewhere it's optional.
  if (node === null && process.env.CI !== undefined)
    throw new Error("There's no Node to test with");
  for (const runtime of [process.execPath, ...(node === null ? [] : [node])]) {
    const result = JSON.parse(await run([runtime, "main.js"], project)) as object;
    expect(result).toMatchObject(await expected());
  }
});

test("runs in a browser", async () => {
  await Bun.write(join(project, "program.js"), PROGRAM);
  await Bun.write(
    join(project, "browser.js"),
    'import { use } from "./program.js";\nwindow.use = use;\n',
  );
  const { outputs } = await Bun.build({
    entrypoints: [join(project, "browser.js")],
    target: "browser",
  });
  const script = await outputs[0]?.text();
  const server = Bun.serve({
    port: 0,
    fetch: ({ url }) =>
      url.endsWith(".js")
        ? new Response(script, { headers: { "content-type": "text/javascript" } })
        : new Response('<script type="module" src="./browser.js"></script>', {
            headers: { "content-type": "text/html" },
          }),
  });
  try {
    await using view = new Bun.WebView({
      backend: {
        type: "chrome",
        url: false,
        ...(process.env.CI === undefined ? {} : { argv: ["--no-sandbox"] }),
      },
    });
    await view.navigate(server.url.href);
    const json = JSON.stringify(await Bun.file(FIXTURE).text());
    expect(await view.evaluate<object>(`use(${json})`)).toMatchObject(await expected());
  } finally {
    await server.stop(true);
  }
});

test("comes with types that hold up on their own", async () => {
  await Bun.write(
    join(project, "types.ts"),
    `import { type Config, type Problem, parseConfig, renderBoard, type StatsFile } from "gh-stats-board";
import { fetchStats, GitHubError } from "gh-stats-board/github";

export function read(yaml: string): Config | Problem[] {
  const result = parseConfig(yaml);
  return "config" in result ? result.config : result.problems;
}
export async function draw(config: Config, token: string): Promise<string> {
  try {
    const stats: StatsFile = await fetchStats({ username: "octocat", token });
    return renderBoard(config, stats).dark;
  } catch (error) {
    return error instanceof GitHubError ? error.kind : "unknown";
  }
}
// @ts-expect-error -- there's no such layout, so the types aren't just any.
export const wrong: Config["layout"] = "wide";
`,
  );
  await Bun.write(
    join(project, "tsconfig.json"),
    JSON.stringify({
      compilerOptions: {
        target: "ES2023",
        lib: ["ES2023", "DOM"],
        types: [],
        module: "NodeNext",
        strict: true,
        noEmit: true,
        skipLibCheck: false,
      },
      files: ["types.ts"],
    }),
  );
  await run([process.execPath, "check"], project);
});

test("brings the command", async () => {
  const command = [process.execPath, "x", "--no-install", "gh-stats-board"];
  expect(await run([...command, "--version"], project)).toBe(`${packageJson.version}\n`);
  await run([...command, "render", "--out-dir", "boards"], project);
  const stats = parseStats(await Bun.file(FIXTURE).text());
  if ("problems" in stats) throw new Error("The sample is broken");
  const { dark } = renderBoard(presetConfig("developer"), stats.stats);
  expect(await Bun.file(join(project, "boards/assets/gh-stats-board/dark.svg")).text()).toBe(dark);
});
