import type { Config } from "./config/types";
import { type Mode, MODES } from "./names";
import { PAGE_COLORS, resolveColors } from "./themes";

/** WCAG AA for normal text. */
export const MIN_CONTRAST = 4.5;

export interface ContrastWarning {
  mode: Mode;
  color: "text" | "muted";
  on: "background" | "card";
  /** From 1 (invisible) to 21 (black on white). */
  ratio: number;
}

/** Text that's hard to read on what's behind it. */
export function contrastWarnings(config: Config): ContrastWarning[] {
  return MODES.flatMap((mode) => contrasts(config, mode)).filter(
    (entry) => entry.ratio < MIN_CONTRAST,
  );
}

/** Every text colour on everything it's drawn on. */
export function contrasts(config: Config, mode: Mode): ContrastWarning[] {
  const colors = resolveColors(config, mode);
  const background = parseHex(colors.background);
  const page = parseHex(PAGE_COLORS[mode]);
  const card = blend(parseHex(colors.card), config.theme.frame ? blend(background, page) : page);
  // Only number boxes have this colour behind text, and they lie on a card.
  const surfaces = { background: blend(background, card), card };
  return (["text", "muted"] as const).flatMap((color) =>
    (["background", "card"] as const).map((on) => {
      const surface = surfaces[on];
      const ratio = contrast(blend(parseHex(colors[color]), surface), surface);
      return { mode, color, on, ratio };
    }),
  );
}

interface Rgba {
  r: number;
  g: number;
  b: number;
  a: number;
}

function parseHex(hex: string): Rgba {
  const digits = hex.slice(1);
  const full = digits.length === 3 ? digits.replace(/./g, "$&$&") : digits;
  const part = (index: number) => Number.parseInt(full.slice(index * 2, index * 2 + 2), 16);
  return { r: part(0), g: part(1), b: part(2), a: full.length === 8 ? part(3) / 255 : 1 };
}

/** A see-through colour in front of a solid one. */
function blend(front: Rgba, back: Rgba): Rgba {
  const mix = (a: number, b: number) => a * front.a + b * (1 - front.a);
  return { r: mix(front.r, back.r), g: mix(front.g, back.g), b: mix(front.b, back.b), a: 1 };
}

function contrast(a: Rgba, b: Rgba): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (light + 0.05) / (dark + 0.05);
}

function luminance({ r, g, b }: Rgba): number {
  const linear = (value: number) => {
    const part = value / 255;
    return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
}
