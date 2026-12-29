import { describe, expect, test } from "bun:test";

import { contrastWarnings, MODES, THEME_COLORS, THEMES } from "@gh-stats-board/core";

import { contrasts } from "../src/contrast";
import { config } from "./helpers";

describe.each([...THEMES])("%s", (name) => {
  test("has text you can read, on dark and light", () => {
    for (const mode of MODES) {
      for (const { ratio, color, on } of contrasts(config({ theme: { name } }), mode)) {
        expect(`${mode} ${color} on ${on}: ${ratio >= 4.5 ? "fine" : ratio}`).toEndWith("fine");
      }
    }
    expect(contrastWarnings(config({ theme: { name } }))).toEqual([]);
  });

  test("has icons and bars you can make out", () => {
    for (const mode of MODES) {
      const { accent } = THEME_COLORS[name][mode];
      const asText = config({ theme: { name, [mode]: { text: accent } } });
      for (const { ratio, color } of contrasts(asText, mode)) {
        if (color === "text") expect(ratio).toBeGreaterThanOrEqual(3);
      }
    }
  });

  test("has shades that go one way, away from the background", () => {
    for (const mode of MODES) {
      const { graph, background } = THEME_COLORS[name][mode];
      const ratios = graph.map((shade) => {
        const colors = { text: shade, background };
        return contrasts(config({ theme: { name, [mode]: colors } }), mode)[0]?.ratio ?? 0;
      });
      expect(ratios).toEqual(ratios.toSorted((a, b) => a - b));
      expect(ratios[0]).toBeGreaterThan(1.1);
    }
  });
});

describe("custom colours", () => {
  test("that are hard to read are pointed out", () => {
    expect(contrastWarnings(config({ theme: { light: { muted: "#cccccc" } } }))).toEqual([
      { mode: "light", color: "muted", on: "background", ratio: expect.closeTo(1.61, 1) },
      { mode: "light", color: "muted", on: "card", ratio: expect.closeTo(1.51, 1) },
    ]);
  });

  test("black on white is 21, and short and see-through colours count too", () => {
    const [text] = contrasts(
      config({ theme: { light: { text: "#000", background: "#fff" } } }),
      "light",
    );
    expect(text?.ratio).toBeCloseTo(21, 5);
    // On a see-through board, number boxes show the card behind them.
    const colors = { background: "#00000000", card: "#1f2328", text: "#ffffff", muted: "#d1d9e0" };
    const clear = config({ theme: { light: colors } });
    const [onBoxes, onCards] = contrasts(clear, "light");
    expect(onBoxes?.ratio).toBeCloseTo(15.8, 1);
    expect(onCards?.ratio).toBe(onBoxes?.ratio as number);
    expect(contrastWarnings(clear)).toEqual([]);
  });

  test("see-through sections show the frame behind them, or GitHub's page", () => {
    const light = { background: "#000000", card: "#00000000", text: "#ffffff" };
    const onCards = (frame: boolean) => contrasts(config({ theme: { frame, light } }), "light")[1];
    expect(onCards(true)?.ratio).toBeCloseTo(21, 5);
    expect(onCards(false)?.ratio).toBeCloseTo(1, 5);
  });
});
