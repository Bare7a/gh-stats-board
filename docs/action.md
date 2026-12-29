# The Action

The Action fetches your stats, draws both boards and commits them if something changed. This is the workflow the [editor](editor.md) and `gh-stats-board init` make, saved as `.github/workflows/update-stats.yml`:

```yaml
name: Update stats board

on:
  push:
    paths:
      - .github/gh-stats-board.yml
      - .github/workflows/update-stats.yml
  schedule:
    # Every day at 04:37 UTC. GitHub is less busy at odd times.
    - cron: "37 4 * * *"
  # By hand, with the "Run workflow" button in the Actions tab.
  workflow_dispatch:

permissions:
  contents: write

concurrency:
  group: gh-stats-board

jobs:
  update:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - uses: Bare7a/gh-stats-board@v1
```

- The `push` part draws a new board as soon as the config changes.
- The time of day is random for everyone, because GitHub is busiest at the start of each hour and can delay jobs then.
- To run it by hand, open the **Actions** tab of your repo, pick **Update stats board** and press **Run workflow**.

## Inputs

| Input | Default | What it's for |
|---|---|---|
| `token` | The workflow's own token | Reads your stats. [Private work](#private-work) takes one of your own |
| `config` | `.github/gh-stats-board.yml` | Where the config is. If you set this, the file has to exist |
| `username` | The config's `username`, or else the repo's owner | Whose stats to show |
| `commit` | `true` | `false` writes the files without committing them |
| `commit-message` | `Update stats board` | The message of that commit |

It has one output, `changed`, which is `true` or `false`.

```yaml
- uses: Bare7a/gh-stats-board@v1
  id: board
  with:
    config: stats/board.yml
    commit: false
- if: steps.board.outputs.changed == 'true'
  run: echo "There's a new board"
```

## Private work

Boards count public work. The graph, the total and the streaks also include private contributions, if you [share those on your profile](https://docs.github.com/en/account-and-profile/how-tos/contribution-settings/manage-visibility-settings-for-private-contributions-and-achievements).

To count private work everywhere, turn on **Count private work** in the editor, or write `count_private: true` in the config. That adds your commits, reviews, pull requests and issues in private repos, and your private repos themselves with their stars and languages. The board still shows totals only, and never the name of a repo.

The workflow's own token can't see any of that, so it takes one of yours:

1. [Create a token](https://github.com/settings/tokens/new?description=gh-stats-board&scopes=read:user,repo). The link ticks what it needs: `read:user` and `repo`. Pick when it should expire.
2. In your profile repo, open **Settings → Secrets and variables → Actions**, press **New repository secret** and save the token as `GH_STATS_TOKEN`.
3. Hand it to the Action. If the editor made your workflow with the switch on, this is in there already:

   ```yaml
   - uses: Bare7a/gh-stats-board@v1
     with:
       token: ${{ secrets.GH_STATS_TOKEN }}
   ```

- **Treat it like a password.** A classic token can't be limited to reading, so with `repo` this one can also change your private repos. The Action only reads with it, and commits with the workflow's own token.
- **Without `repo`, a token can only read your profile.** That's enough for contributions, streaks, commits and reviews. If your board shows nothing else that could be private, untick `repo`, or let the editor make the link.
- **It has to be a classic token.** Fine-grained ones can be limited to reading, but each only covers the repos of one owner, and GitHub leaves out private commits.
- **If your organisation uses single sign-on,** [authorise the token for it](https://docs.github.com/en/enterprise-cloud@latest/authentication/authenticating-with-single-sign-on/authorizing-a-personal-access-token-for-use-with-single-sign-on) too. Otherwise GitHub can leave out its repos without a word.
- **Repos you can't open anymore,** such as a former employer's, don't count in commits and reviews. If you share private contributions on your profile, the graph, the total and the streaks still include them, and the log says how many that is.
- **When it expires,** the run fails and your old board stays. Create a new one and replace the secret.
- **Your config is public.** A private repo in `exclude_repositories` shows its name to everyone.
- **Don't use a GitHub App's token.** It looks like the workflow's own, so if it can see private repos, pull requests and issues in them count even without `count_private`.

## Commits

- Only the boards are committed, and only when they changed. With a graph on the board that's usually one small commit a day.
- They're made as `github-actions[bot]`, so they never count as your contributions.
- If someone else pushed in the meantime, the boards go on top of what's there now. Nothing is ever force-pushed, and a commit you removed during a run stays removed.
- Commits that an earlier step made but didn't push go along with a new board, unless someone else pushed in the meantime.

## Versions

`@v1` follows every release of version 1, so your board gets fixes on its own. For a fixed version, use a full one such as `@v1.2.3`. What changes when is explained in [Working on gh-stats-board](development.md#releases).

## Safety

The workflow's only permission is `contents: write`, for the commit. The token goes to `api.github.com` and nowhere else, and never shows up in the log. Neither do names of private repos. The built Action is one readable file, `dist/action.js`, in every release tag.
