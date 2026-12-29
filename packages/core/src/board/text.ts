import type { FontName } from "../names";

// The visitor's font is unknown, so characters count as wide as in the widest common one.

interface FontInfo {
  /** GitHub's own font stacks. */
  family: string;
  /** Monospace is wide, so it's set a little smaller. */
  scale: number;
  widthOf(character: string): number;
}

const WIDE = 1.05;

/** In thousandths of the font size: the widest of Arial, Segoe UI and Noto Sans. */
const SYSTEM_WIDTHS = new Map<string, number>(
  (
    [
      [258, "ijl"],
      [285, " .,:;!'"],
      [339, "I()[]"],
      [361, "ft"],
      [413, 'r"-/\\{}`'],
      [500, "sczJ"],
      [534, "kvyx"],
      [572, "ae0123456789$?_*"],
      [618, "bdghnopquZTFL"],
      [684, "ABEKPSVXY#+<=>~^"],
      [741, "CDHRUN&"],
      [786, "GOQw"],
      [907, "mM%"],
      [1015, "W@…"],
    ] as const
  ).flatMap(([width, characters]) =>
    Array.from(characters, (character) => [character, width / 1000] as const),
  ),
);

const FONTS: Readonly<Record<FontName, FontInfo>> = {
  system: {
    family: "-apple-system,BlinkMacSystemFont,'Segoe UI','Noto Sans',Helvetica,Arial,sans-serif",
    scale: 1,
    widthOf: (character) => SYSTEM_WIDTHS.get(character) ?? (isWide(character) ? WIDE : 0.75),
  },
  mono: {
    family: "ui-monospace,SFMono-Regular,'SF Mono',Menlo,Consolas,'Liberation Mono',monospace",
    scale: 0.92,
    widthOf: (character) => (isWide(character) ? 2 * 0.62 : 0.62),
  },
};

/** Bold is up to a tenth wider. */
const BOLD = 1.1;

export interface TextStyle {
  size: number;
  bold?: boolean;
  /** Extra room after each letter. */
  spacing?: number;
}

/** Measures and shortens text in one font. */
export class TextMeter {
  readonly family: string;
  readonly scale: number;
  readonly #font: FontInfo;

  constructor(font: FontName) {
    this.#font = FONTS[font];
    this.family = this.#font.family;
    this.scale = this.#font.scale;
  }

  /** In pixels, at most. */
  width(text: string, { size, bold = false, spacing = 0 }: TextStyle): number {
    let width = 0;
    for (const character of text) {
      width += this.#font.widthOf(character) * size * (bold ? BOLD : 1) + spacing;
    }
    return width;
  }

  /** Shortened with "…" if it doesn't fit. */
  fit(text: string, maxWidth: number, style: TextStyle): string {
    if (this.width(text, style) <= maxWidth) return text;
    const characters = Array.from(text);
    while (characters.length > 0) {
      characters.pop();
      const shortened = `${characters.join("").trimEnd()}…`;
      if (this.width(shortened, style) <= maxWidth) return shortened;
    }
    return "";
  }
}

/** CJK letters and emoji take up a full square. */
function isWide(character: string): boolean {
  return (character.codePointAt(0) ?? 0) >= 0x1100;
}

export function lineHeight(size: number): number {
  return Math.ceil(size * 1.3);
}
