// Invented people for the editor and the tests. Seeded, so every run gives the same files.

import type { StatsCounts, StatsDay, StatsFile, StatsRepository } from "@gh-stats-board/core";

const TODAY = "2026-12-29";
const MS_PER_DAY = 86_400_000;

interface Person {
  seed: number;
  login: string;
  name: string | null;
  createdAt: string;
  counts: Omit<StatsCounts, "repositories">;
  activity: Activity;
  /** Across all years. */
  commits: number;
  reviews: number;
  stars: number;
  /** Bytes per language. */
  languages: Record<string, number>;
  repositories: readonly string[];
}

interface Activity {
  /** Average per working day, for each year since joining. */
  perYear: readonly number[];
  /** How busy weekend days are next to working days. */
  weekend: number;
  /** Chance of an empty working day. */
  idle: number;
  currentStreak: number;
  longestStreak: number;
  /** When the longest streak ended. */
  longestStreakEnd: string;
  /** Over the last 53 weeks. */
  lastYear: number;
}

const COLORS: Readonly<Record<string, string | null>> = {
  TypeScript: "#3178c6",
  JavaScript: "#f1e05a",
  Rust: "#dea584",
  Go: "#00ADD8",
  CSS: "#663399",
  Shell: "#89e051",
  HTML: "#e34c26",
  Dockerfile: "#384d54",
  Makefile: "#427819",
  Python: "#3572A5",
  C: "#555555",
  "C++": "#f34b7d",
  Zig: "#ec915c",
  Lua: "#000080",
  Nix: "#7e7eff",
  Ruby: "#701516",
  "Jupyter Notebook": "#DA5B0B",
  "Linker Script": null,
  SWIG: null,
};

const PEOPLE: Readonly<Record<string, Person>> = {
  developer: {
    seed: 7,
    login: "sample-developer",
    name: "Robin Sample",
    createdAt: "2017-05-09T08:21:44Z",
    counts: {
      followers: 342,
      pullRequests: 264,
      mergedPullRequests: 187,
      issues: 96,
      contributedTo: 14,
    },
    activity: {
      perYear: [0.8, 1.4, 1.9, 2.8, 2.2, 3.1, 3.6, 3.9, 4.4, 4.9],
      weekend: 0.45,
      idle: 0.24,
      currentStreak: 12,
      longestStreak: 48,
      longestStreakEnd: "2024-04-21",
      lastYear: 1482,
    },
    commits: 3310,
    reviews: 412,
    stars: 1204,
    languages: {
      TypeScript: 904_000,
      Rust: 540_000,
      Go: 356_000,
      CSS: 92_000,
      Shell: 58_000,
      HTML: 31_000,
      Dockerfile: 12_000,
      Makefile: 7000,
    },
    repositories: [
      "dotfiles",
      "homepage",
      "tiny-queue",
      "log-lantern",
      "paperboat",
      "rust-by-doing",
      "go-snippets",
      "calendar-heat",
      "mdlint-lite",
      "quiet-cli",
      "sprout",
      "weather-strip",
      "pixel-garden",
      "notes-to-self",
      "port-authority",
      "json-sieve",
      "cargo-shelf",
      "tide-table",
      "form-follows",
      "bench-press",
      "habit-loop",
      "static-kiln",
      "wavelet-demo",
      "keymap",
      "advent-2024",
      "advent-2025",
      "talks",
    ],
  },
  maintainer: {
    seed: 21,
    login: "sample-maintainer",
    name: "Alex Example",
    createdAt: "2013-02-17T19:02:10Z",
    counts: {
      followers: 6240,
      pullRequests: 1873,
      mergedPullRequests: 1651,
      issues: 1290,
      contributedTo: 38,
    },
    activity: {
      perYear: [1.6, 3, 4.8, 6.2, 7.5, 8.1, 7.2, 9.4, 11, 9.8, 8.7, 9.1, 10.2, 9.6],
      weekend: 0.6,
      idle: 0.1,
      currentStreak: 37,
      longestStreak: 211,
      longestStreakEnd: "2021-08-02",
      lastYear: 3127,
    },
    commits: 18_420,
    reviews: 5316,
    stars: 48_730,
    languages: {
      Rust: 6_420_000,
      TypeScript: 3_180_000,
      Python: 1_240_000,
      C: 890_000,
      Shell: 312_000,
      Lua: 236_000,
      Nix: 148_000,
      Zig: 121_000,
      Makefile: 64_000,
      Dockerfile: 38_000,
      HTML: 31_000,
      "Linker Script": 9000,
    },
    repositories: [
      "ferryman",
      "ferryman-plugins",
      "ferryman-docs",
      "ferryman-action",
      "awesome-ferryman",
      "lantern-db",
      "lantern-db-client",
      "tokenizer-bench",
      "slowlog",
      "ratelimit-rs",
      "parquet-peek",
      "nixpkgs-overlay",
      "nvim-config",
      "zig-ring",
      "c-minus",
      "arena-alloc",
      "grammar-zoo",
      "py-ferryman",
      "wasm-shelf",
      "release-robot",
      "changelog-lint",
      "homebrew-ferryman",
      "docker-ferryman",
      "benchmarks",
      "talks",
      "blog",
      "issue-templates",
      "playground",
      "until-done",
      "cronwatch",
      "sigterm",
      "backoff-ts",
      "cursor-pages",
      "dotfiles",
    ],
  },
  contributor: {
    seed: 33,
    login: "sample-contributor",
    name: "Sam Placeholder",
    createdAt: "2019-09-30T11:47:05Z",
    counts: {
      followers: 118,
      pullRequests: 1106,
      mergedPullRequests: 942,
      issues: 203,
      contributedTo: 61,
    },
    activity: {
      perYear: [1.1, 2.4, 3.2, 4.6, 5.3, 5.9, 6.4, 6.8],
      weekend: 0.15,
      idle: 0.18,
      currentStreak: 2,
      longestStreak: 19,
      longestStreakEnd: "2025-10-17",
      lastYear: 1836,
    },
    commits: 4870,
    reviews: 2214,
    stars: 86,
    languages: {
      Python: 412_000,
      "Jupyter Notebook": 268_000,
      "C++": 141_000,
      JavaScript: 73_000,
      Shell: 18_000,
      Ruby: 11_000,
      SWIG: 4000,
    },
    repositories: [
      "patches",
      "scratchpad",
      "repro-cases",
      "docs-fixes",
      "conference-notes",
      "bisect-helper",
      "typo-hunter",
      "sparse-demo",
      "homework",
    ],
  },
};

/** Three complete samples, then edge cases for the tests. */
export function createFixtures(): Record<string, StatsFile> {
  const developer = createPerson(PEOPLE.developer as Person);
  return {
    developer,
    maintainer: createPerson(PEOPLE.maintainer as Person),
    contributor: createPerson(PEOPLE.contributor as Person),
    "new-account": createNewAccount(),
    "long-names": createLongNames(),
    "large-numbers": createLargeNumbers(),
  };
}

function createPerson(person: Person): StatsFile {
  const random = createRandom(person.seed);
  const days = createDays(person, random);
  const byYear = new Map<number, number>();
  for (const { date, count } of days) {
    const year = Number(date.slice(0, 4));
    byYear.set(year, (byYear.get(year) ?? 0) + count);
  }
  const totals = [...byYear.values()];
  const commits = split(person.commits, totals);
  const reviews = split(person.reviews, totals);
  return createFile({
    user: { login: person.login, name: person.name, createdAt: person.createdAt },
    counts: { ...person.counts, repositories: person.repositories.length },
    history: {
      complete: true,
      years: [...byYear.keys()].map((year, index) => ({
        year,
        commits: commits[index] ?? 0,
        reviews: reviews[index] ?? 0,
      })),
      days,
    },
    repositories: createRepositories(person, random),
  });
}

function createDays({ createdAt, activity }: Person, random: () => number): StatsDay[] {
  const start = dayNumber(`${createdAt.slice(0, 4)}-01-01`);
  const joined = dayNumber(createdAt.slice(0, 10));
  const today = dayNumber(TODAY);
  const firstYear = Number(createdAt.slice(0, 4));
  const counts = Array.from({ length: today - start + 1 }, (_, index) => {
    const day = start + index;
    if (day < joined) return 0;
    const isWeekend = weekday(day) === 0 || weekday(day) === 6;
    const average = activity.perYear[Number(dateOf(day).slice(0, 4)) - firstYear] ?? 1;
    const idle = isWeekend ? 1 - (1 - activity.idle) * activity.weekend : activity.idle;
    if (random() < idle) return 0;
    // Mostly ordinary days, now and then a very busy one.
    return 1 + Math.floor(-Math.log(1 - random()) * average * (isWeekend ? 0.6 : 1));
  });

  const at = (date: string) => dayNumber(date) - start;
  limitRuns(counts, Math.floor(activity.longestStreak * 0.7));
  plantRun(counts, at(activity.longestStreakEnd), activity.longestStreak, random);
  plantRun(counts, counts.length - 1, activity.currentStreak, random);
  const weeks = 52 * 7 + weekday(today) + 1;
  fitTotal(counts, counts.length - weeks, activity.lastYear, random);
  return counts.map((count, index) => ({ date: dateOf(start + index), count }));
}

/** Breaks up streaks longer than the intended one. */
function limitRuns(counts: number[], longest: number): void {
  let run = 0;
  for (const [index, count] of counts.entries()) {
    run = count > 0 ? run + 1 : 0;
    if (run > longest) {
      counts[index] = 0;
      run = 0;
    }
  }
}

/** A streak of exactly this length, ending at `end`. */
function plantRun(counts: number[], end: number, length: number, random: () => number): void {
  for (let index = end - length + 1; index <= end; index += 1) {
    if (counts[index] === 0) counts[index] = 1 + Math.floor(random() * 4);
  }
  counts[end - length] = 0;
  if (end + 1 < counts.length) counts[end + 1] = 0;
}

/** Nudges busy days until they add up to `total`. Empty days stay empty. */
function fitTotal(counts: number[], start: number, total: number, random: () => number): void {
  const active = [...counts.keys()].filter((index) => index >= start && (counts[index] ?? 0) > 0);
  let current = active.reduce((sum, index) => sum + (counts[index] ?? 0), 0);
  while (current !== total) {
    const index = active[Math.floor(random() * active.length)] as number;
    const count = counts[index] as number;
    if (current < total) {
      counts[index] = count + 1;
      current += 1;
    } else if (count > 1) {
      counts[index] = count - 1;
      current -= 1;
    }
  }
}

function createRepositories(person: Person, random: () => number): StatsRepository[] {
  const { repositories: names, languages } = person;
  // A few repos get most of the stars.
  const popularity = names.map(() => (random() < 0.35 ? random() ** 4 * 100 : random()));
  const stars = split(person.stars, popularity);
  const repositories = names.map((name, index): StatsRepository => ({
    name,
    stars: stars[index] ?? 0,
    languages: [],
  }));
  for (const [language, bytes] of Object.entries(languages)) {
    const used = names.map(() => (random() < 0.4 ? random() ** 2 : 0));
    // Somebody has to use it.
    if (!used.some((share) => share > 0)) used[Math.floor(random() * used.length)] = 1;
    for (const [index, part] of split(bytes, used).entries()) {
      if (part === 0) continue;
      repositories[index]?.languages.push({
        name: language,
        color: COLORS[language] ?? null,
        bytes: part,
      });
    }
  }
  for (const repository of repositories) {
    repository.languages.sort((a, b) => b.bytes - a.bytes || (a.name < b.name ? -1 : 1));
  }
  return repositories;
}

/** Joined this month, with almost nothing to show. */
function createNewAccount(): StatsFile {
  const counts = new Map([
    ["2026-12-12", 1],
    ["2026-12-27", 2],
  ]);
  return createFile({
    user: { login: "sample-newcomer", name: null, createdAt: "2026-12-12T21:30:00Z" },
    counts: {
      followers: 0,
      pullRequests: 0,
      mergedPullRequests: 0,
      issues: 1,
      repositories: 0,
      contributedTo: 0,
    },
    history: {
      complete: true,
      years: [{ year: 2026, commits: 2, reviews: 0 }],
      days: range("2026-01-01", TODAY).map((date) => ({ date, count: counts.get(date) ?? 0 })),
    },
    repositories: [],
  });
}

/** Names as long and awkward as they come. */
function createLongNames(): StatsFile {
  const names = [
    "A Programming Language With An Exceptionally Long And Descriptive Name",
    "Quotes \"&\" <Tags> \u0026amp; 'Apostrophes'",
    "とても長い名前のプログラミング言語とその仲間たち",
    "WWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWW",
    "👩‍💻👩‍💻👩‍💻👩‍💻👩‍💻👩‍💻👩‍💻👩‍💻👩‍💻👩‍💻👩‍💻👩‍💻",
    "Game Maker Language",
    "Jupyter Notebook",
    "Go",
  ];
  const random = createRandom(5);
  const days = range("2020-01-01", TODAY).map((date) => ({
    date,
    count: random() < 0.5 ? 0 : 1 + Math.floor(random() * 9),
  }));
  return createFile({
    user: {
      login: "sample-with-a-name-as-long-as-allowed39",
      name: 'Bartholomew "Bart" <Longname> & Sons, the Third of His Name',
      createdAt: "2020-06-15T00:00:00Z",
    },
    counts: {
      followers: 12,
      pullRequests: 34,
      mergedPullRequests: 21,
      issues: 5,
      repositories: 1,
      contributedTo: 3,
    },
    history: {
      complete: true,
      years: [2020, 2021, 2022, 2023, 2024, 2025, 2026].map((year) => ({
        year,
        commits: 100,
        reviews: 10,
      })),
      days,
    },
    repositories: [
      {
        name: "a-repository-name-that-goes-on-for-as-long-as-github-lets-it-go-on-which-is-one-hundred-characters-ok",
        stars: 7,
        languages: names.map((name, index) => ({
          name,
          color: index % 2 === 0 ? null : "#3178c6",
          bytes: 1000 - index * 100,
        })),
      },
    ],
  });
}

/** Numbers beyond anyone's, and a day that dwarfs all others. */
function createLargeNumbers(): StatsFile {
  const random = createRandom(11);
  const days = range("2008-01-01", TODAY).map((date) => ({
    date,
    count: 1 + Math.floor(random() * 5000),
  }));
  const busiest = days.at(-40);
  if (busiest !== undefined) busiest.count = 1_000_000;
  const years = Array.from({ length: 19 }, (_, index) => ({
    year: 2008 + index,
    commits: 123_456_789,
    reviews: 98_765_432,
  }));
  return createFile({
    user: { login: "sample-giant", name: "Very Large Sample", createdAt: "2008-02-29T00:00:00Z" },
    counts: {
      followers: 999_950,
      pullRequests: 9_999,
      mergedPullRequests: 10_000,
      issues: 1_000_000,
      repositories: 99_950,
      contributedTo: 999,
    },
    history: { complete: true, years, days },
    repositories: Array.from({ length: 12 }, (_, index) => ({
      name: `giant-${index}`,
      stars: 987_654_321,
      languages: Object.entries(COLORS).map(([name, color], place) => ({
        name,
        color,
        bytes: Math.floor(1e12 / (place + 1)),
      })),
    })),
  });
}

function createFile(
  parts: Omit<StatsFile, "version" | "source" | "fetchedAt" | "today">,
): StatsFile {
  return {
    version: 1,
    source: "sample",
    fetchedAt: `${TODAY}T04:37:00Z`,
    today: TODAY,
    ...parts,
  };
}

/** Nothing lost to rounding. */
function split(total: number, weights: readonly number[]): number[] {
  const sum = weights.reduce((a, b) => a + b, 0);
  let before = 0;
  let given = 0;
  return weights.map((weight) => {
    before += weight;
    const upToHere = Math.round((before / sum) * total);
    const part = upToHere - given;
    given = upToHere;
    return part;
  });
}

function range(from: string, to: string): string[] {
  const start = dayNumber(from);
  return Array.from({ length: dayNumber(to) - start + 1 }, (_, index) => dateOf(start + index));
}

function dayNumber(date: string): number {
  return Date.parse(date) / MS_PER_DAY;
}

function dateOf(day: number): string {
  return new Date(day * MS_PER_DAY).toISOString().slice(0, 10);
}

function weekday(day: number): number {
  return (day + 4) % 7;
}

/** mulberry32: small, fast and the same everywhere. */
function createRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4_294_967_296;
  };
}

/** One day per line, for small diffs. */
export function formatFixture(stats: StatsFile): string {
  return `${JSON.stringify(stats, null, 2)
    .replace(/\{\s+"date": ("[^"]+"),\s+"count": (\d+)\s+\}/g, '{ "date": $1, "count": $2 }')
    .replace(
      /\{\s+"name": ("(?:[^"\\]|\\.)*"),\s+"color": ("[^"]+"|null),\s+"bytes": (\d+)\s+\}/g,
      '{ "name": $1, "color": $2, "bytes": $3 }',
    )
    .replace(
      /\{\s+"year": (\d+),\s+"commits": (\d+),\s+"reviews": (\d+)\s+\}/g,
      '{ "year": $1, "commits": $2, "reviews": $3 }',
    )}\n`;
}
