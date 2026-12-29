# Contributing

Thanks for helping out. For anything bigger than a small fix, please [open an issue](https://github.com/Bare7a/gh-stats-board/issues/new/choose) first, so we can agree on it before you put in the work.

1. Set up the project as described in [Working on gh-stats-board](docs/development.md).
2. Make your change, with a test that fails without it.
3. Run `bun run check` and `bun test`. If you changed a board, look at `bun run gallery` too.
4. Open a pull request that says what changes for the people using it.

## Good to know

- If your change makes the docs wrong, change them in the same pull request.
- What a preset contains, the config format, the Action's inputs, the library's exports and the exit codes only change with a new major version.
- New dependencies need a good reason and a licence that's compatible with the GPL version 3.
- Your contribution is under the same licence as the project, the [GNU GPL version 3](LICENSE).

## Found a bug?

[Report it](https://github.com/Bare7a/gh-stats-board/issues/new/choose), and the form asks for what's needed. Neither your config nor the message holds anything secret.

If it's about safety, such as a way to get at someone's token, please [report it privately](https://github.com/Bare7a/gh-stats-board/security/advisories/new) instead.
