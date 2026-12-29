import { describe, expect, test } from "bun:test";

import {
  phoneConfig,
  presetConfig,
  readmeSnippet,
  renderBoard,
  type StatsFile,
} from "@gh-stats-board/core";

import { toHash } from "../src/link";
import { FIND, outage, sample, serveSite, Visitor } from "./visitor";

serveSite();

describe("the preview", () => {
  test("is the real board, as an image and never as part of the page", async () => {
    await using visitor = await Visitor.open();
    await visitor.click("Both");
    const { dark, light } = renderBoard(presetConfig("developer"), await sample("developer"));
    expect(await visitor.boards()).toEqual([dark, light]);
    // The only SVGs are our logo and the star.
    expect(await visitor.run<number>("document.querySelectorAll('svg').length")).toBe(2);
    expect(await visitor.run<string>("document.body.innerText")).toContain("Sample data");
    const size = "document.querySelector('[data-testid=board-size]').textContent";
    expect(await visitor.run<string>(size)).toBe("846 × 377 px, 28.1 KB dark, 28.1 KB light");
  });

  test("follows every control", async () => {
    await using visitor = await Visitor.open();
    await visitor.click("Dark");
    const stats = await sample("developer");
    const expected = presetConfig("developer");
    const expectBoard = async () => {
      const board = renderBoard(expected, stats);
      await visitor.until(
        `decodeURIComponent(document.querySelector('section img').src).endsWith(${JSON.stringify(board.dark)})`,
      );
    };
    await expectBoard();

    await visitor.click("Compact");
    Object.assign(expected, { layout: "compact", width: 500 });
    await expectBoard();

    await visitor.click("Move Metrics up");
    expected.order = ["metrics", "contributions", "languages"];
    await expectBoard();

    await visitor.click("30 days");
    await visitor.click("Longest streak");
    expected.contributions = { period: "30d", show: ["graph", "total", "current_streak"] };
    await expectBoard();
    await visitor.click("Move Graph down");
    expected.contributions.show = ["total", "graph", "current_streak"];
    await expectBoard();

    await visitor.click("Show languages");
    expected.languages = false;
    await expectBoard();

    await visitor.click("Reviews");
    await visitor.click("All contributions");
    if (expected.metrics !== false) expected.metrics.push("reviews", "contributions");
    await visitor.click("Issues");
    if (expected.metrics !== false) expected.metrics.splice(expected.metrics.indexOf("issues"), 1);
    await expectBoard();

    await visitor.click("Gruvbox");
    await visitor.click("Monospace");
    await visitor.click("Titles");
    Object.assign(expected.theme, { name: "gruvbox", font: "mono" });
    expected.icons = "sections";
    await expectBoard();
    await visitor.click("Frame");
    expected.theme.frame = true;
    await expectBoard();

    await visitor.fill("Width in px, from 320 to 1200", "600");
    expected.width = 600;
    await expectBoard();

    await visitor.click("Change colours");
    await visitor.fill("Accent", "#ff00ff");
    expected.theme.dark = { accent: "#ff00ff" };
    await expectBoard();

    expect(await visitor.exportedConfig()).toEqual(expected);
    expect(await visitor.run<string>("document.body.innerText")).toContain(
      "Custom, based on Developer.",
    );
    expect(visitor.errors).toEqual([]);
  });

  test("shows the phone version on a phone, and offers it in the README snippet", async () => {
    await using visitor = await Visitor.open("", 390);
    // Phones start with the phone preview.
    await visitor.boards();
    expect(await visitor.text()).toContain("labels are only 4.4 px tall");
    await visitor.click("Turn on the phone version");
    // The hint is gone, so the focus has to move.
    expect(await visitor.focused()).toBe("Preview");
    const config = presetConfig("developer");
    config.output.phone = true;
    const { light, dark } = renderBoard(phoneConfig(config), await sample("developer"));
    const [shown] = await visitor.boards();
    expect([light, dark]).toContain(shown as string);
    expect(await visitor.text()).not.toContain("px tall");
    expect(await visitor.text()).toContain("This is the phone version");
    expect(await visitor.exported("3. README")).toBe(readmeSnippet(config));
  });

  test("only suggests what helps on that screen", async () => {
    const wide = { ...presetConfig("developer"), width: 1200 };
    await using visitor = await Visitor.open(toHash(wide));
    await visitor.click("Tablet");
    // Tablets always get the wide board.
    expect(await visitor.text()).toContain("On a tablet, labels are only 5.8 px tall.");
    expect(await visitor.text()).not.toContain("Turn on the phone version");
    await visitor.click("Use the compact layout");
    expect(await visitor.focused()).toBe("Preview");
    expect(await visitor.exportedConfig()).toEqual({ ...wide, layout: "compact", width: 500 });

    // Not when its file name is taken.
    const output = { dark: "a.svg", light: "a-phone.svg", phone: false };
    await visitor.view.navigate("about:blank");
    await visitor.goTo(toHash({ ...wide, output }));
    await visitor.click("Phone");
    expect(await visitor.text()).toContain("On a phone, labels are only");
    expect(await visitor.text()).not.toContain("Turn on the phone version");
    expect(await visitor.note("Phone version")).toContain("are the same file");
    expect(await visitor.run<boolean>(`(${FIND})("Phone version").disabled`)).toBeTrue();
  });

  test("fits into any window, and says so when that makes it smaller", async () => {
    for (const width of [320, 700, 1024]) {
      await using visitor = await Visitor.open("", width);
      await visitor.click("Desktop");
      const [hidden, board] = await visitor.run<[number, number]>(`(() => {
        const { scrollWidth, clientWidth } = document.documentElement;
        return [scrollWidth - clientWidth, document.querySelector("section img").width];
      })()`);
      expect(hidden).toBe(0);
      expect(board).toBeLessThan(846);
      expect(await visitor.text()).toContain(`Shown at ${Math.round((board / 846) * 100)}%`);
    }
  });

  test("has no holes around it in a tall window", async () => {
    await using visitor = await Visitor.open();
    const gaps = () =>
      visitor.run<number[]>(`(() => {
        const [preview, files, footer] = [
          document.querySelector("[aria-labelledby=preview-title]"),
          document.querySelector("[role=tablist]").closest("section"),
          document.querySelector("footer"),
        ].map((element) => element.getBoundingClientRect());
        return [files.top - preview.bottom, footer.top - files.bottom].map(Math.round);
      })()`);
    const usual = await gaps();
    expect(Math.max(...usual)).toBeLessThan(60);
    await visitor.resize(1440, 2400);
    expect(await gaps()).toEqual(usual);
  });

  test("switches between samples and your own stats", async () => {
    await using visitor = await Visitor.open();
    await visitor.click("Dark");
    const show = (stats: StatsFile) => renderBoard(presetConfig("developer"), stats).dark;
    const pickSource = (source: string) => `(() => {
      const select = document.querySelector("select");
      select.value = "${source}";
      select.dispatchEvent(new Event("change", { bubbles: true }));
    })()`;
    await visitor.run(pickSource("maintainer"));
    await visitor.until("document.querySelector('section img').alt.includes('Stars: 48,730')");
    expect(await visitor.boards()).toEqual([show(await sample("maintainer"))]);

    const own: StatsFile = { ...(await sample("new-account")), source: "github" };
    await visitor.pick("Stats file", JSON.stringify(own));
    await visitor.until("document.body.innerText.includes('Stats of sample-newcomer')");
    expect(await visitor.boards()).toEqual([show(own)]);
    expect(await visitor.run<string>("document.body.innerText")).not.toContain("Sample data");

    await visitor.pick("Stats file", "nonsense");
    await visitor.untilText("This isn't a stats file: it isn't valid JSON.");
    expect(await visitor.boards()).toEqual([show(own)]);

    // The file stays. Samples are gone once the site changed.
    await visitor.run(pickSource("developer"));
    await visitor.untilText("Sample data");
    outage.isOn = true;
    await visitor.run(pickSource("contributor"));
    await visitor.untilText("This sample couldn't be loaded. Reload the page and try again.");
    outage.isOn = false;
    expect(await visitor.run<number>("document.querySelectorAll('section img').length")).toBe(0);
    await visitor.run(pickSource("own"));
    await visitor.untilText("Stats of sample-newcomer");
    expect(await visitor.boards()).toEqual([show(own)]);
  });

  test("says what's missing instead of guessing", async () => {
    await using visitor = await Visitor.open();
    const { repositories: _, ...rest } = await sample("developer");
    await visitor.pick("Stats file", JSON.stringify(rest));
    await visitor.untilText(
      "The stats file is missing repositories, for stars and languages. Fetch it again with this config.",
    );
    expect(await visitor.run<number>("document.querySelectorAll('section img').length")).toBe(0);
  });
});
