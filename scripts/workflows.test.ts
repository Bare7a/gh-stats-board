import { describe, expect, test } from "bun:test";
import { join } from "node:path";

import { CONFIG_PATH, METRICS, parseConfig } from "@gh-stats-board/core";
import { YAML } from "bun";

import { ROOT } from "./generate";

interface Step {
  uses?: string;
  run?: string;
  with?: Record<string, string>;
}
interface Workflow {
  permissions?: Record<string, string>;
  jobs: Record<string, { uses?: string; steps?: Step[]; "timeout-minutes"?: number }>;
}

const folder = join(ROOT, ".github/workflows");
const names = [...new Bun.Glob("*.yml").scanSync(folder)].toSorted();
const read = (name: string) => Bun.file(join(folder, name)).text();

test("there are three", () => {
  expect(names).toEqual(["ci.yml", "pages.yml", "release.yml"]);
});

describe.each(names)("%s", (name) => {
  test("only takes the permissions it names, and doesn't run forever", async () => {
    const workflow = YAML.parse(await read(name)) as Workflow;
    expect(workflow.permissions?.contents).toBe("read");
    for (const job of Object.values(workflow.jobs)) {
      if (job.uses === undefined) expect(job["timeout-minutes"]).toBeLessThanOrEqual(15);
    }
  });

  test("pins actions from outside GitHub to a commit", async () => {
    for (const [, action, version] of (await read(name)).matchAll(/uses: ([^@\s]+)@(\S+)/g)) {
      expect(version).toMatch(
        action?.startsWith("actions/") === true ? /^v\d+$/ : /^[0-9a-f]{40}$/,
      );
    }
  });

  test("never pastes anything into a script", async () => {
    const workflow = YAML.parse(await read(name)) as Workflow;
    const scripts = Object.values(workflow.jobs).flatMap(({ steps = [] }) =>
      steps.flatMap(({ run }) => run ?? []),
    );
    for (const script of scripts) expect(script).not.toContain("${{");
  });

  test("uses the Bun version of this repo", async () => {
    const workflow = YAML.parse(await read(name)) as Workflow;
    const setups = Object.values(workflow.jobs)
      .flatMap(({ steps = [] }) => steps)
      .filter(({ uses }) => uses?.startsWith("oven-sh/setup-bun") === true);
    expect(setups).not.toBeEmpty();
    for (const step of setups) expect(step.with).toEqual({ "bun-version-file": "package.json" });
  });
});

interface FormField {
  type: string;
  id?: string;
  attributes: { label: string; options?: (string | { label: string })[] };
}

describe("the forms for issues", () => {
  const readForm = async (name: string) =>
    YAML.parse(await Bun.file(join(ROOT, ".github/ISSUE_TEMPLATE", name)).text());

  test.each(["bug_report.yml", "feature_request.yml"])(
    "%s is one that GitHub takes",
    async (name) => {
      const form = (await readForm(name)) as Record<string, string> & { body: FormField[] };
      expect(form.name).toBeString();
      expect(form.description).toBeString();
      const ids = form.body.map(({ id = "" }) => id);
      expect(new Set(ids).size).toBe(ids.length);
      for (const { type, id, attributes } of form.body) {
        expect(["input", "textarea", "dropdown", "checkboxes"]).toContain(type);
        expect(id).toMatch(/^[\w-]+$/);
        expect(attributes.label).not.toBeEmpty();
        expect(attributes.options !== undefined).toBe(type === "dropdown" || type === "checkboxes");
      }
    },
  );

  test("lead to pages that exist", async () => {
    const { contact_links: links } = (await readForm("config.yml")) as {
      contact_links: { url: string }[];
    };
    for (const { url } of links) {
      const [, path] = /\/blob\/master\/(.+)$/.exec(url) ?? [];
      if (path === undefined) expect(url).toEndWith("/security/advisories/new");
      else expect(await Bun.file(join(ROOT, path)).exists()).toBeTrue();
    }
  });
});

test("the board that CI draws shows everything there is", async () => {
  const result = parseConfig(await Bun.file(join(ROOT, ".github/ci-board.yml")).text());
  if ("problems" in result) throw new Error(result.problems[0]?.message);
  const { contributions, metrics, languages, output } = result.config;
  expect(contributions && contributions.show).toHaveLength(4);
  expect(metrics && metrics.toSorted()).toEqual(METRICS.toSorted());
  expect(languages && languages.limit).toBe(10);
  expect(output.phone).toBeTrue();
  // Not the usual place, or this would look like a profile repo.
  expect(await Bun.file(join(ROOT, CONFIG_PATH)).exists()).toBeFalse();
});
