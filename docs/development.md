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

`pages.yml` puts the editor and the JSON Schema on GitHub Pages whenever something they're made of changes on `master`. This has to be set up once, by the owner, and before the first push, or the workflow fails:

1. In **Settings → Pages**, set **Source** to **GitHub Actions**, and **Custom domain** to `gh-stats-board.bare7a.eu`. A `CNAME` file isn't needed, and GitHub would ignore it.
2. At the domain's DNS provider, add a `CNAME` record for `gh-stats-board` that points to `bare7a.github.io`.
3. Once GitHub has checked it, which can take a day, tick **Enforce HTTPS**.

The JSON Schema keeps its address on `bare7a.github.io`, because it's written in everyone's config. GitHub sends visitors from there to the custom domain, so it works either way, and it still would after a move to another one.

## Releases

One version number covers the Action, the npm package and the config format. A new major version is needed for a change to the config format, to what a preset contains, to the Action's inputs, to the library's exports or to the exit codes.

To release, open the **Actions** tab, pick **Release**, press **Run workflow** and enter the new version. The workflow:

1. runs all checks,
2. builds the Action and packs the npm package, with the new version in both,
3. pushes the version to `master`, tags the built Action as `v1.2.3` and moves `v1` there, all in one go,
4. creates the GitHub release,
5. publishes the npm package.

Nothing is public before step 3. If something fails after it, choose **Re-run failed jobs** on the same run, and it goes on from there. If step 3 itself fails because `master` has moved in the meantime, start a new run. A version like `1.3.0-beta.1` doesn't move `v1`, and goes to npm as `next`.

### Before the first release

These need the owner's accounts, and only once:

1. Turn on **Private vulnerability reporting** in the repo's security settings, or the link for security issues leads nowhere.
2. Publish the npm package by hand, because trusted publishing can only be set up for a package that exists:
   ```sh
   bun run build:package
   cd packages/cli/dist
   bun publish
   ```
3. In the package's settings on npm, add GitHub Actions as a trusted publisher: owner `Bare7a`, repo `gh-stats-board`, workflow `release.yml`. Under **Allowed actions**, choose `npm publish` too, because the default only allows staging. The next release has to follow within 2 days, or the setup expires.
4. Run the release workflow with `1.0.0-beta.1`. It leaves `v1` alone, so it's a safe first try. Use that tag in your own profile repo and see if the board comes out right.
5. Run it again with `1.0.0`.
6. Edit that release on GitHub, tick **Publish this Action to the GitHub Marketplace** and accept the agreement.
