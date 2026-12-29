// Words that no spelling check would match.
const SYNONYMS: Readonly<Record<string, string>> = {
  user: "username",
  login: "username",
  time_zone: "timezone",
  tz: "timezone",
  private: "count_private",
  include_private: "count_private",
  colors: "theme",
  colours: "theme",
  prs: "pull_requests",
  merged_prs: "merged_pull_requests",
  merged: "merged_pull_requests",
  repos: "repositories",
  streak: "current_streak",
  heatmap: "graph",
  "1y": "12m",
  year: "12m",
  "365d": "12m",
  month: "30d",
  "1m": "30d",
  lifetime: "all",
  monospace: "mono",
};

/** Undefined when nothing is close enough. */
export function closest(input: string, options: readonly string[]): string | undefined {
  const wanted = input.toLowerCase();
  const synonym = SYNONYMS[wanted];
  if (synonym !== undefined && options.includes(synonym)) return synonym;

  let best: string | undefined;
  let bestDistance = Infinity;
  for (const option of options) {
    const distance = editDistance(simplify(input), simplify(option));
    if (distance < bestDistance) {
      best = option;
      bestDistance = distance;
    }
  }
  const allowed = Math.max(1, Math.floor(input.length / 3));
  return bestDistance <= allowed ? best : undefined;
}

/** `Pull-Requests` is `pull_requests`. */
function simplify(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]/g, "");
}

/** Letters to add, drop, change or swap. */
function editDistance(a: string, b: string): number {
  let beforeLast: number[] = [];
  let last = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i += 1) {
    const row = [i];
    for (let j = 1; j <= b.length; j += 1) {
      const change = a[i - 1] === b[j - 1] ? 0 : 1;
      let distance = Math.min(at(last, j) + 1, at(row, j - 1) + 1, at(last, j - 1) + change);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        distance = Math.min(distance, at(beforeLast, j - 2) + 1);
      }
      row.push(distance);
    }
    beforeLast = last;
    last = row;
  }
  return at(last, b.length);
}

function at(row: readonly number[], index: number): number {
  return row[index] ?? Infinity;
}
