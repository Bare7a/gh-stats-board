# 📊 GH Stats Board

![Bun](https://img.shields.io/badge/Bun-1.5-f9f1e1?style=for-the-badge&logo=bun&logoColor=f9f1e1)
![License](https://img.shields.io/badge/license-GPL--3.0-blue?style=for-the-badge)
[![Tests](https://img.shields.io/github/actions/workflow/status/Bare7a/gh-stats-board/ci.yml?branch=master&style=for-the-badge&label=tests)](https://github.com/Bare7a/gh-stats-board/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/Bare7a/gh-stats-board?style=for-the-badge&color=success)](https://github.com/Bare7a/gh-stats-board/releases/latest)

> **Your GitHub stats as one board for your profile README, dark and light, drawn in your own repo.**

No server. No sign-up. No tracking.  
Design it in the browser, and a GitHub Action keeps it up to date.

🌐 **[Open the editor](https://gh-stats-board.bare7a.eu/)** · 🎨 **[Presets and themes](docs/looks.md)** · 📖 **[Guide](docs/editor.md)**

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/preset-developer-dark.svg">
  <img alt="A board with a contribution heatmap, eight account metrics and a bar of programming languages" src="docs/images/preset-developer-light.svg">
</picture>

*This board shows sample data.*

---

## 🚀 Quick start

1. **Design it.** Open the [editor](https://gh-stats-board.bare7a.eu/), pick a preset and change what you like. Fill in your username.
2. **Add two files.** Put the config and the workflow it gives you in your profile repo, the one that's named like you. The first board is drawn as soon as they're in.
3. **Show it.** Paste the snippet into that repo's `README.md`.

From then on, the board updates itself once a day.

Prefer a terminal? With [Bun](https://bun.com) installed, run this in your profile repo and commit what it writes:

```sh
bunx gh-stats-board init --username your-name
```

---

## ✨ What you get

- **One board, one design.** Contributions, metrics and languages fit together, and hiding something never leaves a gap.
- **Yours.** A GitHub Action draws it in your own repo. There's no server in between that can go down or hit a limit.
- **Dark and light, always.** GitHub shows the one that matches the visitor's theme.
- **What you see is what you get.** The editor's preview is the real board, not an approximation.
- **Your choice of numbers.** 13 metrics, streaks, languages, and a graph of 30 days, 26 weeks, a year or everything, in any order.
- **Your look.** Four presets, three layouts and three themes to start from, then your own colours, and a narrow version for phones.

<table>
  <tr>
    <td align="center" width="50%"><a href="docs/looks.md"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/theme-catppuccin-dark.svg"><img alt="The same board in the Catppuccin theme" src="docs/images/theme-catppuccin-light.svg" width="100%"></picture></a><br><sub><b>Catppuccin</b></sub></td>
    <td align="center" width="50%"><a href="docs/looks.md"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/theme-gruvbox-dark.svg"><img alt="The same board in the Gruvbox theme" src="docs/images/theme-gruvbox-light.svg" width="100%"></picture></a><br><sub><b>Gruvbox</b></sub></td>
  </tr>
</table>

---

## 📖 Guides

| Page | What it covers |
|---|---|
| [🖌️ The editor](docs/editor.md) | Making a board, putting it on your profile, changing it later, seeing your own numbers, phones |
| [🎨 Presets, layouts and themes](docs/looks.md) | What each one looks like, the order of things, your own colours |
| [⚙️ Every setting](docs/config.md) | The whole config, with values and defaults |
| [🤖 The Action](docs/action.md) | The workflow, its inputs, private work, commits, safety |
| [⌨️ The command line](docs/cli.md) | The same boards on your machine or in another CI |
| [🔎 When something's wrong](docs/troubleshooting.md) | What the messages mean, and why a number can look different |
| [📦 Using it as a library](docs/library.md) | Drawing boards from your own code |

---

## 💡 Good to know

- Boards count public work, and the workflow's own token is all that takes. They can [count private work too](docs/action.md#private-work), with a token of your own. Either only goes to GitHub.
- If GitHub can't be reached or a number is missing, the run fails and your old board stays. It never shows made-up numbers.
- Organisation accounts and GitHub Enterprise Server aren't supported.

---

## 🤝 Contributing

Issues and pull requests are welcome:

- **[Report a bug or ask for a feature](https://github.com/Bare7a/gh-stats-board/issues/new/choose)**
- **[Set the project up](docs/development.md)**, and read [how contributing works](CONTRIBUTING.md)

If the board is useful to you, a ⭐ helps other people find it.

---

## 📄 Licence

[GNU GPL version 3](LICENSE). The icons are GitHub's Octicons, and [other people's work](THIRD_PARTY_NOTICES.md) is listed with its terms.
