// Builds the npm package into dist/ (or --outdir), or the Action with --action.

import { rm } from "node:fs/promises";
import { dirname, join, relative, resolve } from "node:path";
import { parseArgs } from "node:util";

const here = import.meta.dir;
const root = resolve(here, "../..");

const { values } = parseArgs({
  options: {
    action: { type: "boolean", default: false },
    outdir: { type: "string", default: join(here, "dist") },
  },
});

if (values.action) await buildAction();
else await buildPackage(resolve(values.outdir));

/** One file, because the Action runs without an install. */
async function buildAction(): Promise<void> {
  const outdir = join(root, "dist");
  const { outputs } = await Bun.build({
    entrypoints: [join(here, "src/action.ts")],
    outdir,
    target: "bun",
    // Readable, so anyone can check what runs with their token.
    minify: false,
  });
  for (const output of outputs) report(output.path, output.size);
}

async function buildPackage(outdir: string): Promise<void> {
  await rm(outdir, { recursive: true, force: true });
  // Bundles our private packages. `dependencies` stay imports.
  const entries = ["src/index.ts", "src/github.ts", "src/main.ts"];
  const build = Bun.spawnSync(
    [process.execPath, "build", "--library", "--splitting", "--outdir", outdir, ...entries],
    { cwd: here, stdout: "pipe", stderr: "pipe" },
  );
  if (!build.success) throw new Error(`${build.stdout.toString()}${build.stderr.toString()}`);

  await linkTypes(outdir);

  const documents = ["README.md", "LICENSE", "THIRD_PARTY_NOTICES.md"];
  for (const name of documents) await Bun.write(join(outdir, name), Bun.file(join(root, name)));
  await Bun.write(join(outdir, "README.md"), await publicReadme());

  const path = join(outdir, "package.json");
  const manifest = (await Bun.file(path).json()) as {
    private?: boolean;
    files: string[];
    exports: Record<string, unknown>;
  };
  // The source is private, so nobody publishes it by mistake.
  delete manifest.private;
  manifest.files.push(...documents);
  // A program, not something to import.
  delete manifest.exports["./main"];
  await Bun.write(path, `${JSON.stringify(manifest, null, 2)}\n`);
  for (const name of ["index.js", "github.js", "main.js"]) {
    report(join(outdir, name), Bun.file(join(outdir, name)).size);
  }
}

/** npm shows the README without the files next to it, so links go to GitHub. */
async function publicReadme(): Promise<string> {
  const readme = await Bun.file(join(root, "README.md")).text();
  const repo = "Bare7a/gh-stats-board";
  return readme
    .replace(/\]\((?!https?:)([^)]+)\)/g, `](https://github.com/${repo}/blob/master/$1)`)
    .replace(/href="(?!https?:)([^"]+)"/g, `href="https://github.com/${repo}/blob/master/$1"`)
    .replace(
      /(src|srcset)="(?!https?:)([^"]+)"/g,
      `$1="https://raw.githubusercontent.com/${repo}/master/$2"`,
    );
}

/** Bun leaves our private packages' names in the types. Point at the bundled ones. */
async function linkTypes(outdir: string): Promise<void> {
  const files = [...new Bun.Glob("**/*.d.ts").scanSync(outdir)].map((file) => join(outdir, file));
  for (const file of files) {
    const text = await Bun.file(file).text();
    const linked = text.replace(/"@gh-stats-board\/(core|github)"/g, (_, name: string) => {
      const entry = files.find((path) =>
        path.replaceAll("\\", "/").endsWith(`/${name}/src/index.d.ts`),
      );
      if (entry === undefined) throw new Error(`The types of ${name} are missing`);
      const target = relative(dirname(file), entry)
        .replaceAll("\\", "/")
        .replace(/\.d\.ts$/, ".js");
      return `"${target.startsWith(".") ? target : `./${target}`}"`;
    });
    if (linked !== text) await Bun.write(file, linked);
  }
}

function report(path: string, size: number): void {
  process.stdout.write(`${path}  ${(size / 1024).toFixed(1)} KB\n`);
}
