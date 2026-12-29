import { describe, expect, test } from "bun:test";

import { type Config, presetConfig } from "@gh-stats-board/core";

import { contrasts } from "../../../packages/core/src/contrast";

// The editor's own colours, measured like the boards'.

const css = await Bun.file(`${import.meta.dir}/../src/styles.css`).text();
const [light = "", dark = ""] = [...css.matchAll(/:root \{([^}]*)\}/g)].map((match) => match[1]);

function contrast(text: string, background: string): number {
  const config: Config = presetConfig("developer");
  config.theme.light = { text, background };
  return contrasts(config, "light")[0]?.ratio ?? 0;
}

describe.each([
  ["light", light],
  ["dark", dark],
])("in the %s theme", (_, block) => {
  const color = (name: string) => new RegExp(`--${name}: (#[0-9a-f]{6});`).exec(block)?.[1] ?? "";

  test.each([
    ["ink", "page"],
    ["ink", "panel"],
    ["ink", "field"],
    ["ink", "brand-soft"],
    ["soft", "page"],
    ["soft", "panel"],
    ["soft", "field"],
    ["soft", "brand-soft"],
    ["brand", "page"],
    ["brand", "panel"],
    ["brand", "field"],
    ["brand", "brand-soft"],
    ["brand-ink", "brand"],
    ["danger", "panel"],
    ["danger", "field"],
    ["danger", "danger-soft"],
    ["warn", "warn-soft"],
  ])("%s can be read on %s", (text, background) => {
    expect(contrast(color(text), color(background))).toBeGreaterThanOrEqual(4.5);
  });

  test.each(["panel", "field"])("the edge of a field stands out from the %s", (background) => {
    expect(contrast(color("control-line"), color(background))).toBeGreaterThanOrEqual(3);
  });
});
