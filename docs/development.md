# Working on gh-stats-board

## Set up

You need [Bun](https://bun.com), in the version that `packageManager` in `package.json` names, and Git. The browser tests also need Chrome, Chromium or Edge.

```sh
bun install
bun run dev
```

`bun run dev` starts the editor at `http://localhost:3000`.

## Commands

All of them run from the root of the repo.

| Command | What it does |
|---|---|
| `bun run dev` | Starts the editor, and reloads it when you change something |
| `bun run check` | Checks types, lint and formatting |
| `bun fmt` | Formats everything but Markdown |
| `bun test` | Runs all tests. `--parallel` is faster, and `bun test packages/core` runs one package's |
| `bun run build` | Builds the Action, the npm package and the editor. Each also has its own: `build:action`, `build:package` and `build:editor` |
| `bun run gallery` | Makes `dist/gallery/index.html`, a page with every sample, layout, theme and period to look at |
| `bun run generate` | Writes the samples, the config reference and the pictures in the docs again. A test fails when they're out of date |
| `bun run tag-action <tag>` | Tags a version of the Action to try out, with the built file inside |

## Where things are

| Folder | What's in it |
|---|---|
| `packages/core` | Configs, calculations, layout, drawing and the generated snippets. Pure: no files, network, clock or chance |
| `packages/github` | Fetches a stats file from GitHub's GraphQL API |
| `packages/cli` | The commands, and `action.ts`, which is what the Action runs. Published as `gh-stats-board` |
| `apps/editor` | The web editor |
| `fixtures` | Invented people for the editor and the tests |
| `scripts` | The generators, the gallery and the release |

A board is made in steps, and each has its own tests:

```text
config + stats ──> model.ts: what to show ──> layout.ts: boxes ──> svg.ts: dark and light
```

The layout tests look at the boxes, not at pictures. They check that nothing overlaps, sticks out or leaves a gap, for thousands of combinations.

## Common changes

- **A new metric:** add its name and label in `names.ts`, its icon in `icons.ts`, its value in `model.ts` and a line about it in `scripts/config-reference.ts`. In `needs.ts`, say whether it can hold private work, and whether it needs the repos or the whole history. If GitHub has to be asked for something new, that's a change to the stats file, the queries and the samples too.
- **A new theme:** add it to `names.ts` and `themes.ts`. The tests check that its text can be read.
- **A new setting:** add it to `types.ts`, `schema.ts`, `presets.ts` and `write.ts`. The JSON Schema and the reference follow from the schema.

Run `bun run generate` afterwards.

## Trying the Action

The tests run it against local Git repos, with GitHub replaced. To try it for real, tag a test version and use that tag in a workflow:

```sh
bun run tag-action v0.1.0-test.1
git push origin v0.1.0-test.1
```

CI also runs it against the real API on every push and once a week, and prints the numbers it got.

## The site

`pages.yml` puts the editor and the JSON Schema on GitHub Pages whenever something they're made of changes on `master`. It's set up in two places:

- In **Settings → Pages**, **Source** is **GitHub Actions**, **Custom domain** is `gh-stats-board.bare7a.eu`, and **Enforce HTTPS** is on. A `CNAME` file isn't needed, and GitHub would ignore it.
- At Cloudflare, the domain has a `CNAME` record for `gh-stats-board` that points to `bare7a.github.io`. It has to stay on **DNS only**. Through Cloudflare's proxy, the site redirects in circles.

The JSON Schema keeps its address on `bare7a.github.io`, because it's written in everyone's config. GitHub sends visitors from there to the custom domain, so it works either way, and it still would after a move to another one.

## Releases

One version number covers the Action, the npm package and the config format. A new major version is needed for a change to the config format, to what a preset contains, to the Action's inputs, to the library's exports or to the exit codes.

To release, open the **Actions** tab, pick **Release**, press **Run workflow** and enter the new version. The workflow:

1. runs all checks,
2. builds the Action and packs the npm package, with the new version in both,
3. pushes the version to `master`, tags the built Action as `v1.2.3` and moves `v1` there, all in one go,
4. creates the GitHub release,
5. publishes the npm package.

Nothing is public before step 3. If something fails after it, choose **Re-run failed jobs** on the same run, and it goes on from there. If step 3 itself fails because `master` has moved in the meantime, start a new run. A version like `1.3.0-beta.1` doesn't move `v1`, and goes to npm as `next`. To try it, use its tag in your own profile repo once the run is green.

The Marketplace shows the latest release by itself. Only a new name, description or icon in `action.yml` needs a step by hand: edit the release on GitHub, tick **Publish this Action to the GitHub Marketplace** and press **Update release**. That also adds the version to the list under **Choose a version**. The workflow can't do it, because GitHub only offers it on its website.

The workflow needs no npm token, because npm trusts it: in the package's settings there, `release.yml` is the trusted publisher, with `npm publish` under **Allowed actions**. If the file or the repo gets a new name, set that up again and release within 2 days, or it expires.
