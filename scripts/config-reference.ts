// Writes docs/config.md from the schema, so it can't promise what the parser doesn't do.

import {
  configJsonSchema,
  configYaml,
  METRIC_LABELS,
  type MetricName,
  METRICS,
  PERIOD_LABELS,
  presetConfig,
} from "@gh-stats-board/core";

interface Schema {
  description?: string;
  type?: string;
  const?: unknown;
  enum?: unknown[];
  anyOf?: Schema[];
  items?: Schema | Schema[];
  properties?: Record<string, Schema>;
  minimum?: number;
  maximum?: number;
  default?: unknown;
  examples?: unknown[];
}

const METRIC_NOTES: Readonly<Record<MetricName, string>> = {
  stars: "Stars on your own repos. Forks don't count, archived repos do.",
  commits:
    "Commits since you joined, by GitHub's own rules: mostly on default branches, none in forks.",
  pull_requests: "Pull requests you opened.",
  merged_pull_requests: "Pull requests you opened that were merged.",
  reviews: "Pull request reviews you gave since you joined.",
  issues: "Issues you opened.",
  contributed_to: "Repos you contributed to lately. GitHub only counts recent ones.",
  repositories: "Your own repos. Forks don't count.",
  followers: "People who follow you.",
  account_age: "Whole years since you joined.",
  contributions:
    "Everything GitHub counts as a contribution, since you joined. The contributions section counts its own period instead.",
  current_streak:
    "Days in a row with a contribution, up to now. It doesn't end today just because there's nothing yet.",
  longest_streak: "The most days in a row, ever.",
};

/** Defaults that aren't one fixed value. */
const DEFAULTS: Readonly<Record<string, string>> = {
  version: "Required",
  username: "The repo's owner",
  layout: "From the preset",
  width: "846, or 480 for `compact`",
  contributions: "From the preset",
  metrics: "From the preset",
  languages: "From the preset",
  icons: "From the preset",
  theme: "",
  output: "",
  "contributions.period": "From the preset",
  "contributions.show": "From the preset",
  "languages.limit": "From the preset, or `5`",
  "languages.percentages": "`true`",
  "theme.dark": "The theme's own",
  "theme.light": "The theme's own",
};

export function configReference(): string {
  const { properties = {} } = configJsonSchema() as Schema;
  const group = (name: string) => groupOf(properties[name])?.properties ?? {};
  const theme = group("theme");
  const colors = groupOf(theme.dark)?.properties ?? {};
  const metrics = METRICS.map(
    (name) => `| \`${name}\` | ${METRIC_LABELS[name]} | ${METRIC_NOTES[name]} |`,
  );

  return `# Config

<!-- Made by \`bun run generate\` from the schema in packages/core. Change it there. -->

The config lives at \`.github/gh-stats-board.yml\` in your profile repo. It's optional: without one, you get the \`developer\` preset. The [editor](https://gh-stats-board.bare7a.eu/) writes it for you, and opens it again when you want to change something.

A small one looks like this:

\`\`\`yaml
${exampleConfig()}\`\`\`

The first line gives you autocomplete and checks in VS Code (with the YAML extension) and other editors.

## How it's read

- Defaults come first, then the preset, then your file. Groups merge setting by setting. Lists replace the whole list.
- Lists have a line for each item. On one line, as in \`[stars, followers]\`, they mean the same.
- \`false\` hides a section. At least one has to stay on.
- Anything unknown or out of range is an error, with its line, and nothing is drawn. \`gh-stats-board validate\` shows all of them at once.
- Colours need quotes, as in \`"#58a6ff"\`, because YAML reads \`#\` as the start of a comment.

## Settings

${table(properties)}

Without \`count_private\`, private work only shows in the graph, the total and the streaks, and only if you share it on your profile. [Private work](action.md#private-work) shows how to get the token that \`count_private\` takes.

### \`contributions\`

${table(group("contributions"), "contributions.")}

The periods are the ${PERIOD_LABELS["30d"].toLowerCase()} (\`30d\`, a bar per day), the ${PERIOD_LABELS["6m"].toLowerCase()} (\`6m\`, a heatmap), the ${PERIOD_LABELS["12m"].toLowerCase()} (\`12m\`, a heatmap like the one on your profile) and everything since you joined (\`all\`, a bar per year, or per month if there are less than 3 years to show).

### \`metrics\`

A list, shown in the order you write it.

| Name | Shown as | What it counts |
|---|---|---|
${metrics.join("\n")}

### \`languages\`

${table(group("languages"), "languages.")}

Shares are bytes of code in your own repos, forks left out. Of each repo, the 20 largest languages count.

### \`theme\`

${table(theme, "theme.")}

### \`theme.dark\` and \`theme.light\`

Each colour you leave out stays the theme's own. Write them as \`"#rgb"\`, \`"#rrggbb"\` or \`"#rrggbbaa"\`.

| Colour | Used for |
|---|---|
${Object.entries(colors)
  .map(([name, { description = "" }]) => `| \`${name}\` | ${description} |`)
  .join("\n")}

### \`output\`

${table(group("output"), "output.")}

Paths start at the root of the repo and can't leave it. With \`phone\` on, the README snippet changes too, so copy it again. Turning \`phone\` off later leaves the two extra files behind for you to delete.
`;
}

function exampleConfig(): string {
  const config = presetConfig("developer");
  config.timezone = "Europe/Sofia";
  config.metrics = ["stars", "followers", "merged_pull_requests"];
  config.theme.name = "gruvbox";
  if (config.languages !== false) config.languages.exclude = ["HTML"];
  return configYaml(config);
}

/** The group behind a setting that can also be `false`. */
function groupOf(schema: Schema | undefined): Schema | undefined {
  if (schema?.properties !== undefined) return schema;
  return schema?.anyOf?.find((option) => option.properties !== undefined);
}

function table(properties: Record<string, Schema>, prefix = ""): string {
  const rows = Object.entries(properties).map(([name, schema]) => {
    const path = `${prefix}${name}`;
    const fallback = DEFAULTS[path] ?? code(schema.default);
    return `| \`${name}\` | ${values(schema)} | ${fallback} | ${schema.description ?? ""} |`;
  });
  return ["| Setting | Values | Default | |", "|---|---|---|---|", ...rows].join("\n");
}

/** What a setting can be, in words. */
function values(schema: Schema): string {
  const [example] = schema.examples ?? [];
  if (example !== undefined) return `Such as ${code(example)}`;
  if (schema.const !== undefined) return code(schema.const);
  if (schema.enum !== undefined) return schema.enum.map(code).join(", ");
  if (schema.anyOf !== undefined) return schema.anyOf.map(values).join(", or ");
  if (schema.properties !== undefined) return "a group, see below";
  if (schema.type === "integer") return `${schema.minimum} to ${schema.maximum}`;
  if (schema.type === "boolean") return "`true`, `false`";
  if (schema.type === "array") {
    const { items } = schema;
    const isMetrics = !Array.isArray(items) && (items?.enum?.length ?? 0) > 5;
    if (isMetrics) return "a list, see below";
    return Array.isArray(items) || items === undefined ? "A list" : `A list of ${values(items)}`;
  }
  return schema.default === undefined ? "Text" : "A path ending in `.svg`";
}

function code(value: unknown): string {
  if (value === undefined) return "";
  if (Array.isArray(value)) return value.length === 0 ? "None" : `\`[${value.join(", ")}]\``;
  return `\`${typeof value === "string" ? value : JSON.stringify(value)}\``;
}
