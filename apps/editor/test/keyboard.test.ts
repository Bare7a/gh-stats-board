import { describe, expect, test } from "bun:test";

import { presetConfig } from "@gh-stats-board/core";

import { toHash } from "../src/link";
import { FIND, serveSite, Visitor } from "./visitor";

serveSite();

describe("with only a keyboard", () => {
  test("metrics can be put in another order", async () => {
    await using visitor = await Visitor.open();
    await visitor.focus("Move Stars down");
    await visitor.view.press("Enter");
    await visitor.view.press("Space");
    await visitor.untilText("Stars is now number 3 of 8");
    expect((await visitor.exportedConfig()).metrics).toEqual([
      "commits",
      "pull_requests",
      "stars",
      "merged_pull_requests",
      "issues",
      "repositories",
      "followers",
      "account_age",
    ]);
  });

  test("so can the sections, as long as there are two to swap", async () => {
    await using visitor = await Visitor.open();
    const order = async () => (await visitor.exportedConfig()).order;
    await visitor.focus("Move Languages up");
    await visitor.view.press("Enter");
    await visitor.untilText("Languages is now number 2 of 3");
    expect(await visitor.focused()).toBe("Move Languages up");
    expect(await order()).toEqual(["contributions", "languages", "metrics"]);

    // A hidden one isn't in the way.
    await visitor.click("Show contributions");
    await visitor.focus("Move Metrics up");
    await visitor.view.press("Enter");
    await visitor.untilText("Metrics is now number 1 of 2");
    expect(await order()).toEqual(["contributions", "metrics", "languages"]);
    await visitor.click("Show languages");
    expect(await visitor.text()).not.toContain("Order");
  });

  test("the focus stays where it is, even at the end of the list", async () => {
    await using visitor = await Visitor.open();
    await visitor.focus("Move Commits up");
    await visitor.view.press("Enter");
    expect(await visitor.focused()).toBe("Move Commits up");
    await visitor.view.press("Enter");
    expect(await visitor.focused()).toBe("Move Commits up");
    const { metrics } = await visitor.exportedConfig();
    expect(metrics && metrics.slice(0, 2)).toEqual(["commits", "stars"]);
  });

  test("ticking a metric on or off keeps the focus on it, and says what happened", async () => {
    await using visitor = await Visitor.open();
    await visitor.focus("Stars");
    await visitor.view.press("Space");
    await visitor.untilText("Stars taken off the board");
    expect(await visitor.focused()).toBe("Stars");
    await visitor.view.press("Space");
    await visitor.untilText("Stars added as number 8");
    expect(await visitor.focused()).toBe("Stars");
    const { metrics } = await visitor.exportedConfig();
    expect(metrics && metrics.at(-1)).toBe("stars");
  });

  test("the focus stays on the screen when its item moves away", async () => {
    await using visitor = await Visitor.open();
    await visitor.resize(1366, 600);
    const isInView = () =>
      visitor.run<boolean>(`(() => {
        const { top, bottom } = document.activeElement.getBoundingClientRect();
        return top >= 0 && bottom <= innerHeight;
      })()`);
    await visitor.focus("Move Stars down");
    for (let step = 2; step <= 8; step += 1) {
      await visitor.view.press("Enter");
      await visitor.untilText(`Stars is now number ${step} of 8`);
      expect(await isInView()).toBeTrue();
    }
    await visitor.focus("Commits");
    await visitor.view.press("Space");
    await visitor.untilText("Commits taken off the board");
    expect(await isInView()).toBeTrue();
  });

  test("the order of the page is the order on the screen, in any window", async () => {
    await using visitor = await Visitor.open();
    const parts = `[
      document.querySelector("header"),
      ...document.querySelectorAll("main > *"),
      document.querySelector("footer"),
    ].map((part) => {
      const { left, top } = part.getBoundingClientRect();
      const title = part.querySelector("h1, h2")?.innerText ?? part.localName;
      return { title, left: Math.round(left), top: Math.round(top) };
    })`;
    type Part = { title: string; left: number; top: number };
    const titles = (list: Part[]) => list.map(({ title }) => title);

    const wide = await visitor.run<Part[]>(parts);
    const [title, controls, preview, files, footer] = wide;
    expect(titles(wide)).toEqual([
      "gh-stats-board",
      "Start from a preset",
      "Preview",
      "Put it on your profile",
      "footer",
    ]);
    // Settings on the left, everything else beside them.
    expect(controls?.top).toBe(preview?.top as number);
    expect(controls?.left).toBeLessThan(preview?.left ?? 0);
    expect([files?.left, footer?.left]).toEqual([preview?.left, preview?.left]);
    expect(title?.top).toBe(0);

    await visitor.resize(390);
    // The page follows the window a moment later.
    await visitor.until("document.querySelector('main h2').innerText === 'Preview'");
    const narrow = await visitor.run<Part[]>(parts);
    expect(titles(narrow)).toEqual([
      "gh-stats-board",
      "Preview",
      "Start from a preset",
      "Put it on your profile",
      "footer",
    ]);
    const tops = narrow.map(({ top }) => top);
    expect(tops).toEqual(tops.toSorted((a, b) => a - b));
    expect(new Set(narrow.map(({ left }) => left))).toEqual(new Set([0]));
  });

  test("what's chosen can still be seen in Windows' high contrast mode", async () => {
    await using visitor = await Visitor.open();
    await visitor.view.cdp("Emulation.setEmulatedMedia", {
      features: [{ name: "forced-colors", value: "active" }],
    });
    // The system's colours replace ours, so something else has to show it.
    const looks = await visitor.run<Record<string, [string, string]>>(`(() => {
      const find = ${FIND};
      const look = (element) => {
        const { borderWidth, borderColor, backgroundColor } = getComputedStyle(element);
        return [borderWidth, borderColor, backgroundColor].join(" ");
      };
      const choice = (name) => look(find(name).closest("label"));
      return {
        choices: [choice("Developer"), choice("Minimal")],
        tabs: [look(find("1. Config")), look(find("2. Workflow"))],
        switches: [look(find("Show metrics")), look(find("Phone version"))],
      };
    })()`);
    for (const [chosen, other] of Object.values(looks)) expect(chosen).not.toBe(other);
  });

  test("settings are folded away until they're needed", async () => {
    await using visitor = await Visitor.open();
    // Only what everyone needs is open.
    expect(await visitor.isVisible("GitHub username")).toBeTrue();
    expect(await visitor.isVisible("Compact")).toBeFalse();
    expect(await visitor.note("Layout")).toBe("Arrangement, order, width and a version for phones");
    const height = await visitor.run<number>(
      `(${FIND})("Layout").closest("section").parentElement.scrollHeight`,
    );
    expect(height).toBeLessThan(1000);

    await visitor.focus("Layout");
    await visitor.view.press("Enter");
    expect(await visitor.isVisible("Compact")).toBeTrue();
    expect(await visitor.focused()).toBe("Layout");
    expect(await visitor.note("Layout")).toBe("");
    await visitor.view.press("Space");
    expect(await visitor.isVisible("Compact")).toBeFalse();
  });

  test("a section that's off the board has nothing to unfold", async () => {
    await using visitor = await Visitor.open();
    await visitor.click("Languages");
    expect(await visitor.isVisible("Percentages")).toBeTrue();
    await visitor.click("Show languages");
    expect(await visitor.note("Languages")).toBe("Not on your board");
    await visitor.focus("Languages");
    await visitor.view.press("Enter");
    expect(await visitor.run<string>(`(${FIND})("Languages").ariaExpanded`)).toBe("false");
    // Back the way it was left.
    await visitor.click("Show languages");
    expect(await visitor.isVisible("Percentages")).toBeTrue();
  });

  test("a warning about colours shows even while they're folded away", async () => {
    const config = presetConfig("developer");
    config.theme.dark = { text: "#222222" };
    await using visitor = await Visitor.open(toHash(config));
    expect(await visitor.isVisible("Gruvbox")).toBeFalse();
    expect(await visitor.text()).toContain("Some text may be hard to read");
  });

  test("choices and tabs take arrow keys", async () => {
    await using visitor = await Visitor.open();
    await visitor.focus("Developer");
    await visitor.view.press("ArrowRight");
    await visitor.link(presetConfig("maintainer"));
    await visitor.focus("1. Config");
    await visitor.view.press("ArrowRight");
    expect(await visitor.focused()).toBe("2. Workflow");
    await visitor.view.press("ArrowLeft");
    await visitor.view.press("ArrowLeft");
    expect(await visitor.focused()).toBe("3. README");
    // That's how to go back a page.
    const isLeftAlone = await visitor.run<boolean>(
      `document.activeElement.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", altKey: true, bubbles: true, cancelable: true }))`,
    );
    expect(isLeftAlone).toBeTrue();
    expect(await visitor.focused()).toBe("3. README");
  });

  test("everything can be reached, and has a name for screen readers", async () => {
    await using visitor = await Visitor.open(
      toHash({ ...presetConfig("developer"), username: "octocat" }),
    );
    // Everything has to be unfolded for this.
    for (const title of ["Layout", "Contributions", "Metrics", "Languages", "Repos and files"]) {
      await visitor.click(title);
    }
    await visitor.click("Change colours");
    const { nodes } = await visitor.view.cdp<{
      nodes: { ignored: boolean; role?: { value: string }; name?: { value: string } }[];
    }>("Accessibility.getFullAXTree");
    const roles = [
      "button",
      "link",
      "textbox",
      "checkbox",
      "radio",
      "switch",
      "slider",
      "combobox",
      "tab",
      "image",
    ];
    const controls = nodes.filter(
      (node) => !node.ignored && roles.includes(node.role?.value ?? ""),
    );
    expect(controls.length).toBeGreaterThan(80);
    expect(controls.filter((node) => (node.name?.value ?? "").trim() === "")).toEqual([]);
    const landmarks = nodes.filter(({ ignored }) => !ignored).map(({ role }) => role?.value);
    expect(landmarks).toContain("main");

    // Tab once around the page.
    await visitor.focus("Open a config…");
    const stops = new Set<string>();
    const here = `(({ tagName, innerText, ariaLabel, role, type }, all) =>
      [all.indexOf(document.activeElement), tagName, role, type, ariaLabel ?? innerText].join(" ")
    )(document.activeElement, [...document.querySelectorAll("*")])`;
    const start = await visitor.run<string>(here);
    for (let count = 0; count < 200; count += 1) {
      await visitor.view.press("Tab");
      const stop = await visitor.run<string>(here);
      stops.add(stop);
      if (stop === start) break;
    }
    const reached = [...stops].join("\n");
    for (const part of [
      "Open a config",
      "Move Stars down",
      " tab ",
      " range ",
      " SELECT ",
      " SUMMARY ",
      " PRE ",
      "Source code",
    ]) {
      expect(reached).toContain(part);
    }
  });
});
