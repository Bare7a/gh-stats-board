import { describe, expect, test } from "bun:test";
import { dirname, join } from "node:path";

import {
  METRICS,
  parseConfig,
  presetConfig,
  resolveConfig,
  TOKEN_PERMISSIONS,
  TOKEN_SECRET,
  workflowYaml,
} from "@gh-stats-board/core";

import { generateFiles, ROOT } from "./generate";

test("everything that's generated is up to date", async () => {
  const stale: string[] = [];
  for (const [path, content] of generateFiles()) {
    const file = Bun.file(join(ROOT, path));
    if (!(await file.exists()) || (await file.text()) !== content) stale.push(path);
  }
  // If this fails, run `bun run generate`.
  expect(stale).toEqual([]);
});

describe("the docs", () => {
  const readDocs = async () => {
    const pages = new Map<string, string>();
    for (const pattern of ["*.md", "docs/*.md"]) {
      for await (const path of new Bun.Glob(pattern).scan(ROOT)) {
        pages.set(path.replaceAll("\\", "/"), await Bun.file(join(ROOT, path)).text());
      }
    }
    // A pattern that finds nothing proves nothing.
    expect([...pages.keys()]).toContainValues(["README.md", "docs/config.md", "docs/looks.md"]);
    return pages;
  };

  /** The anchor GitHub gives a heading. */
  const anchorOf = (heading: string) =>
    heading
      .toLowerCase()
      .replace(/[^\p{Letter}\p{Number}\s_-]/gu, "")
      .trim()
      .replaceAll(" ", "-");

  test("only link to pages, headings and pictures that exist", async () => {
    const pages = await readDocs();
    const broken: string[] = [];
    for (const [page, text] of pages) {
      const prose = text.replace(/^```[\s\S]*?^```/gm, "");
      const links = [
        ...[...prose.matchAll(/\]\(([^)\s]+)\)/g)].map((match) => match[1] ?? ""),
        ...[...prose.matchAll(/(?:src|srcset|href)="([^"]+)"/g)].map((match) => match[1] ?? ""),
      ].filter((link) => !/^(?:https?:|mailto:)/.test(link));
      for (const link of links) {
        const [path = "", anchor] = link.split("#");
        const target = path === "" ? page : join(dirname(page), path).replaceAll("\\", "/");
        if (!(await Bun.file(join(ROOT, target)).exists())) broken.push(`${page}: ${link}`);
        if (anchor === undefined || !target.endsWith(".md")) continue;
        const headings = [...(pages.get(target) ?? "").matchAll(/^#+ (.+)$/gm)];
        if (!headings.some((match) => anchorOf(match[1] ?? "") === anchor)) {
          broken.push(`${page}: ${link}`);
        }
      }
    }
    expect(broken).toEqual([]);
  });

  test("have what messages link to", async () => {
    const pages = await readDocs();
    const links: string[] = [];
    for await (const path of new Bun.Glob("{packages,apps}/*/src/**/*.{ts,tsx}").scan(ROOT)) {
      const source = await Bun.file(join(ROOT, path)).text();
      links.push(
        ...[...source.matchAll(/blob\/master\/(docs\/[\w#./-]+)/g)].map((match) => match[1] ?? ""),
      );
    }
    expect(links).not.toBeEmpty();
    for (const link of links) {
      const [path = "", anchor] = link.split("#");
      const headings = [...(pages.get(path) ?? "").matchAll(/^#+ (.+)$/gm)];
      expect(headings.map((match) => anchorOf(match[1] ?? ""))).toContain(anchor as string);
    }
  });

  test("tell people to make the token that the code asks for", async () => {
    const page = (await readDocs()).get("docs/action.md") ?? "";
    const [link = ""] = /https:\/\/github\.com\/settings\/tokens\/new[^)]+/.exec(page) ?? [];
    const permissions = [...TOKEN_PERMISSIONS.everything];
    expect(new URL(link).searchParams.get("scopes")?.split(",")).toEqual(permissions);
    expect(page).toContain(`save the token as \`${TOKEN_SECRET}\``);
    const workflow = workflowYaml(resolveConfig({ version: 1, count_private: true }), {
      hour: 1,
      minute: 2,
    });
    const step = workflow.slice(workflow.indexOf("      - uses: Bare7a/"));
    expect(page).toContain(step.replace(/^ {3}/gm, ""));
  });

  test("show examples that work", async () => {
    const pages = await readDocs();
    const time = { hour: 4, minute: 37 };
    expect(pages.get("docs/action.md")).toContain(workflowYaml(presetConfig("developer"), time));
    const examples = [...pages.values()]
      .flatMap((text) => [...text.matchAll(/^```yaml\n([\s\S]*?)^```$/gm)])
      .map((match) => match[1] ?? "")
      // Workflows and steps of them aren't configs.
      .filter((yaml) => !/^(?:name:|- )/.test(yaml));
    expect(examples.length).toBeGreaterThanOrEqual(5);
    for (const yaml of examples) {
      const complete = yaml.includes("version:") ? yaml : `version: 1\n${yaml}`;
      expect([yaml, parseConfig(complete)]).toEqual([
        yaml,
        { config: expect.any(Object) as never },
      ]);
    }
  });

  test("name every metric, preset picture and command", async () => {
    const pages = await readDocs();
    expect(pages.get("README.md")).toContain(`${METRICS.length} metrics`);
    for (const metric of METRICS)
      expect(pages.get("docs/config.md")).toContain(`| \`${metric}\` |`);
    const help = Bun.spawnSync([process.execPath, "packages/cli/src/main.ts", "--help"], {
      cwd: ROOT,
    });
    const commands = [...help.stdout.toString().matchAll(/^ {2}([a-z]+(?: [a-z]+)?) {2,}\S/gm)];
    expect(commands.length).toBe(8);
    for (const [, command] of commands)
      expect(pages.get("docs/cli.md")).toContain(`| \`${command}\` |`);
    for (const [, option] of help.stdout.toString().matchAll(/^ {2}(--[a-z-]+)/gm)) {
      if (option !== "--help") expect(pages.get("docs/cli.md")).toContain(option as string);
    }
  });

  test("list every package that ships in the notices", async () => {
    const notices = await Bun.file(join(ROOT, "THIRD_PARTY_NOTICES.md")).text();
    for (const path of ["packages/core", "packages/github", "packages/cli", "apps/editor"]) {
      const manifest = (await Bun.file(join(ROOT, path, "package.json")).json()) as {
        dependencies?: Record<string, string>;
      };
      for (const name of Object.keys(manifest.dependencies ?? {})) {
        if (!name.startsWith("@gh-stats-board/")) expect(notices).toContain(name);
      }
    }
  });
});
