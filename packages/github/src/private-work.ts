import { type DataNeeds, type StatsCounts, TOKEN_PERMISSIONS } from "@gh-stats-board/core";

import type { GitHubClient } from "./client";
import { GitHubError } from "./errors";
import { type ProfileUser, type Visibility, VISIBILITY_QUERY } from "./queries";

const GUIDE = "https://github.com/Bare7a/gh-stats-board/blob/master/docs/action.md#private-work";

/** Too weak a token would make the numbers too low, and too strong a one too high. */
export function checkToken(
  permissions: ReadonlySet<string> | undefined,
  { login, isViewer }: ProfileUser,
  needs: DataNeeds,
): void {
  if (needs.private === "none") {
    // GitHub's calendar doesn't say which days hold private work, so it can't be taken out.
    const cause = ["read:user", "user"].find((name) => permissions?.has(name));
    if (needs.history === "none" || cause === undefined) return;
    throw new GitHubError(
      "token",
      `With the permission \`${cause}\`, GitHub counts private work too, and \`count_private\` is off. Use a token without that permission, such as the workflow's own, or turn it on for stats of your own.`,
    );
  }
  const needed = TOKEN_PERMISSIONS[needs.private];
  if (permissions === undefined) {
    throw new GitHubError(
      "token",
      `Counting private work takes ${login}'s own token, a classic one with ${listPermissions(needed)}. The workflow's own token and fine-grained ones can't do it. Here's how to make one: ${GUIDE}`,
    );
  }
  const missing = needed.filter(
    (name) => !permissions.has(name) && !(name === "read:user" && permissions.has("user")),
  );
  if (missing.length > 0) {
    throw new GitHubError(
      "token",
      `To count private work, this token also needs ${listPermissions(missing)}.`,
    );
  }
  if (isViewer !== true) {
    throw new GitHubError(
      "token",
      `This token belongs to someone else, so it can't see all of ${login}'s private work. Use ${login}'s own.`,
    );
  }
}

function listPermissions(names: readonly string[]): string {
  const list = names.map((name) => `\`${name}\``).join(" and ");
  return `the ${names.length === 1 ? "permission" : "permissions"} ${list}`;
}

/** Counts that GitHub can't limit to public work. */
export type MixedCounts = Pick<StatsCounts, "pullRequests" | "mergedPullRequests" | "issues">;

/** What GitHub counts for this token that a visitor can't see. */
export async function fetchPrivateCounts(
  client: GitHubClient,
  login: string,
): Promise<MixedCounts> {
  const pullRequests = `author:${login} is:pr`;
  const mergedPullRequests = `${pullRequests} is:merged`;
  const issues = `author:${login} is:issue`;
  const found = await client.query<Visibility>(VISIBILITY_QUERY, () => ({
    pullRequests,
    publicPullRequests: `${pullRequests} is:public`,
    mergedPullRequests,
    publicMergedPullRequests: `${mergedPullRequests} is:public`,
    issues,
    publicIssues: `${issues} is:public`,
  }));
  // The search index can change between two of them.
  const privateIn = (all: keyof Visibility, open: keyof Visibility) =>
    Math.max(0, found[all].issueCount - found[open].issueCount);
  return {
    pullRequests: privateIn("pullRequests", "publicPullRequests"),
    mergedPullRequests: privateIn("mergedPullRequests", "publicMergedPullRequests"),
    issues: privateIn("issues", "publicIssues"),
  };
}
