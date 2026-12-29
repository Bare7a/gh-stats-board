// What action.yml runs: `generate`, then a commit.

import { appendFile } from "node:fs/promises";

import { GitHubError } from "@gh-stats-board/github";

import { drawBoards, fetchForConfig } from "./board";
import { loadConfig } from "./config";
import { EXIT, UsageError } from "./errors";
import { commitAndPush, currentBranch } from "./git";
import { type Environment, Output } from "./output";

const environment: Environment = {
  cwd: process.cwd(),
  variables: process.env,
  output: new Output(process.env),
};

try {
  const changed = await update(environment);
  const outputs = process.env.GITHUB_OUTPUT;
  if (outputs !== undefined && outputs !== "") await appendFile(outputs, `changed=${changed}\n`);
  process.exitCode = EXIT.ok;
} catch (error) {
  process.exitCode = environment.output.error(error);
}

async function update(context: Environment): Promise<boolean> {
  const { variables, output } = context;
  const input = (name: string) => variables[`INPUT_${name}`]?.trim() || undefined;
  const commit = input("COMMIT") ?? "true";
  if (commit !== "true" && commit !== "false") {
    throw new UsageError(`\`commit\` is "${commit}". It has to be true or false.`);
  }
  // Fail before fetching everything.
  const branch = commit === "true" ? await currentBranch(context) : undefined;

  const config = await loadConfig(context, input("CONFIG"));
  // What a secret that doesn't exist looks like.
  if (variables.GITHUB_TOKEN === "") {
    throw new GitHubError(
      "token",
      "The `token` input is empty. Check that this repo has a secret with exactly the name the workflow uses.",
    );
  }
  const username = input("USERNAME") ?? config.username ?? variables.GITHUB_REPOSITORY_OWNER;
  const stats = await fetchForConfig(context, config, username);
  const { files, changed } = await drawBoards(context, config, stats);
  if (branch === undefined) return changed;

  const message = input("COMMIT_MESSAGE") ?? "Update stats board";
  const committed = await commitAndPush(context, branch, files, message);
  output.message(committed ? `Committed the new board to ${branch}` : "There's nothing to commit");
  return committed;
}
