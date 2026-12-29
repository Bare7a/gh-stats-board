import { MissingStatsError } from "@gh-stats-board/core";
import { GitHubError } from "@gh-stats-board/github";

import { EXIT, FileProblems, UsageError } from "./errors";

export interface Environment {
  /** The repo root. */
  cwd: string;
  variables: Readonly<Record<string, string | undefined>>;
  output: Output;
}

/** Results go to stdout, messages to stderr, the token to neither. */
export class Output {
  readonly #secrets: readonly string[];
  readonly #inActions: boolean;

  constructor(variables: Environment["variables"]) {
    const tokens = [variables.GITHUB_TOKEN, variables.GH_TOKEN];
    this.#secrets = tokens.map((token) => token?.trim() ?? "").filter((token) => token !== "");
    this.#inActions = variables.GITHUB_ACTIONS === "true";
  }

  /** What was asked for. */
  result(text: string): void {
    process.stdout.write(this.#clean(text));
  }

  /** What's happening. */
  message(text: string): void {
    this.#write(this.#inActions ? disarm(text) : text);
  }

  /** Returns the exit code. */
  error(error: unknown): number {
    if (error instanceof FileProblems) {
      this.message(error.message);
      for (const { line, column, message } of error.problems) {
        const place = line === undefined ? "" : `${line}:${column ?? 1}  `;
        this.message(`  ${place}${message}`);
      }
      this.#annotate(error);
      return EXIT.usage;
    }
    const isKnown =
      error instanceof UsageError ||
      error instanceof MissingStatsError ||
      error instanceof GitHubError;
    const text = error instanceof Error ? (isKnown ? error.message : error.stack) : String(error);
    this.message(isKnown ? `Error: ${text}` : `Unexpected error: ${text}`);
    if (this.#inActions) this.#command("error", {}, text ?? "Unexpected error");
    if (!isKnown) return EXIT.unexpected;
    return error instanceof GitHubError ? EXIT.github : EXIT.usage;
  }

  /** Shows problems on their lines in a pull request. */
  #annotate({ file, problems }: FileProblems): void {
    if (!this.#inActions) return;
    for (const { line, column = 1, message } of problems) {
      const place: Record<string, string> = { file };
      if (line !== undefined) Object.assign(place, { line: String(line), col: String(column) });
      this.#command("error", place, message);
    }
  }

  /** GitHub reads these from the log. */
  #command(name: string, properties: Record<string, string>, text: string): void {
    const list = Object.entries({ title: "gh-stats-board", ...properties })
      .map(
        ([key, value]) =>
          `${key}=${escapeCommand(value).replace(/:/g, "%3A").replace(/,/g, "%2C")}`,
      )
      .join(",");
    this.#write(`::${name} ${list}::${escapeCommand(text)}`);
  }

  #write(text: string): void {
    process.stderr.write(`${this.#clean(text)}\n`);
  }

  #clean(text: string): string {
    return this.#secrets.reduce((clean, secret) => clean.replaceAll(secret, "***"), text);
  }
}

/** GitHub obeys commands anywhere in the log, so other text mustn't hold any. */
function disarm(text: string): string {
  return text.replace(/^(\s*):(?=:)/gm, "$1: ").replaceAll("##[", "## [");
}

function escapeCommand(text: string): string {
  return text.replace(/%/g, "%25").replace(/\r/g, "%0D").replace(/\n/g, "%0A");
}
