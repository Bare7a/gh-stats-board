import { describe, expect, test } from "bun:test";

import { type Config, presetConfig } from "@gh-stats-board/core";

import { toHash } from "../src/link";
import { FIND, serveSite, Visitor } from "./visitor";

serveSite();

describe("coming back", () => {
  const own: Config = {
    ...presetConfig("contributor"),
    username: "octocat",
    metrics: ["followers", "stars"],
    theme: { ...presetConfig("contributor").theme, name: "catppuccin", light: { text: "#000000" } },
  };

  test("an exported config reopens as the same board", async () => {
    await using first = await Visitor.open(toHash(own));
    const boards = await first.boards();
    const yaml = await first.exported("1. Config");

    await using second = await Visitor.open();
    expect(await second.boards()).not.toEqual(boards);
    await second.click("Open a config…");
    await second.click("Config");
    await second.view.type(yaml);
    await second.click("Open");
    await second.until("document.querySelector('dialog') === null");
    expect(await second.focused()).toBe("Open a config…");
    expect(await second.exportedConfig()).toEqual(own);
    expect(await second.boards()).toEqual(boards);
  });

  test("the link in the address bar always holds the current board", async () => {
    await using visitor = await Visitor.open();
    await visitor.link(presetConfig("developer"));
    await visitor.click("Minimal");
    await visitor.fill("GitHub username", "octocat");
    const config = { ...presetConfig("minimal"), username: "octocat" };
    const link = await visitor.link(config);
    await using other = await Visitor.open(link);
    expect(await other.exportedConfig()).toEqual(config);
  });

  test("work is saved, and someone else's link doesn't take its place", async () => {
    await using visitor = await Visitor.open();
    const visit = async (hash: string) => {
      await visitor.view.navigate("about:blank");
      await visitor.goTo(hash);
      return visitor.exportedConfig();
    };
    await visitor.click("Maintainer");
    await visitor.click("Gruvbox");
    const work = await visitor.exportedConfig();
    expect(await visit("")).toEqual(work);

    expect(await visit(toHash(own))).toEqual(own);
    expect(await visitor.text()).toContain("This board came with a link.");
    expect(await visit("")).toEqual(work);

    // Changing it makes it yours.
    await visit(toHash(own));
    await visitor.click("Compact");
    expect(await visitor.text()).not.toContain("This board came with a link.");
    expect(await visit("")).toMatchObject({ username: "octocat", layout: "compact" });
    await visitor.click("Bring it back");
    expect(await visitor.exportedConfig()).toEqual(work);
  });

  test("a reload right after a change shows the change", async () => {
    await using visitor = await Visitor.open();
    await visitor.link(presetConfig("developer"));
    await Bun.sleep(300);
    await visitor.run(
      `void ((${FIND})("Compact").click(), window.isOld = true, location.reload())`,
    );
    await visitor.until("!window.isOld && document.querySelector('section img')?.complete");
    expect((await visitor.exportedConfig()).layout).toBe("compact");
    expect(await visitor.text()).not.toContain("This board came with a link.");
    expect(await visitor.text()).not.toContain("Bring it back");
  });

  test("two open tabs don't throw away each other's work", async () => {
    await using one = await Visitor.open();
    await using other = await Visitor.open();
    await other.click("Compact");
    const work = await other.exportedConfig();
    await one.click("Detailed");
    await one.click("Bring it back");
    expect(await one.exportedConfig()).toEqual(work);
  });

  test("going back to your own board brings back all of it, with the groups you had open", async () => {
    await using visitor = await Visitor.open();
    await visitor.focus("Move Stars down");
    await visitor.view.press("Enter");
    const { metrics } = await visitor.exportedConfig();
    await visitor.click("Show metrics");
    const mine = await visitor.link(await visitor.exportedConfig());
    const paste = (hash: string) => visitor.run(`void (location.hash = ${JSON.stringify(hash)})`);
    await visitor.click("Layout");
    await paste(toHash(own));
    await visitor.untilText("octocat/octocat");
    expect(await visitor.isVisible("Compact")).toBeTrue();
    await paste(mine);
    await visitor.until("!document.body.innerText.includes('octocat/octocat')");
    await visitor.click("Show metrics");
    expect((await visitor.exportedConfig()).metrics).toEqual(metrics);
  });

  test("someone else's board stays theirs while nothing about it changes", async () => {
    await using visitor = await Visitor.open(toHash(own));
    await visitor.click("Width in px, from 320 to 1200");
    await visitor.view.press("End");
    await visitor.view.type("9");
    await visitor.untilText("Pick a whole number from 320 to 1200.");
    expect(await visitor.text()).toContain("This board came with a link.");
  });

  test("a link pasted into an open tab is opened too", async () => {
    await using visitor = await Visitor.open();
    await visitor.run(`void (location.hash = ${JSON.stringify(toHash(own))})`);
    await visitor.untilText("octocat/octocat");
    expect(await visitor.exportedConfig()).toEqual(own);

    // Also while a broken one is open.
    const broken = (yaml: string) => `#config=${Buffer.from(yaml).toString("base64url")}`;
    const paste = (hash: string) => visitor.run(`void (location.hash = ${JSON.stringify(hash)})`);
    const box = "document.querySelector('dialog textarea')";
    await paste(broken("version: 1\nwidth: 5\n"));
    await visitor.until(`${box}?.value.includes("width: 5")`);
    await paste(broken("version: 1\nwidth: 6\n"));
    await visitor.until(`${box}?.value.includes("width: 6")`);
    await paste(toHash(presetConfig("minimal")));
    await visitor.until("document.querySelector('dialog') === null");
    expect(await visitor.exportedConfig()).toEqual(presetConfig("minimal"));

    // Cancel brings the address back to this board.
    await paste(broken("version: 1\nwidth: 7\n"));
    await visitor.until(`${box}?.value.includes("width: 7")`);
    await visitor.click("Cancel");
    await visitor.link(presetConfig("minimal"));
  });

  test("a link isn't lost when it's pasted just as the address changes by itself", async () => {
    await using visitor = await Visitor.open();
    await visitor.run(`(() => {
      // The first change is there at once, and the second one waits.
      for (const layout of ["Compact", "Detailed"]) (${FIND})(layout).click();
      const paste = () => void (location.hash = ${JSON.stringify(toHash(own))});
      scheduler.postTask(paste, { priority: "user-blocking" });
      // Busy, so the address is overdue when the link comes in.
      for (const start = performance.now(); performance.now() - start < 400; );
    })()`);
    await visitor.untilText("octocat/octocat");
    expect(await visitor.exportedConfig()).toEqual(own);
  });

  test("problems show up next to their line, and nothing in a config can run", async () => {
    const yaml = `version: 1
theme:
  dark:
    text: '"/><script>window.ran = true</script>'
layout: wide
`;
    const hash = `#config=${Buffer.from(yaml).toString("base64url")}`;
    await using visitor = await Visitor.open(hash);
    const problems = await visitor.run<{ top: number; text: string }[]>(
      `[...document.querySelectorAll("[data-testid=line-problem]")].map((element) => ({
        top: element.getBoundingClientRect().top - document.querySelector("textarea").getBoundingClientRect().top,
        text: element.textContent,
      }))`,
    );
    problems.sort((a, b) => a.top - b.top);
    expect(problems.map(({ top }) => Math.round(top))).toEqual([8 + 3 * 20, 8 + 4 * 20]);
    expect(problems[1]?.text).toBe('layout is "wide". It has to be default, compact or detailed.');
    expect(await visitor.run<boolean>("'ran' in window")).toBeFalse();
    // Fixing it is enough to open it.
    expect(
      await visitor.run<boolean>("document.querySelector('dialog [type=submit]').disabled"),
    ).toBeTrue();
    await visitor.fill("Config", "version: 1\npreset: minimal\n");
    await visitor.click("Open");
    expect(await visitor.exportedConfig()).toEqual(presetConfig("minimal"));
  });

  test("a preset can be undone after it replaced your changes", async () => {
    await using visitor = await Visitor.open(toHash(own));
    await visitor.click("Minimal");
    await visitor.click("Bring it back");
    expect(await visitor.focused()).toStartWith("Contributor");
    expect(await visitor.exportedConfig()).toEqual(own);
    await visitor.click("Back to Contributor");
    expect(await visitor.focused()).toStartWith("Contributor");
    expect(await visitor.exportedConfig()).toEqual({
      ...presetConfig("contributor"),
      username: "octocat",
    });
  });
});
