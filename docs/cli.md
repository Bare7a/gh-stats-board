# The command line

The CLI makes the same boards as the Action, on your machine or in any other CI. It needs [Bun](https://bun.com):

```sh
bunx gh-stats-board --help
```

The folder you run it in counts as the root of the repo.

## Commands

| Command | What it does | Takes |
|---|---|---|
| `init` | Writes a config and a workflow, and prints the README snippet | `--preset`, `--username`, `--force` |
| `validate` | Checks the config | |
| `fetch` | Saves a stats file with your numbers from GitHub | `--username`, `--output` |
| `render` | Draws the boards from a stats file, without a network | `--input`, `--out-dir` |
| `generate` | `fetch` and `render` in one go. This is what the Action runs | `--username`, `--out-dir` |
| `snippet readme` | Prints the HTML that shows the boards in a README | `--username` |
| `snippet workflow` | Prints the workflow | |
| `config` | Prints the full config, with the preset and defaults filled in | |

Every command also takes `--config <path>`. Without it, the config is `.github/gh-stats-board.yml`, or the `developer` preset if there's no such file. Only `validate` needs one to be there.

| Option | What it's for |
|---|---|
| `--config <path>` | Where the config is |
| `--username <name>` | Whose stats, instead of the config's `username` |
| `--output <path>` | Where `fetch` saves the stats. `stats.json` if you leave it out |
| `--input <path>` | The stats file `render` draws. `stats.json` if you leave it out |
| `--out-dir <folder>` | Writes the boards below this folder. The only way to write outside of the repo |
| `--preset <name>` | What `init` starts from |
| `--force` | Lets `init` replace files that are already there |

## A token

`fetch` and `generate` read a GitHub token from `GITHUB_TOKEN` or `GH_TOKEN`. It only needs to read public data, so a token without any extra permissions is enough. If you use GitHub's own CLI:

```sh
GITHUB_TOKEN=$(gh auth token) bunx gh-stats-board generate --username your-name
```

In PowerShell, set it first with `$env:GITHUB_TOKEN = gh auth token`.

Private work stays out, even if the token can see private repos. To [count it too](action.md#private-work), write `count_private: true` in the config and use your own token, with the permissions `read:user` and `repo`. The one from GitHub's CLI has `repo`, and this adds the other:

```sh
gh auth refresh --scopes read:user
```

With `read:user`, the token is only good for boards that count private work, because GitHub mixes it in. `--remove-scopes read:user` takes it away again.

The file that `fetch` saves then names your private repos, so don't commit or share it.

## In another CI

```sh
bunx gh-stats-board generate --username your-name
```

- It never asks questions.
- Results, such as the paths of the boards, go to standard output. Messages go to standard error.
- Both boards are drawn before either is written, so a failure never leaves one new and one old.
- Unlike the Action, it doesn't commit anything.

| Exit code | Meaning |
|---|---|
| `0` | Fine |
| `1` | Something unexpected |
| `2` | A problem with the config, the stats file or the command line |
| `3` | A problem with GitHub: the token, the rate limit, the network or an unknown user |
