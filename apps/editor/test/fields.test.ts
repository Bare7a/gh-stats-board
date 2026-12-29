import { describe, expect, test } from "bun:test";

import { presetConfig, readmeSnippet } from "@gh-stats-board/core";

import { toHash } from "../src/link";
import { FIND, serveSite, Visitor } from "./visitor";

serveSite();

const own = { ...presetConfig("developer"), username: "octocat" };
const valueOf = (name: string) => `(${FIND})(${JSON.stringify(name)}).value`;

describe("half-typed values", () => {
  test("never end up on the board", async () => {
    await using visitor = await Visitor.open(toHash(own));
    // 350 is valid on the way to 3500.
    await visitor.fill("Width in px, from 320 to 1200", "3500");
    await visitor.untilText("Pick a whole number from 320 to 1200.");
    expect((await visitor.exportedConfig()).width).toBe(846);
    expect(await visitor.run<string>(valueOf("Width in px"))).toBe("846");

    // So is "octo".
    await visitor.fill("GitHub username", "octo cat");
    expect(await visitor.note("GitHub username")).toContain(
      "It has to be a GitHub username, such as octocat.",
    );
    expect(await visitor.exportedConfig()).toEqual(own);
    // The text stays, to be fixed.
    expect(await visitor.run<string>(valueOf("GitHub username"))).toBe("octo cat");
    await visitor.fill("GitHub username", "monalisa");
    expect((await visitor.exportedConfig()).username).toBe("monalisa");
    await visitor.fill("GitHub username", "");
    expect(await visitor.exportedConfig()).toEqual(presetConfig("developer"));
  });

  test("still show while they're folded away", async () => {
    await using visitor = await Visitor.open();
    const note = "Something in here doesn't count yet";
    await visitor.fill("Dark board", "boards/dark.png");
    expect(await visitor.text()).not.toContain(note);
    await visitor.click("Repos and files");
    expect(await visitor.text()).toContain(note);
    expect(await visitor.note("Repos and files")).toContain(note);
    await visitor.fill("Dark board", "boards/dark.svg");
    await visitor.click("Repos and files");
    expect(await visitor.text()).not.toContain(note);
  });

  test("count once what was wrong is fixed somewhere else", async () => {
    await using visitor = await Visitor.open(toHash(own));
    await visitor.fill("Dark board", own.output.light);
    expect(await visitor.note("Dark board")).toContain("are the same file");
    expect(await visitor.exportedConfig()).toEqual(own);
    await visitor.fill("Light board", "./boards//light.svg");
    const output = { dark: own.output.light, light: "boards/light.svg", phone: false };
    expect(await visitor.exportedConfig()).toEqual({ ...own, output });
    // Shown the way it was understood.
    expect(await visitor.run<string>(valueOf("Light board"))).toBe("boards/light.svg");
    expect(await visitor.exported("3. README")).toBe(readmeSnippet({ ...own, output }));
  });

  test("give way to a button, and to another config", async () => {
    await using visitor = await Visitor.open(toHash(own));
    await visitor.fill("Time zone", "Atlantis");
    expect(await visitor.note("Time zone")).toContain("It has to be a time zone name");
    await visitor.click("Use mine");
    const zone = await visitor.run<string>("Intl.DateTimeFormat().resolvedOptions().timeZone");
    expect(await visitor.run<string>(valueOf("Time zone"))).toBe(zone);
    expect(await visitor.note("Time zone")).toBe("Decides when a new day starts.");
    // Now it's set already.
    await visitor.fill("Time zone", "Atlantis");
    await visitor.click("Use mine");
    expect(await visitor.run<string>(valueOf("Time zone"))).toBe(zone);

    // Waits for a change in a config that's gone by then.
    await visitor.fill("Dark board", own.output.light);
    await visitor.click("Open a config…");
    const light = "boards/light.svg";
    const yaml = `version: 1\noutput:\n  dark: ${own.output.dark}\n  light: ${light}\n`;
    await visitor.fill("Config", yaml);
    await visitor.click("Open");
    await visitor.until("document.querySelector('dialog') === null");
    expect((await visitor.exportedConfig()).output).toEqual({
      dark: own.output.dark,
      light,
      phone: false,
    });
    expect(await visitor.run<string>(valueOf("Dark board"))).toBe(own.output.dark);
  });

  test("colours take over only when they're complete", async () => {
    await using visitor = await Visitor.open();
    await visitor.click("Change colours");
    await visitor.fill("Accent", "#ff00f");
    expect(await visitor.note("Accent")).toContain("It has to be a colour written as #rgb");
    // "#ff0" was valid on the way.
    expect(await visitor.exportedConfig()).toEqual(presetConfig("developer"));
    await visitor.fill("Accent", " #ff00ff ");
    expect((await visitor.exportedConfig()).theme.dark).toEqual({ accent: "#ff00ff" });
    // Nothing left to do, but the focus stays.
    await visitor.click("Back to the theme's colours");
    expect(await visitor.focused()).toBe("Back to the theme's colours");
    expect(await visitor.exportedConfig()).toEqual(presetConfig("developer"));
  });

  test("half-typed colours give way to the buttons", async () => {
    await using visitor = await Visitor.open();
    await visitor.click("Change colours");
    const text = await visitor.run<string>(valueOf("Text"));
    await visitor.fill("Accent", "#ff00ff");
    await visitor.fill("Text", "#12");
    await visitor.click("Back to the theme's colours");
    expect(await visitor.run<string>(valueOf("Text"))).toBe(text);

    await visitor.click("Frame");
    await visitor.click("See-through board");
    await visitor.fill("Background", "#12");
    await visitor.click("See-through board");
    expect(await visitor.run<string>(valueOf("Background"))).toBe("#00000000");
  });
});

describe("dragging a metric", () => {
  /** Ends on the list, or nowhere. */
  const drag = (from: string, to: string, dropEffect: "move" | "none") => `(() => {
    const item = (name) => (${FIND})(name).closest("li");
    const dataTransfer = new DataTransfer();
    const fire = (type, target) =>
      target.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer }));
    const dragged = item(${JSON.stringify(from)});
    fire("dragstart", dragged);
    return new Promise((resolve) => setTimeout(() => {
      const isEntered = !fire("dragenter", item(${JSON.stringify(to)}));
      const isAccepted = isEntered && !fire("dragover", dragged.parentElement);
      setTimeout(() => {
        // Only the browser can set this, and only for a drag with a real mouse.
        Object.defineProperty(dataTransfer, "dropEffect", { value: ${JSON.stringify(dropEffect)} });
        fire("dragend", dragged);
        setTimeout(() => resolve(isAccepted), 50);
      }, 50);
    }, 50));
  })()`;

  test("moves it, unless the drag is called off", async () => {
    await using visitor = await Visitor.open();
    await visitor.click("Metrics");
    const metrics = async () => (await visitor.exportedConfig()).metrics;
    const before = await metrics();
    expect(await visitor.run<boolean>(drag("Stars", "Issues", "none"))).toBeTrue();
    expect(await metrics()).toEqual(before);
    await visitor.untilText("Stars is back where it was");

    expect(await visitor.run<boolean>(drag("Stars", "Issues", "move"))).toBeTrue();
    expect(await metrics()).toEqual([
      "commits",
      "pull_requests",
      "merged_pull_requests",
      "issues",
      "stars",
      "repositories",
      "followers",
      "account_age",
    ]);
  });
});
