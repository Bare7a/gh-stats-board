import { describe, expect, setDefaultTimeout, test } from "bun:test";

import {
  type Config,
  LAYOUTS,
  METRICS,
  PERIODS,
  presetConfig,
  PRESETS,
  renderBoard,
  renderFiles,
  type StatsFile,
  THEMES,
} from "@gh-stats-board/core";
import { XML } from "bun";

import { config, fixture, FIXTURE_NAMES } from "./helpers";

// Fast, but a busy machine can be slow.
setDefaultTimeout(30_000);

interface Element {
  name: string;
  attributes: Record<string, string>;
  children: (Element | string)[];
}

/** Strict: anything that isn't well-formed throws. */
function parse(svg: string): Element {
  return XML.parse(svg, { compact: false }) as unknown as Element;
}

function elements(root: Element): Element[] {
  return [
    root,
    ...root.children.flatMap((child) => (typeof child === "string" ? [] : elements(child))),
  ];
}

function textOf(element: Element): string {
  return element.children
    .map((child) => (typeof child === "string" ? child : textOf(child)))
    .join("");
}

const everything: Partial<Config> = {
  metrics: [...METRICS],
  languages: { limit: 10, percentages: true, exclude: [] },
  icons: true,
};

const boards = FIXTURE_NAMES.flatMap((name) => {
  const stats = fixture(name);
  return [
    ...PRESETS.map((preset) => renderBoard(presetConfig(preset), stats)),
    ...PERIODS.flatMap((period) =>
      LAYOUTS.map((layout) =>
        renderBoard(config({ ...everything, layout, contributions: { period } }), stats),
      ),
    ),
  ];
});
const files = boards.flatMap(({ dark, light }) => [dark, light]);
const drawn = files.map(parse);

describe("every SVG", () => {
  // Shapes and text only: no scripts, styles, links, images or ids.
  const allowed: Readonly<Record<string, readonly string[]>> = {
    svg: ["xmlns", "width", "height", "viewBox", "role", "font-family", "font-size", "fill"],
    title: [],
    desc: [],
    g: ["fill"],
    rect: ["x", "y", "width", "height", "rx", "fill", "stroke"],
    path: ["transform", "fill", "d"],
    text: ["x", "y", "font-size", "font-weight", "letter-spacing", "text-anchor", "fill"],
    tspan: ["font-size", "font-weight", "fill"],
  };

  test("is valid XML with nothing but shapes and text", () => {
    const unexpected = new Set<string>();
    for (const { name, attributes } of drawn.flatMap(elements)) {
      if (allowed[name] === undefined) unexpected.add(name);
      for (const attribute of Object.keys(attributes)) {
        if (!allowed[name]?.includes(attribute)) unexpected.add(`${name} ${attribute}`);
      }
    }
    expect([...unexpected]).toEqual([]);
  });

  test("points nowhere", () => {
    for (const file of files) {
      const links = file.match(/(?:https?:|data:|javascript:|url\(|href|@import)[^\s"<]*/gi);
      expect(links).toEqual(["http://www.w3.org/2000/svg"]);
    }
  });

  test("has a size, a role, a title and a description", () => {
    for (const { dark, light, width, height } of boards) {
      for (const file of [dark, light]) {
        const root = parse(file);
        expect(root.attributes).toMatchObject({
          width: String(width),
          height: String(height),
          viewBox: `0 0 ${width} ${height}`,
          role: "img",
        });
        const [title, description] = root.children.filter((child) => typeof child !== "string");
        expect(title?.name).toBe("title");
        expect(description?.name).toBe("desc");
        expect(description && textOf(description)).not.toBeEmpty();
      }
    }
  });

  test("only has colours in hex and at most two decimals", () => {
    const numbers = ["x", "y", "width", "height", "rx", "font-size", "transform"];
    const wrong = new Set<string>();
    for (const { attributes } of drawn.flatMap(elements)) {
      for (const paint of [attributes.fill, attributes.stroke]) {
        if (paint !== undefined && !/^#(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(paint)) {
          wrong.add(paint);
        }
      }
      for (const name of numbers) {
        const value = attributes[name] ?? "";
        if (/\.\d{3}|NaN|Infinity|e-?\d/.test(value)) wrong.add(`${name}="${value}"`);
      }
    }
    expect([...wrong]).toEqual([]);
  });

  test("is under 40 KB, with everything turned on at any width", () => {
    expect(Math.max(...files.map((file) => Buffer.byteLength(file)))).toBeLessThan(40 * 1024);
    // On a Saturday every square is there, and few names are longer than these.
    const largest = fixture("large-numbers");
    largest.today = "2026-12-26";
    const languages = ["Jupyter Notebook", "Objective-C++", "Common Lisp", "Visual Basic .NET"];
    languages.push(
      "Emacs Lisp",
      "ActionScript",
      "Game Maker Language",
      "WebAssembly",
      "Mathematica",
    );
    languages.push("CoffeeScript", "TypeScript");
    largest.repositories = [
      {
        name: "all",
        stars: 1,
        languages: languages.map((name, index) => ({ name, color: "#abcdef", bytes: 100 - index })),
      },
    ];
    for (let width = 320; width <= 1200; width += 7) {
      const file = { ...everything, layout: "compact", width, theme: { font: "mono" } } as const;
      const { dark } = renderBoard(config(file), largest);
      expect(Buffer.byteLength(dark)).toBeLessThan(40 * 1024);
    }
    for (const layout of LAYOUTS) {
      for (const width of [320, 500, 700, 846, 1200]) {
        for (const theme of THEMES) {
          const board = renderBoard(
            config({ ...everything, layout, width, theme: { name: theme } }),
            fixture("large-numbers"),
          );
          expect(Buffer.byteLength(board.dark)).toBeLessThan(40 * 1024);
          expect(Buffer.byteLength(board.light)).toBeLessThan(40 * 1024);
        }
      }
    }
  });
});

test("the two boards only differ in their colours", () => {
  const withoutColors = (file: string) =>
    file
      .replace(/(fill|stroke)="[^"]*"/g, '$1=""')
      .split("\n")
      .toSorted();
  for (const { dark, light } of boards) {
    expect(dark).not.toBe(light);
    expect(withoutColors(dark)).toEqual(withoutColors(light));
  }
});

describe("the same input gives the same file", () => {
  test("drawn twice", () => {
    for (const name of FIXTURE_NAMES) {
      expect(renderBoard(config(), fixture(name))).toEqual(renderBoard(config(), fixture(name)));
    }
  });

  test("fetched again without anything new", () => {
    const later = fixture("developer");
    later.fetchedAt = "2026-12-29T23:59:59Z";
    later.source = "github";
    later.repositories?.reverse();
    expect(renderBoard(config(), later)).toEqual(renderBoard(config(), fixture("developer")));
  });
});

describe("names from GitHub", () => {
  const stats = fixture("long-names");
  const board = renderBoard(config({ width: 1200, languages: { limit: 10 } }), stats);

  test("show up as text, not as markup", () => {
    const root = parse(board.dark);
    const texts = elements(root)
      .filter(({ name }) => name === "text")
      .map(textOf);
    expect(texts).toContain(`Quotes "&" <Tags> &amp; 'Apostro… 17.3%`);
    const description = root.children.find(
      (child) => typeof child !== "string" && child.name === "desc",
    );
    expect(typeof description === "object" && textOf(description)).toContain(
      `Quotes "&" <Tags> &amp; 'Apostrophes' 17.3%`,
    );
  });

  test("can't break the file with characters XML doesn't allow", () => {
    const odd = fixture("developer");
    odd.user.login = "a\u0000b\u0008c\u001b[31m\ud800d\udc00\uffff";
    for (const repository of odd.repositories ?? []) {
      for (const language of repository.languages) language.name += "\u000b]]><!-- \ud83d";
    }
    const { dark } = renderBoard(config(), odd);
    const root = parse(dark);
    expect(textOf(elements(root)[1] as Element)).toBe("GitHub stats for abc[31md");
    expect(elements(root).map(({ name }) => name)).not.toContain("script");
  });

  test("a config object made by hand can't add markup either", () => {
    const evil = config();
    evil.theme.dark.text = '"/><script>alert(1)</script>';
    const root = parse(renderBoard(evil, fixture("developer")).dark);
    expect(elements(root).map(({ name }) => name)).not.toContain("script");
  });
});

describe("the description", () => {
  const describeBoard = (file: Parameters<typeof config>[0], name = "developer" as const) =>
    /<desc>(.*)<\/desc>/.exec(renderBoard(config(file), fixture(name)).light)?.[1];

  test("lists every number on the board, in full", () => {
    expect(describeBoard({})).toBe(
      "Contributions, last 12 months: 1,482. Current streak: 12 days. Longest streak: 48 days. " +
        "Stars: 1,204. Commits: 3,310. Pull requests: 264. Merged PRs: 187. Issues: 96. Repositories: 27. " +
        "Followers: 342. Years on GitHub: 9. " +
        "Languages: TypeScript 45.2%, Rust 27.0%, Go 17.8%, CSS 4.6%, Shell 2.9%, Other 2.5%.",
    );
  });

  test("follows the order of the board", () => {
    const file = {
      order: ["languages", "metrics"],
      contributions: { period: "30d", show: ["graph"] },
      metrics: ["contributions", "current_streak"],
      languages: { limit: 1 },
    } satisfies Parameters<typeof config>[0];
    expect(describeBoard(file)).toBe(
      "Languages: TypeScript 45.2%, Other 54.8%. All contributions: 7,444. Current streak: 12 days. Contribution graph, last 30 days.",
    );
  });

  test("says so when there's no code, and doesn't call private repos public", () => {
    const stats: StatsFile = { ...fixture("developer"), repositories: [] };
    const board = (file: object) =>
      renderBoard(config({ metrics: ["stars"], ...file }), stats).dark;
    expect(board({}).match(/No public code to show yet/g)).toHaveLength(2);
    expect(board({ count_private: true }).match(/No code to show yet/g)).toHaveLength(2);
  });

  test("leaves out what's hidden", () => {
    const file = { contributions: { period: "30d", show: ["graph"] }, languages: false } as const;
    expect(
      describeBoard({
        ...file,
        contributions: { period: "30d", show: ["graph"] },
        metrics: ["stars"],
      }),
    ).toBe("Contribution graph, last 30 days. Stars: 1,204.");
  });
});

describe("the files a config asks for", () => {
  const stats = fixture("developer");

  test("are a dark and a light board", () => {
    const { dark, light } = renderBoard(config(), stats);
    expect(renderFiles(config(), stats)).toEqual([
      { path: "assets/gh-stats-board/dark.svg", content: dark },
      { path: "assets/gh-stats-board/light.svg", content: light },
    ]);
  });

  test("and the same for phones, with everything on it but narrow", () => {
    const settings = config({
      layout: "detailed",
      metrics: ["stars", "issues"],
      output: { dark: "a.svg", light: "b/c.SVG", phone: true },
    });
    const files = renderFiles(settings, stats);
    expect(files.map(({ path }) => path)).toEqual([
      "a.svg",
      "b/c.SVG",
      "a-phone.svg",
      "b/c-phone.SVG",
    ]);
    const [wide, , phone] = files.map(({ content }) => parse(content));
    expect(wide?.attributes.width).toBe("846");
    expect(phone?.attributes.width).toBe("320");
    const described = (root?: Element) => root && textOf(elements(root)[2] as Element);
    expect(described(phone)).toBe(described(wide));
  });
});

describe("settings change the picture", () => {
  const stats = fixture("developer");
  const texts = (file: Parameters<typeof config>[0]) =>
    elements(parse(renderBoard(config(file), stats).dark)).filter(({ name }) => name === "text");
  const icons = (file: Parameters<typeof config>[0]) =>
    elements(parse(renderBoard(config(file), stats).dark)).filter(
      ({ attributes }) => attributes.transform !== undefined,
    ).length;

  test("metrics come in the order of the config", () => {
    const labels = texts({
      metrics: ["followers", "stars", "issues"],
      contributions: false,
      languages: false,
    });
    expect(labels.map(textOf)).toEqual([
      "METRICS",
      "Followers",
      "342",
      "Stars",
      "1,204",
      "Issues",
      "96",
    ]);
  });

  test("so do totals and streaks", () => {
    const labels = texts({
      contributions: { period: "30d", show: ["longest_streak", "total"] },
      metrics: false,
      languages: false,
    });
    expect(labels.map(textOf)).toEqual([
      "CONTRIBUTIONS",
      "Last 30 days",
      "Longest streak",
      "48 days",
      "Contributions",
      "75",
    ]);
  });

  test("streaks on their own don't name a period", () => {
    const show = ["current_streak"] as "current_streak"[];
    const labels = texts({
      contributions: { period: "30d", show },
      metrics: false,
      languages: false,
    });
    expect(labels.map(textOf)).not.toContain("Last 30 days");
  });

  test("icons can be on headings, metrics, both or neither", () => {
    expect(icons({ icons: true })).toBe(3 + 8);
    expect(icons({ icons: "sections" })).toBe(3);
    expect(icons({ icons: "metrics" })).toBe(8);
    expect(icons({ icons: false })).toBe(0);
  });

  test("percentages can be left out", () => {
    const shown = texts({
      languages: { percentages: false },
      metrics: false,
      contributions: false,
    });
    expect(shown.map(textOf)).toEqual([
      "LANGUAGES",
      "TypeScript",
      "Rust",
      "Go",
      "CSS",
      "Shell",
      "Other",
    ]);
  });

  test("colours replace the theme's own, one mode at a time", () => {
    const { dark, light } = renderBoard(
      config({ theme: { dark: { background: "#00000000", accent: "#abcdef" } } }),
      stats,
    );
    expect(dark).toContain('fill="#00000000"');
    expect(dark).toContain('fill="#abcdef"');
    expect(dark).not.toContain("#58a6ff");
    expect(light).not.toContain("#abcdef");
  });

  test("there's a frame only if the config asks for one", () => {
    for (const frame of [true, false]) {
      const { dark, height } = renderBoard(config({ theme: { frame } }), stats);
      expect(dark.includes(`width="845" height="${height - 1}"`)).toBe(frame);
    }
  });

  test("a radius of 0 leaves no round corner", () => {
    const { dark } = renderBoard(config({ theme: { radius: 0 } }), stats);
    expect(dark).not.toContain("rx=");
  });

  test("languages without a colour get different ones, and Other is muted", () => {
    const person = fixture("developer");
    for (const repository of person.repositories ?? []) {
      for (const language of repository.languages) language.color = null;
    }
    const { dark } = renderBoard(config({ contributions: false, metrics: false }), person);
    const dots = [...dark.matchAll(/rx="4" fill="(#[^"]+)"/g)].map((match) => match[1]);
    expect(new Set(dots).size).toBe(6);
    expect(dots.at(-1)).toBe("#9198a1");
  });
});
