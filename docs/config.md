# Config

<!-- Made by `bun run generate` from the schema in packages/core. Change it there. -->

The config lives at `.github/gh-stats-board.yml` in your profile repo. It's optional: without one, you get the `developer` preset. The [editor](https://gh-stats-board.bare7a.eu/) writes it for you, and opens it again when you want to change something.

A small one looks like this:

```yaml
# yaml-language-server: $schema=https://bare7a.github.io/gh-stats-board/schema/v1.json
version: 1
preset: developer
timezone: Europe/Sofia

metrics:
  - stars
  - followers
  - merged_pull_requests

languages:
  exclude:
    - HTML

theme:
  name: gruvbox
```

The first line gives you autocomplete and checks in VS Code (with the YAML extension) and other editors.

## How it's read

- Defaults come first, then the preset, then your file. Groups merge setting by setting. Lists replace the whole list.
- Lists have a line for each item. On one line, as in `[stars, followers]`, they mean the same.
- `false` hides a section. At least one has to stay on.
- Anything unknown or out of range is an error, with its line, and nothing is drawn. `gh-stats-board validate` shows all of them at once.
- Colours need quotes, as in `"#58a6ff"`, because YAML reads `#` as the start of a comment.

## Settings

| Setting | Values | Default | |
|---|---|---|---|
| `version` | `1` | Required | The version of this file's format. |
| `preset` | `developer`, `maintainer`, `contributor`, `minimal` | `developer` | What the board starts from. |
| `username` | Such as `octocat` | The repo's owner | Whose stats to show. Left out, the Action uses the owner of the repo it runs in, and the CLI needs `--username`. |
| `timezone` | Such as `America/New_York` | `UTC` | Decides which day is today. |
| `count_private` | `true`, `false` | `false` | Whether to also count work in private repos. That takes a token of your own. |
| `layout` | `default`, `compact`, `detailed` | From the preset | How the sections are arranged. |
| `width` | 320 to 1200 | 846, or 500 for `compact` | The board's width in pixels. The height follows from the content. |
| `order` | A list of `contributions`, `metrics`, `languages` | `[contributions, metrics, languages]` | Which section comes first, second and third. The ones you leave out follow in their usual order. |
| `contributions` | `false`, or a group, see below | From the preset | The activity graph, the total and the streaks. `false` hides the section. |
| `metrics` | `false`, or a list, see below | From the preset | Account metrics, shown in this order. `false` hides the section. |
| `languages` | `false`, or a group, see below | From the preset | Shares of code by language. `false` hides the section. |
| `exclude_repositories` | Such as `[dotfiles]` | None | Repos to leave out of stars and languages. |
| `icons` | `true`, `false`, `sections`, `metrics` | From the preset | Icons everywhere, nowhere, or only on `sections` or `metrics`. |
| `theme` | a group, see below |  | How the board looks. |
| `output` | a group, see below |  | Where the two boards are written. |

Without `count_private`, private work only shows in the graph, the total and the streaks, and only if you share it on your profile. [Private work](action.md#private-work) shows how to get the token that `count_private` takes.

### `contributions`

| Setting | Values | Default | |
|---|---|---|---|
| `period` | `30d`, `6m`, `12m`, `all` | From the preset | What the graph and the total cover: the last 30 days, 26 weeks or 12 months, or everything since the account was created. Streaks always use the full history. |
| `show` | A list of `graph`, `total`, `current_streak`, `longest_streak` | From the preset | What to show, in this order. Numbers listed before the graph go above it, or to its left if there's room, and the others below or to its right. |

The periods are the last 30 days (`30d`, a bar per day), the last 26 weeks (`6m`, a heatmap), the last 12 months (`12m`, a heatmap like the one on your profile) and everything since you joined (`all`, a bar per year, or per month if there are less than 3 years to show).

### `metrics`

A list, shown in the order you write it.

| Name | Shown as | What it counts |
|---|---|---|
| `stars` | Stars | Stars on your own repos. Forks don't count, archived repos do. |
| `commits` | Commits | Commits since you joined, by GitHub's own rules: mostly on default branches, none in forks. |
| `pull_requests` | Pull requests | Pull requests you opened. |
| `merged_pull_requests` | Merged PRs | Pull requests you opened that were merged. |
| `reviews` | Reviews | Pull request reviews you gave since you joined. |
| `issues` | Issues | Issues you opened. |
| `contributed_to` | Contributed to | Repos you contributed to lately. GitHub only counts recent ones. |
| `repositories` | Repositories | Your own repos. Forks don't count. |
| `followers` | Followers | People who follow you. |
| `account_age` | Years on GitHub | Whole years since you joined. |
| `contributions` | All contributions | Everything GitHub counts as a contribution, since you joined. The contributions section counts its own period instead. |
| `current_streak` | Current streak | Days in a row with a contribution, up to now. It doesn't end today just because there's nothing yet. |
| `longest_streak` | Longest streak | The most days in a row, ever. |

### `languages`

| Setting | Values | Default | |
|---|---|---|---|
| `limit` | 1 to 10 | From the preset, or `5` | How many languages to name. The rest become "Other". |
| `percentages` | `true`, `false` | `true` | Whether to show each language's share. |
| `exclude` | Such as `[HTML, CSS]` | None | Languages to leave out before shares are worked out. |

Shares are bytes of code in your own repos, forks left out. Of each repo, the 20 largest languages count.

### `theme`

| Setting | Values | Default | |
|---|---|---|---|
| `name` | `github`, `catppuccin`, `gruvbox` | `github` | A built-in theme. |
| `frame` | `true`, `false` | `false` | Whether to draw a box around the whole board. GitHub already draws one around your README. |
| `radius` | 0 to 24 | `12` | How round a frame's corners are, in pixels. Sections and number boxes are a little less round. |
| `font` | `system`, `mono` | `system` | The visitor's own system font, or their monospace font. |
| `dark` | a group, see below | The theme's own | Colours that replace the theme's own on the dark board. |
| `light` | a group, see below | The theme's own | Colours that replace the theme's own on the light board. |

### `theme.dark` and `theme.light`

Each colour you leave out stays the theme's own. Write them as `"#rgb"`, `"#rrggbb"` or `"#rrggbbaa"`.

| Colour | Used for |
|---|---|
| `background` | Behind numbers, and around the sections if there's a `frame`. `#00000000` is see-through. |
| `card` | Section backgrounds. |
| `border` | Outlines and dividers. |
| `text` | Main text. |
| `muted` | Secondary text. |
| `accent` | Icons, bars and highlights. |
| `graph` | Five heatmap colours: empty, then four shades from quiet to busy. |

### `output`

| Setting | Values | Default | |
|---|---|---|---|
| `dark` | A path ending in `.svg` | `assets/gh-stats-board/dark.svg` | Where the dark board goes, from the repo root. |
| `light` | A path ending in `.svg` | `assets/gh-stats-board/light.svg` | Where the light board goes, from the repo root. |
| `phone` | `true`, `false` | `false` | Whether to also write a narrow pair for phones, such as `dark-phone.svg`, which the README snippet then shows on small screens. |

Paths start at the root of the repo and can't leave it. With `phone` on, the README snippet changes too, so copy it again. Turning `phone` off later leaves the two extra files behind for you to delete.
