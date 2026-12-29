// Builds the site into dist/ (or --outdir). The CLI can't load plugins such as Tailwind's.

import { rm } from "node:fs/promises";
import { join, relative, resolve } from "node:path";
import { parseArgs } from "node:util";

import { configJsonSchema } from "@gh-stats-board/core";
import tailwind from "bun-plugin-tailwind";

const here = import.meta.dir;
const root = resolve(here, "../..");
const { values } = parseArgs({
  options: { outdir: { type: "string", default: join(here, "dist") } },
});
const outdir = resolve(values.outdir);

/** Own files only, plus boards as `data:` images. Nothing can talk to another site. */
const POLICY =
  "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'none'";

await rm(outdir, { recursive: true, force: true });
const { outputs } = await Bun.build({
  entrypoints: [join(here, "index.html")],
  outdir,
  target: "browser",
  minify: true,
  // Samples load when they're picked.
  splitting: true,
  define: { "process.env.NODE_ENV": '"production"' },
  plugins: [tailwind],
});

const page = join(outdir, "index.html");
const html = new HTMLRewriter()
  .on("head", {
    element(head) {
      head.prepend(`<meta http-equiv="Content-Security-Policy" content="${POLICY}" />`, {
        html: true,
      });
    },
  })
  .transform(await Bun.file(page).text());
await Bun.write(page, html);

// The config schema for editors, and the licences.
await Bun.write(join(outdir, "schema/v1.json"), `${JSON.stringify(configJsonSchema(), null, 2)}\n`);
await Bun.write(join(outdir, "LICENSE.txt"), Bun.file(join(root, "LICENSE")));
await Bun.write(
  join(outdir, "THIRD_PARTY_NOTICES.txt"),
  Bun.file(join(root, "THIRD_PARTY_NOTICES.md")),
);

for (const { path, size } of outputs) {
  process.stdout.write(`${relative(outdir, path)}  ${(size / 1024).toFixed(1)} KB\n`);
}
