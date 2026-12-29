import { describe, expect, test } from "bun:test";

import { CONFIG_PATH, readmeSnippet, TOKEN_SECRET, workflowYaml } from "@gh-stats-board/core";
import { YAML } from "bun";

import { config } from "./helpers";

interface Workflow {
  on: { push: { paths: string[] }; schedule: { cron: string }[]; workflow_dispatch: null };
  permissions: Record<string, string>;
  concurrency: { group: string };
  jobs: { update: { steps: { uses: string; with?: Record<string, string> }[] } };
}

const TIME = { hour: 1, minute: 2 };

describe("the workflow", () => {
  test("runs on a schedule, by hand, and when the config or the workflow changes", () => {
    const workflow = YAML.parse(workflowYaml(config({}), { hour: 23, minute: 5 })) as Workflow;
    expect(workflow.on).toEqual({
      push: { paths: [CONFIG_PATH, ".github/workflows/update-stats.yml"] },
      schedule: [{ cron: "5 23 * * *" }],
      workflow_dispatch: null,
    });
    expect(workflow.permissions).toEqual({ contents: "write" });
    expect(workflow.jobs.update.steps).toEqual([
      { uses: "actions/checkout@v7" },
      { uses: "Bare7a/gh-stats-board@v1" },
    ]);
  });

  test("explains the odd time, and what GitHub calls the button", () => {
    const yaml = workflowYaml(config({}), { hour: 1, minute: 41 });
    expect(yaml).toContain(
      '    # Every day at 01:41 UTC. GitHub is less busy at odd times.\n    - cron: "41 1 * * *"\n',
    );
    expect(yaml).toContain(
      '  # By hand, with the "Run workflow" button in the Actions tab.\n  workflow_dispatch:\n',
    );
  });

  test("a config's name is taken literally, whatever GitHub's patterns make of it", () => {
    const path = "config/[me]+what?!*.yml";
    const workflow = YAML.parse(workflowYaml(config({}), TIME, path)) as Workflow;
    expect(workflow.on.push.paths[0]).toBe("config/\\[me\\]\\+what\\?\\!\\*.yml");
    expect(workflow.jobs.update.steps[1]?.with).toEqual({ config: path });
  });

  test.each(["stats.yml", "config/my board.yml", "- odd: #name.yml", "123"])(
    "follows a config at %s",
    (path) => {
      const workflow = YAML.parse(workflowYaml(config({}), TIME, path)) as Workflow;
      expect(workflow.on.push.paths[0]).toBe(path);
      expect(workflow.jobs.update.steps[1]?.with).toEqual({ config: path });
    },
  );

  test("hands over the user's own token when the board counts private work, and only then", () => {
    const inputs = (file: object, path?: string) => {
      const workflow = YAML.parse(workflowYaml(config(file), TIME, path)) as Workflow;
      return workflow.jobs.update.steps[1]?.with;
    };
    const token = `\${{ secrets.${TOKEN_SECRET} }}`;
    expect(inputs({ count_private: true })).toEqual({ token });
    expect(inputs({ count_private: true }, "stats.yml")).toEqual({ config: "stats.yml", token });
    expect(inputs({ count_private: false })).toBeUndefined();
    // Nothing on this one can be private.
    const followers = { contributions: false, metrics: ["followers"], languages: false };
    expect(inputs({ count_private: true, ...followers })).toBeUndefined();
    // GitHub refuses secrets that start like its own.
    expect(TOKEN_SECRET).toMatch(/^(?!GITHUB_)[A-Z][A-Z0-9_]*$/);
  });
});

describe("the README snippet", () => {
  /** What a browser makes of it. */
  async function read(html: string) {
    const found: Record<string, string>[] = [];
    await new HTMLRewriter()
      .on("source, img", {
        element: (element) => {
          found.push({ tag: element.tagName, ...Object.fromEntries(element.attributes) });
        },
      })
      .transform(new Response(html))
      .text();
    return found;
  }

  test("follows the visitor's theme, and falls back to the light board", () => {
    expect(readmeSnippet(config({ username: "octocat" }))).toBe(`<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/gh-stats-board/dark.svg">
  <img alt="GitHub stats for octocat" src="assets/gh-stats-board/light.svg">
</picture>
`);
  });

  test("offers four boards with a phone version", () => {
    expect(readmeSnippet(config({ username: "octocat", output: { phone: true } }))).toBe(`<picture>
  <source media="(prefers-color-scheme: dark) and (min-width: 600px)" srcset="assets/gh-stats-board/dark.svg">
  <source media="(prefers-color-scheme: dark)" srcset="assets/gh-stats-board/dark-phone.svg">
  <source media="(min-width: 600px)" srcset="assets/gh-stats-board/light.svg">
  <img alt="GitHub stats for octocat" src="assets/gh-stats-board/light-phone.svg">
</picture>
`);
  });

  test("takes its paths from the config", async () => {
    const output = { dark: "img/night.svg", light: "img/day.svg" };
    expect(await read(readmeSnippet(config({ output })))).toEqual([
      { tag: "source", media: "(prefers-color-scheme: dark)", srcset: "img/night.svg" },
      { tag: "img", alt: "GitHub stats", src: "img/day.svg" },
    ]);
  });

  test("offers the phone board to small screens, whatever theme someone picked on GitHub", async () => {
    const output = { dark: "dark.svg", light: "light.svg", phone: true };
    const elements = await read(readmeSnippet(config({ output })));
    type Theme = "dark" | "light";

    /** What a visitor gets. For a theme picked on GitHub, its rules become "always" or "never". */
    const pick = (setting: Theme | "auto", device: Theme, width: number) => {
      for (const { tag, media = "", srcset, src } of elements) {
        if (tag === "img") return src;
        const scheme = /prefers-color-scheme: (dark|light)/.exec(media)?.[1];
        const minWidth = Number(/min-width: (\d+)px/.exec(media)?.[1] ?? 0);
        const matches =
          scheme !== undefined && setting !== "auto"
            ? scheme === setting
            : (scheme === undefined || scheme === device) && width >= minWidth;
        if (matches) return srcset;
      }
      return undefined;
    };

    for (const device of ["dark", "light"] as const) {
      expect(pick("auto", device, 1440)).toBe(`${device}.svg`);
      expect(pick("auto", device, 390)).toBe(`${device}-phone.svg`);
      expect(pick("light", device, 1440)).toBe("light.svg");
      expect(pick("light", device, 390)).toBe("light-phone.svg");
      expect(pick("dark", device, 1440)).toBe("dark.svg");
      // The one case GitHub doesn't let us get right.
      expect(pick("dark", device, 390)).toBe("dark.svg");
    }
  });

  test("survives paths that would split a srcset or end an attribute", async () => {
    const output = { dark: "my, board/it's 100% dark.svg", light: "ünï/&.svg" };
    const [source, image] = await read(readmeSnippet(config({ output })));
    expect(source?.srcset).toBe("my%2C%20board/it&#39;s%20100%25%20dark.svg");
    expect(image?.src).toBe("%C3%BCn%C3%AF/%26.svg");
  });
});
