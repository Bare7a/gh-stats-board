# The editor

[gh-stats-board.bare7a.eu](https://gh-stats-board.bare7a.eu/) is the easiest way to make a board. It needs no account and no token, and it never talks to GitHub or anyone else: everything happens in your browser.

## Make a board

1. Pick a preset that fits you. [Presets, layouts and themes](looks.md) shows all of them.
2. Fill in your GitHub username. The preview keeps showing sample data. Your own numbers come in once the board is in your repo.
3. Change what you like on the left. Click a group, such as **Metrics**, to unfold its settings. The preview is the real board, so what you see is what your README will show.
4. Press **Get the files** below the preview.

Next to the preview you can switch between the dark and the light board, and see it as wide as GitHub shows it on a desktop, a tablet or a phone. If your window is too narrow for that, the board is shown smaller, and a note says how much.

## Put it on your profile

Your GitHub profile shows the README of the repo that has the same name as you, such as `octocat/octocat`. If you don't have it yet, the editor links to the page that creates it. Make it public, and have GitHub add a README.

It gives you three things to put on its `main` branch. If yours is called `master`, press **Switch to master**, and the links fit. You can copy or download each one, or open the right page on GitHub, with the content copied and ready to paste:

| | Where it goes | What it does |
|---|---|---|
| **Config** | `.github/gh-stats-board.yml` | Says what's on your board |
| **Workflow** | `.github/workflows/update-stats.yml` | Draws the board now, once a day, and whenever the config changes |
| **README** | Anywhere in `README.md` | Shows the board |

Add them in this order. The board shows up after the workflow has run, usually within a minute.

With **Count private work** turned on, there's one step before these: a token of your own. The editor links to the right pages, and [Private work](action.md#private-work) has the details.

## Change it later

- **Open a config…**, below the presets, takes the config from your repo. If something's wrong with it, the problem is shown next to its line.
- When you're done, paste the new config over the old one. **Edit it** opens the file on GitHub. The README snippet only changes with your username, the file paths and the phone version, and the workflow only with **Count private work**.
- The address bar always holds a link to the board you're looking at. **Copy link**, below the preview, is for sending it to someone or keeping it.
- The browser remembers your last board. When a preset, another config or a second tab takes its place, **Bring it back** returns to it.
- Someone else's link doesn't replace your board either. It's only saved once you change something about it.

None of this includes your stats. A link only holds the config.

## See your own numbers

If you have [Bun](https://bun.com), you can preview the board with your own stats:

```sh
GITHUB_TOKEN=your-token bunx gh-stats-board fetch --username your-name
```

Run it in your profile repo, so it finds your config and gets everything your board shows. Then press **Open my stats file…** and pick the `stats.json` it made. The file stays in your browser.

## Boards on phones

GitHub shrinks a wide board to fit a phone, and then its text is hard to read. Turn on **Phone version** to get a second, narrow pair of boards. The README snippet then offers them to small screens, so copy it again after turning this on.

One case can't be helped: visitors who set GitHub itself to dark, instead of following their phone, still see the wide board.
