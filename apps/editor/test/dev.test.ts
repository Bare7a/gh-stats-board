import { expect, setDefaultTimeout, test } from "bun:test";
import { join } from "node:path";

import { scripts } from "../../../package.json";

const ROOT = join(import.meta.dir, "../../..");

setDefaultTimeout(30_000);

test("`bun run dev` serves the editor, and watches everything it's made of", async () => {
  // Without `bun run`, which would leave the server behind.
  const [, ...args] = scripts.dev.split(" ");
  const server = Bun.spawn([process.execPath, ...args, "--port=0"], {
    cwd: ROOT,
    stdout: "pipe",
    stderr: "pipe",
  });
  let output = "";
  const read = async (stream: ReadableStream<Uint8Array>) => {
    for await (const chunk of stream) output += new TextDecoder().decode(chunk);
  };
  const reading = [read(server.stdout), read(server.stderr)];
  const until = async (pattern: RegExp) => {
    for (let tries = 0; tries < 800; tries += 1) {
      const found = pattern.exec(output);
      if (found !== null) return found[0];
      await Bun.sleep(25);
    }
    throw new Error(`Never said ${pattern}:\n${output}`);
  };
  try {
    const url = await until(/http:\/\/localhost:\d+\//);
    const page = await (await fetch(url)).text();
    const [style = ""] = /[^"]+\.css/.exec(page) ?? [];
    // Tailwind has to run too, not only Bun.
    expect(await (await fetch(new URL(style, url))).text()).toContain(".bg-panel");
    await until(/Bundled page/);
    expect(output).not.toContain("will not be watched");
  } finally {
    server.kill();
    await Promise.all([server.exited, ...reading]);
  }
});
