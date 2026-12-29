import { type Config, neededData, renderFiles, type StatsFile } from "@gh-stats-board/core";
import { fetchStats, GitHubError } from "@gh-stats-board/github";

import { UsageError } from "./errors";
import { displayPath, ensureFolder, writeFiles } from "./files";
import type { Environment } from "./output";

export interface DrawnBoards {
  /** As shown to the user. */
  files: string[];
  /** Whether any file is new or different. */
  changed: boolean;
}

export async function fetchForConfig(
  { variables, output }: Environment,
  config: Config,
  username: string | undefined,
): Promise<StatsFile> {
  if (username === undefined) {
    throw new UsageError("Whose stats? Set `username` in the config, or pass --username.");
  }
  const token = [variables.GITHUB_TOKEN, variables.GH_TOKEN].find((value) => value);
  if (token === undefined) {
    throw new GitHubError("token", "GitHub needs a token. Set GITHUB_TOKEN or GH_TOKEN.");
  }
  return fetchStats({
    username,
    token,
    needs: neededData(config),
    timezone: config.timezone,
    onProgress: (message) => output.message(message),
  });
}

/** Draws everything before writing anything. */
export async function drawBoards(
  { cwd, output }: Environment,
  config: Config,
  stats: StatsFile,
  outDir?: string,
): Promise<DrawnBoards> {
  const boards = renderFiles(config, stats);
  output.message(`Drew the board for ${stats.user.login}, ${boards.length} files`);
  const root = outDir === undefined ? cwd : await ensureFolder(cwd, outDir);
  const changed = await writeFiles(root, boards);
  const files = boards.map(({ path }) =>
    displayPath(cwd, outDir === undefined ? path : `${outDir}/${path}`),
  );
  if (!changed) output.message("Nothing changed since the last time");
  return { files, changed };
}
