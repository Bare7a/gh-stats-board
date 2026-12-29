import type { Problem } from "@gh-stats-board/core";

/** Part of the contract: a change needs a major version. */
export const EXIT = {
  ok: 0,
  unexpected: 1,
  /** The config, the stats file or the command line. */
  usage: 2,
  /** Token, rate limit, network or unknown user. */
  github: 3,
} as const;

/** The user can fix it, and the message says how. */
export class UsageError extends Error {
  override name = "UsageError";
}

/** Problems in a config or stats file. */
export class FileProblems extends Error {
  override name = "FileProblems";
  readonly file: string;
  readonly problems: readonly Problem[];

  constructor(file: string, problems: readonly Problem[]) {
    super(`${file} has ${problems.length === 1 ? "a problem" : `${problems.length} problems`}:`);
    this.file = file;
    this.problems = problems;
  }
}
