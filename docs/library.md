# Using it as a library

The npm package has two parts. Both are ES modules with types.

| Import | What's in it | Runs in |
|---|---|---|
| `gh-stats-board` | Configs, drawing and snippets. No files, no network, no clock | Browsers, Node, Bun |
| `gh-stats-board/github` | `fetchStats()` | Anything with `fetch` |

It's under the [GNU GPL version 3](../LICENSE), so it's for projects with a compatible licence.

## Draw a board

```ts
import { neededData, parseConfig, renderBoard } from "gh-stats-board";
import { fetchStats } from "gh-stats-board/github";

const result = parseConfig("version: 1\npreset: minimal\n");
if ("problems" in result) throw new Error(result.problems[0]?.message);
const { config } = result;

const stats = await fetchStats({
  username: "octocat",
  token: process.env.GITHUB_TOKEN ?? "",
  needs: neededData(config),
  timezone: config.timezone,
});

const { dark, light, width, height } = renderBoard(config, stats);
```

`dark` and `light` are SVG source. The same config and stats always give the same files.

## What's there

| Export | What it does |
|---|---|
| `parseConfig(yaml)` | Reads a config. Returns `{ config }`, or `{ problems }` with lines and messages |
| `resolveConfig(file)`, `presetConfig(name)` | Makes a config from an object, or from a preset |
| `configYaml(config)`, `fullConfigYaml(config)` | Writes a config back, with only what differs from its preset or with everything |
| `configJsonSchema()` | The JSON Schema for config files |
| `neededData(config)` | What to fetch for a config |
| `parseStats(json)`, `checkStats(value)` | Reads and checks a stats file |
| `renderBoard(config, stats)` | Draws both boards |
| `renderFiles(config, stats)` | The same as files with their paths, phone versions included |
| `workflowYaml(config, time)`, `readmeSnippet(config)` | The files to put in a repo. `time` is when the workflow runs, such as `{ hour: 4, minute: 37 }` in UTC |
| `workflowTime(Math.random)` | Picks such a time, away from the start of the hour, when GitHub is busiest |
| `contrastWarnings(config)` | Text colours that are hard to read |
| `fetchStats(options)` | Fetches a stats file from GitHub. It counts public work, and refuses tokens that would mix in private work. With `count_private` in the config, it takes [the user's own token](action.md#private-work) |

## When something fails

- `renderBoard()` throws a `MissingStatsError` if the stats lack something the config shows. It never fills in a number.
- `fetchStats()` throws a `GitHubError`. Its `kind` is `token`, `rate-limit`, `network`, `unknown-user` or `answer`.

## Showing boards on a page

Show them as images, for example with a `data:` address in an `<img>`. That's how GitHub treats them, and an image can't run anything:

```ts
image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(dark)}`;
```
