# Presets, layouts and themes

All pictures show sample data. Every setting works with every layout and theme, and [the config reference](config.md) lists all of them.

## Presets

A preset is where a board starts. Your config only has to say what's different.

### `developer`

For most people. The `default` layout with the last 12 months, eight metrics and five languages.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="images/preset-developer-dark.svg">
  <img alt="The developer preset" src="images/preset-developer-light.svg">
</picture>

### `maintainer`

For people with popular repos. The `detailed` layout, with stars and followers first and eight languages.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="images/preset-maintainer-dark.svg">
  <img alt="The maintainer preset" src="images/preset-maintainer-light.svg">
</picture>

### `contributor`

For people who mostly work in other people's repos. Merged pull requests come first, then all pull requests and reviews.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="images/preset-contributor-dark.svg">
  <img alt="The contributor preset" src="images/preset-contributor-light.svg">
</picture>

### `minimal`

Small and quiet. The `compact` layout with 26 weeks and four metrics, without icons or languages.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="images/preset-minimal-dark.svg">
  <img alt="The minimal preset" src="images/preset-minimal-light.svg">
</picture>

## Layouts

| Layout | How it's arranged | Usual width |
|---|---|---|
| `default` | Contributions beside metrics, languages below | 846 |
| `detailed` | Every section on its own row, with more room | 846 |
| `compact` | The same rows, with smaller text and spacing | 500 |

- You set the width, from 320 to 1200. The height is whatever the content needs, so hiding something never leaves a gap.
- 846 pixels is as wide as GitHub shows a profile README on a desktop.
- When `default` gets too narrow for two sections next to each other, they go below each other.
- When a heatmap gets too narrow, it wraps onto a second strip.

### The order of the sections

Put them in any order. Naming the first one is enough, and the others follow:

```yaml
order:
  - languages
```

In `default`, contributions and metrics share a row while they're next to each other. Each gets its own row if

- languages are between them,
- the board is too narrow for both, or
- most of the contributions card would stay empty: with only the graph next to eleven or more metrics, or only one number next to a long list.

### The order inside contributions

`show` lists what's in the section, in order. Numbers before the graph go above it, and the others below:

```yaml
contributions:
  show:
    - total
    - graph
    - current_streak
    - longest_streak
```

A `6m` heatmap leaves room beside it on a wide board. There, the numbers go to its left or right instead, as long as they're all on the same side of it in the list.

### Numbers without the graph

`contributions`, `current_streak` and `longest_streak` are metrics too, so you can hide the contributions section and keep its numbers:

```yaml
contributions: false

metrics:
  - contributions
  - current_streak
  - longest_streak
  - stars
  - followers
```

As a metric, contributions are counted since you joined. In their own section they're counted for its period.

## Themes

`github` is the one in the pictures above. All themes come with a dark and a light set.

### `catppuccin`

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="images/theme-catppuccin-dark.svg">
  <img alt="The catppuccin theme" src="images/theme-catppuccin-light.svg">
</picture>

### `gruvbox`

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="images/theme-gruvbox-dark.svg">
  <img alt="The gruvbox theme" src="images/theme-gruvbox-light.svg">
</picture>

### Your own colours

Replace any colour, for each mode on its own:

```yaml
theme:
  name: github
  dark:
    accent: "#ff7b72"
  light:
    accent: "#cf222e"
```

In the built-in themes, text has a contrast of at least 4.5 to 1 with what's behind it. The editor tells you when your own colours fall below that.

### A frame

GitHub already draws a box around your README, so the board has none of its own. For a board that's shown somewhere else, you can turn one on:

```yaml
theme:
  frame: true
```

It has the theme's `background`, and the sections move in to make room.

## How the heatmap is shaded

Days without contributions are empty. The others are split into four equal groups by how busy they were, and the busier the group, the stronger its colour. GitHub uses equal steps up to your busiest day instead, so one record day can make a whole year look pale there. That's why an active year looks fuller here than on your profile. The numbers are the same.
