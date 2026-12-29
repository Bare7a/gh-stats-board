import * as z from "zod";

import {
  CONTRIBUTION_ITEMS,
  FONTS,
  LAYOUTS,
  METRICS,
  PERIODS,
  PRESETS,
  SECTIONS,
  THEMES,
} from "../names";
import { checkSvgPath, checkTimeZone, HEX_COLOR, REPOSITORY_NAME, USERNAME } from "./checks";
import type { ConfigFile } from "./types";

// Each `error` finishes "`setting` is …. It". Descriptions end up in the JSON Schema and the docs.

export const WIDTH = { min: 320, max: 1200 } as const;
export const RADIUS = { min: 0, max: 24 } as const;
export const LANGUAGE_LIMIT = { min: 1, max: 10 } as const;

function oneOf<const T extends readonly string[]>(names: T) {
  return z.enum(names, { error: `has to be ${listNames(names)}` });
}

function wholeNumber({ min, max }: { min: number; max: number }) {
  const error = `has to be a whole number from ${min} to ${max}`;
  return z.int({ error }).min(min, { error }).max(max, { error });
}

function textWith(check: (value: string) => string | null, error: string) {
  return z.string({ error }).superRefine((value, context) => {
    const message = check(value);
    if (message !== null) context.addIssue({ code: "custom", message });
  });
}

/** At least one item, and none twice. */
function uniqueList<T extends z.ZodType>(item: T, error: string) {
  return z
    .array(item, { error })
    .min(1, { error: "has to name at least one" })
    .superRefine((items, context) => {
      for (const [index, entry] of items.entries()) {
        if (items.indexOf(entry) === index) continue;
        context.addIssue({ code: "custom", path: [index], message: "is already in the list" });
      }
    });
}

/** A group, or `false` to hide it. */
function section<T extends z.ZodType>(group: T, keys: string) {
  return z.union([z.literal(false), group], { error: `has to be ${keys}, or false to hide it` });
}

const color = z
  .string({ error: 'has to be a colour in quotes, such as "#58a6ff"' })
  .regex(HEX_COLOR, { error: "has to be a colour written as #rgb, #rrggbb or #rrggbbaa" });

const colorsSchema = z.strictObject(
  {
    background: color
      .optional()
      .describe(
        "Behind numbers, and around the sections if there's a `frame`. `#00000000` is see-through.",
      ),
    card: color.optional().describe("Section backgrounds."),
    border: color.optional().describe("Outlines and dividers."),
    text: color.optional().describe("Main text."),
    muted: color.optional().describe("Secondary text."),
    accent: color.optional().describe("Icons, bars and highlights."),
    graph: z
      .tuple([color, color, color, color, color], {
        error: "has to be a list of five colours: empty, then four shades from quiet to busy",
      })
      .optional()
      .describe("Five heatmap colours: empty, then four shades from quiet to busy."),
  },
  { error: "has to be a group of colours" },
);

const contributionsSchema = z.strictObject({
  period: oneOf(PERIODS)
    .optional()
    .describe(
      "What the graph and the total cover: the last 30 days, 26 weeks or 12 months, or everything since the account was created. Streaks always use the full history.",
    ),
  show: uniqueList(oneOf(CONTRIBUTION_ITEMS), "has to be a list").optional().meta({
    description:
      "What to show, in this order. Numbers listed before the graph go above it, or to its left if there's room, and the others below or to its right.",
    uniqueItems: true,
  }),
});

const languagesSchema = z.strictObject({
  limit: wholeNumber(LANGUAGE_LIMIT)
    .optional()
    .describe('How many languages to name. The rest become "Other".'),
  percentages: z
    .boolean({ error: "has to be true or false" })
    .optional()
    .describe("Whether to show each language's share."),
  exclude: z
    .array(
      z
        .string({ error: "has to be a language name in quotes" })
        .min(1, { error: "can't be empty" }),
      {
        error: "has to be a list of languages",
      },
    )
    .optional()
    .meta({
      description: "Languages to leave out before shares are worked out.",
      default: [],
      examples: [["HTML", "CSS"]],
    }),
});

const themeSchema = z.strictObject(
  {
    name: oneOf(THEMES).optional().meta({ description: "A built-in theme.", default: "github" }),
    frame: z.boolean({ error: "has to be true or false" }).optional().meta({
      description:
        "Whether to draw a box around the whole board. GitHub already draws one around your README.",
      default: false,
    }),
    radius: wholeNumber(RADIUS).optional().meta({
      description:
        "How round a frame's corners are, in pixels. Sections and number boxes are a little less round.",
      default: 12,
    }),
    font: oneOf(FONTS).optional().meta({
      description: "The visitor's own system font, or their monospace font.",
      default: "system",
    }),
    dark: colorsSchema
      .optional()
      .describe("Colours that replace the theme's own on the dark board."),
    light: colorsSchema
      .optional()
      .describe("Colours that replace the theme's own on the light board."),
  },
  { error: "has to be a group with name, frame, radius, font, dark or light" },
);

const svgPath = textWith(checkSvgPath, "has to be a path ending in .svg");

const outputSchema = z.strictObject(
  {
    dark: svgPath.optional().meta({
      description: "Where the dark board goes, from the repo root.",
      default: "assets/gh-stats-board/dark.svg",
      pattern: "\\.[sS][vV][gG]$",
    }),
    light: svgPath.optional().meta({
      description: "Where the light board goes, from the repo root.",
      default: "assets/gh-stats-board/light.svg",
      pattern: "\\.[sS][vV][gG]$",
    }),
    phone: z.boolean({ error: "has to be true or false" }).optional().meta({
      description:
        "Whether to also write a narrow pair for phones, such as `dark-phone.svg`, which the README snippet then shows on small screens.",
      default: false,
    }),
  },
  { error: "has to be a group with dark, light and phone" },
);

export const configSchema = z.strictObject(
  {
    version: z.literal(1).describe("The version of this file's format."),
    preset: oneOf(PRESETS)
      .optional()
      .meta({ description: "What the board starts from.", default: "developer" }),
    username: z
      .string({ error: "has to be a GitHub username in quotes" })
      .regex(USERNAME, { error: "has to be a GitHub username, such as octocat" })
      .optional()
      .meta({
        description:
          "Whose stats to show. Left out, the Action uses the owner of the repo it runs in, and the CLI needs `--username`.",
        examples: ["octocat"],
      }),
    timezone: textWith(checkTimeZone, "has to be a time zone name such as America/New_York")
      .optional()
      .meta({
        description: "Decides which day is today.",
        default: "UTC",
        examples: ["America/New_York"],
      }),
    count_private: z.boolean({ error: "has to be true or false" }).optional().meta({
      description: "Whether to also count work in private repos. That takes a token of your own.",
      default: false,
    }),
    layout: oneOf(LAYOUTS).optional().describe("How the sections are arranged."),
    width: wholeNumber(WIDTH)
      .optional()
      .describe("The board's width in pixels. The height follows from the content."),
    order: uniqueList(oneOf(SECTIONS), "has to be a list of sections")
      .optional()
      .meta({
        description:
          "Which section comes first, second and third. The ones you leave out follow in their usual order.",
        default: [...SECTIONS],
        uniqueItems: true,
      }),
    contributions: section(contributionsSchema, "a group with period and show")
      .optional()
      .describe("The activity graph, the total and the streaks. `false` hides the section."),
    metrics: z
      .union([z.literal(false), uniqueList(oneOf(METRICS), "has to be a list of metrics")], {
        error: "has to be a list of metrics, or false to hide them",
      })
      .optional()
      .meta({
        description: "Account metrics, shown in this order. `false` hides the section.",
        uniqueItems: true,
      }),
    languages: section(languagesSchema, "a group with limit, percentages and exclude")
      .optional()
      .describe("Shares of code by language. `false` hides the section."),
    exclude_repositories: z
      .array(
        z.string({ error: "has to be a repo name in quotes" }).regex(REPOSITORY_NAME, {
          error: "has to be a repo name without its owner, such as dotfiles",
        }),
        { error: "has to be a list of repo names" },
      )
      .optional()
      .meta({
        description: "Repos to leave out of stars and languages.",
        default: [],
        examples: [["dotfiles"]],
      }),
    icons: z
      .literal([true, false, "sections", "metrics"], {
        error: "has to be true, false, sections or metrics",
      })
      .optional()
      .describe("Icons everywhere, nowhere, or only on `sections` or `metrics`."),
    theme: themeSchema.optional().describe("How the board looks."),
    output: outputSchema.optional().describe("Where the two boards are written."),
  },
  { error: "has to be a group of settings" },
) satisfies z.ZodType<ConfigFile>;

/** `a`, `a or b`, `a, b or c`. */
export function listNames(names: readonly string[]): string {
  if (names.length < 2) return names.join("");
  return `${names.slice(0, -1).join(", ")} or ${names.at(-1)}`;
}

/** By the group's path. */
export const KNOWN_KEYS: Readonly<Record<string, readonly string[]>> = {
  "": Object.keys(configSchema.shape),
  contributions: Object.keys(contributionsSchema.shape),
  languages: Object.keys(languagesSchema.shape),
  theme: Object.keys(themeSchema.shape),
  "theme.dark": Object.keys(colorsSchema.shape),
  "theme.light": Object.keys(colorsSchema.shape),
  output: Object.keys(outputSchema.shape),
};
