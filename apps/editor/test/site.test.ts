import { describe, expect, test } from "bun:test";

import { configJsonSchema, presetConfig } from "@gh-stats-board/core";

import { toHash } from "../src/link";
import { requests, serveSite, siteUrl, Visitor } from "./visitor";

serveSite();

describe("the built site", () => {
  test("loads from a subfolder with nothing missing, and asks no other site for anything", async () => {
    requests.length = 0;
    await using visitor = await Visitor.open();
    await visitor.boards();
    expect(requests.length).toBeGreaterThan(3);
    expect(requests.filter(({ status }) => status !== 200)).toEqual([]);
    const loaded = await visitor.run<string[]>(
      "performance.getEntriesByType('resource').map((entry) => entry.name)",
    );
    for (const url of loaded) expect(url).toStartWith(siteUrl());
    expect(visitor.errors).toEqual([]);
  });

  test("couldn't reach another site if it tried", async () => {
    await using visitor = await Visitor.open();
    const attempt = "fetch('https://api.github.com/').then(() => 'reached', () => 'blocked')";
    expect(await visitor.run<string>(attempt)).toBe("blocked");
  });

  test("has a star in its top right corner, on any screen", async () => {
    await using visitor = await Visitor.open();
    for (const width of [1440, 800, 390, 320]) {
      await visitor.resize(width);
      await visitor.until(`(() => {
        const { right, top } = document.querySelector("header a").getBoundingClientRect();
        return document.documentElement.clientWidth - right <= 20 && top < 40;
      })()`);
      const { scrollWidth, clientWidth } = await visitor.run<HTMLElement>(
        "(({ scrollWidth, clientWidth }) => ({ scrollWidth, clientWidth }))(document.documentElement)",
      );
      expect(scrollWidth).toBe(clientWidth);
    }
    const href = await visitor.run<string>("document.querySelector('header a').href");
    expect(href).toBe("https://github.com/Bare7a/gh-stats-board");
  });

  test("goes from the board straight to its files", async () => {
    await using visitor = await Visitor.open("", 390);
    await visitor.click("Get the files");
    await visitor.until("document.activeElement.getBoundingClientRect().top < innerHeight");
    expect(await visitor.focused()).toBe("Put it on your profile");
  });

  test("isn't translated by browsers, and has fields that phones don't zoom into", async () => {
    await using visitor = await Visitor.open("", 390);
    expect(await visitor.run<boolean>("document.documentElement.translate")).toBeFalse();
    await visitor.view.cdp("Emulation.setTouchEmulationEnabled", { enabled: true });
    await visitor.until("matchMedia('(pointer: coarse)').matches");
    await visitor.click("Open a config…");
    const sizes = await visitor.run<number[]>(
      `[...document.querySelectorAll("input[type=text], select, textarea")].map((field) => Number.parseFloat(getComputedStyle(field).fontSize))`,
    );
    expect(sizes.length).toBeGreaterThan(8);
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(16);
  });

  test("brings the JSON Schema, the licence and the notices", async () => {
    const get = (path: string) => fetch(siteUrl() + path);
    expect(await (await get("schema/v1.json")).json()).toEqual(configJsonSchema() as never);
    expect(await (await get("LICENSE.txt")).text()).toContain("GNU GENERAL PUBLIC LICENSE");
    expect(await (await get("THIRD_PARTY_NOTICES.txt")).text()).toContain("Octicons");
  });

  test("shows the licence, the lack of warranty and the source, as the GPL asks", async () => {
    await using visitor = await Visitor.open();
    const footer = await visitor.run<string>("document.querySelector('footer').innerText");
    expect(footer).toContain("You can use, change and share it under the GNU GPL version 3.");
    expect(footer).toContain("It comes without any warranty.");
    expect(footer).toContain("© 2026 Bare7a · Source code");
    const links = await visitor.run<string[]>(
      "[...document.querySelectorAll('footer a')].map((link) => link.getAttribute('href'))",
    );
    expect(links).toEqual([
      "./LICENSE.txt",
      "https://github.com/Bare7a/gh-stats-board",
      "./THIRD_PARTY_NOTICES.txt",
    ]);
  });
});

test("exports point at the right repo once there's a username", async () => {
  await using visitor = await Visitor.open();
  const links = () =>
    visitor.run<string[]>("[...document.querySelectorAll('main a')].map((link) => link.href)");
  expect((await links()).filter((href) => href.startsWith("https://github.com/octocat"))).toEqual(
    [],
  );
  // Phones like to add a space.
  await visitor.fill("GitHub username", "octocat ");
  await visitor.click("2. Workflow");
  const create = (await links()).find((href) => href.includes("/new/main"));
  const url = new URL(create ?? "");
  expect(url.pathname).toBe("/octocat/octocat/new/main");
  expect(url.searchParams.get("filename")).toBe(".github/workflows/update-stats.yml");
  expect(url.searchParams.get("value")).toBe(await visitor.exported("2. Workflow"));
  // The second time, the files are there already.
  const edit = "https://github.com/octocat/octocat/edit/main/";
  expect(await links()).toContain(`${edit}.github/workflows/update-stats.yml`);
  await visitor.click("1. Config");
  expect(await links()).toContain(`${edit}.github/gh-stats-board.yml`);
  await visitor.click("3. README");
  expect(await links()).toContain(`${edit}README.md`);
});

test("the links also fit a repo whose branch is called master, and still do next time", async () => {
  await using visitor = await Visitor.open();
  const branches = () =>
    visitor.run<string[]>(`[...new Set([...document.querySelectorAll("main a")].flatMap(
      ({ href }) => /octocat\\/(?:new|edit)\\/([^/?]+)/.exec(href)?.[1] ?? [],
    ))]`);
  await visitor.fill("GitHub username", "octocat");
  expect(await branches()).toEqual(["main"]);
  await visitor.click("Switch to master");
  expect(await branches()).toEqual(["master"]);
  await visitor.view.navigate("about:blank");
  await visitor.goTo("");
  expect(await branches()).toEqual(["master"]);
  await visitor.click("Switch to main");
  expect(await branches()).toEqual(["main"]);
});

test("counting private work comes with the steps for a token", async () => {
  await using visitor = await Visitor.open();
  const steps = "First, a token for your private work";
  const link = (start: string) =>
    visitor.run<string | null>(
      `[...document.querySelectorAll("main a")].find(({ href }) => href.startsWith("${start}"))?.href ?? null`,
    );
  const token = "https://github.com/settings/tokens/new";
  expect(await visitor.text()).not.toContain(steps);
  await visitor.click("Count private work");
  await visitor.untilText(steps);
  expect(new URL((await link(token)) ?? "").searchParams.get("scopes")).toBe("read:user,repo");
  expect(await visitor.text()).toContain("it can also change your private repos");
  expect(await visitor.exported("2. Workflow")).toContain("secrets.GH_STATS_TOKEN");
  expect((await visitor.exportedConfig()).count_private).toBeTrue();

  // The link needs to know which repo.
  expect(await link("https://github.com/octocat")).toBeNull();
  await visitor.fill("GitHub username", "octocat");
  const secret = "https://github.com/octocat/octocat/settings/secrets/actions/new";
  expect(await link(secret)).toBe(secret);

  // Contributions alone take a token that can't touch any repo.
  await visitor.click("Show metrics");
  await visitor.click("Show languages");
  await visitor.untilText("It can only read your profile.");
  expect(new URL((await link(token)) ?? "").searchParams.get("scopes")).toBe("read:user");

  await visitor.click("Count private work");
  await visitor.until(`!document.body.innerText.includes("${steps}")`);
  expect(await visitor.exported("2. Workflow")).not.toContain("token");
  expect(visitor.errors).toEqual([]);
});

describe("copying", () => {
  const answer = (code: string) => `void (navigator.clipboard.writeText = ${code})`;

  test("copies the file that's open, or a link to the board", async () => {
    await using visitor = await Visitor.open();
    await visitor.run(answer("async (text) => { window.copied = text; }"));
    const file = await visitor.exported("2. Workflow");
    await visitor.click("Copy");
    await visitor.untilText("Workflow copied");
    expect(await visitor.run<string>("window.copied")).toBe(file);
    await visitor.click("Copy link");
    await visitor.untilText("Link copied");
    const link = siteUrl() + toHash(presetConfig("developer"));
    expect(await visitor.run<string>("window.copied")).toBe(link);
    // Neither is a copy of the changed board.
    await visitor.click("Compact");
    await visitor.untilText("Copy link");
  });

  test("says what to do when the browser doesn't allow it", async () => {
    await using visitor = await Visitor.open();
    await visitor.run(answer("async () => { throw new Error('Not allowed'); }"));
    await visitor.click("Copy");
    await visitor.untilText("The browser didn't allow copying. Select the text below instead.");
    await visitor.click("Copy link");
    await visitor.untilText("Copy it from the address bar");
  });
});

test("a bug leaves a way out instead of an empty page", async () => {
  await using visitor = await Visitor.open();
  await visitor.click("Maintainer");
  await visitor.link(presetConfig("maintainer"));
  // No known bug does this, so the browser has to.
  const { identifier } = await visitor.view.cdp<{ identifier: string }>(
    "Page.addScriptToEvaluateOnNewDocument",
    { source: "window.matchMedia = () => { throw new Error('Broken on purpose'); };" },
  );
  await visitor.view.navigate("about:blank");
  await visitor.view.navigate(siteUrl());
  await visitor.untilText("The editor ran into a bug");
  await visitor.view.cdp("Page.removeScriptToEvaluateOnNewDocument", { identifier });
  await visitor.click("Reload the page");
  await visitor.until("document.querySelector('section img')?.complete");
  expect(await visitor.exportedConfig()).toEqual(presetConfig("maintainer"));

  await visitor.run("window.matchMedia = () => { throw new Error('Broken on purpose'); }");
  await visitor.resize(500);
  await visitor.untilText("The editor ran into a bug");
  await visitor.click("Start with a fresh board");
  await visitor.until("document.querySelector('section img')?.complete");
  expect(await visitor.exportedConfig()).toEqual(presetConfig("developer"));
});
