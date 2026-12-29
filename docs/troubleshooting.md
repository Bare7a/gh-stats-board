# When something's wrong

Start with the log of the last run: open the **Actions** tab of your profile repo and pick the newest **Update stats board**. The message at the end says what to do.

## The board doesn't show up

- **Do the editor's links to GitHub lead nowhere?** The branch of your profile repo may be called `master`. Press **Switch to master** above the files. The repo also has to exist already.
- **Is the repo named exactly like you?** Your profile only shows the README of `your-name/your-name`, and that repo has to be public.
- **Has the workflow run?** The board is drawn by the workflow, so there's nothing to show before its first run ends. If there's no run at all, open the **Actions** tab, pick **Update stats board** and press **Run workflow**.
- **Do the paths match?** The snippet in your README has to point at the files in the config's `output`. Copy it again from the editor after changing them.

## The board is old

- GitHub keeps images for about 5 minutes. Reload the page after that.
- **GitHub turned the schedule off.** It does that in public repos after 60 days without activity. Regular board commits usually prevent it. To turn it back on, open the **Actions** tab, pick **Update stats board** and press **Enable workflow**.
- Scheduled runs can be late, sometimes by an hour or more when GitHub is busy.

## What the messages mean

| Message | What to do |
|---|---|
| `The push was refused` | The workflow needs `permissions: contents: write`, as in the generated one. If your branch is protected, let workflows push to it, or set `commit: false` and commit the files your own way |
| `… kept changing` | Something else pushes to the same branch all the time. Run it again, or give the other workflow the same `concurrency` group |
| `This isn't a git repo` | Put `actions/checkout` before the Action |
| `Git can't work in this folder` | Git's own reason follows. In a container job, the files usually belong to another user. Run the `git config` command from the message in a step before the Action |
| `This run isn't on a branch` | The Action can't commit in a run for a pull request or a tag. Set `commit: false` there |
| `GitHub refused the token` | If you set `token` yourself, it's wrong or has expired. [Create a new one](action.md#private-work) and replace the secret |
| `The token input is empty` | The workflow names a secret that this repo doesn't have. [Save your token](action.md#private-work) with exactly that name |
| `Counting private work takes …` or `… this token also needs …` | `count_private` is on, and this token can't see your private work. [It takes one like this](action.md#private-work) |
| `With the permission …, GitHub counts private work too` | `count_private` is off, but the workflow still uses your own token. Remove its `token` line |
| `GitHub's rate limit … is used up` | Something else used up the same token. The message says when to try again |
| `There's no GitHub user called …` | Check the spelling. Organisation accounts aren't supported |
| `… has 2 problems` | Each line says where in the config the problem is and what would be right. The [editor](https://gh-stats-board.bare7a.eu/) shows them next to their lines |
| `The stats file is missing …` or `… counts private work` | It was fetched for another config. Run `gh-stats-board fetch` again with this one |

## My numbers look wrong

- **Private work is missing.** Boards count public work. The graph, the total and the streaks also include private contributions if you share them: on your profile, open **Contribution settings** and turn on **Private contributions**. To count private work everywhere, turn on [`count_private`](action.md#private-work).
- **Commits.** They're counted by GitHub's own rules: mostly commits on default branches, and none in forks. The number covers every year since you joined.
- **Commits are missing with `count_private` on.** They can be in repos you can't open anymore, such as a former employer's. If you share private contributions on your profile, the log says how many that is.
- **The total isn't commits plus pull requests plus issues.** GitHub counts a few more things as contributions, such as creating a repo.
- **Languages.** They come from your own repos, by bytes of code. Private repos only count with `count_private`. Leave out generated code with `languages.exclude` or `exclude_repositories`.
- **Today is missing.** `timezone` decides when a new day starts. Set it to yours, such as `America/New_York`.
- **The heatmap looks fuller than on my profile.** It's shaded differently. [Here's how](looks.md#how-the-heatmap-is-shaded).

## It's hard to read on a phone

Turn on the phone version, in the editor or with `phone: true` under `output`, and copy the README snippet again. [More about that](editor.md#boards-on-phones).

## Something else

[Report it](https://github.com/Bare7a/gh-stats-board/issues/new/choose), with your config and the message. Neither holds anything secret, and the log never shows the token.
