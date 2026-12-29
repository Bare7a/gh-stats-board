import {
  type Config,
  CONFIG_PATH,
  configYaml,
  readmeSnippet,
  WORKFLOW_PATH,
  type WorkflowTime,
  workflowYaml,
} from "@gh-stats-board/core";

export const SOURCE_URL = "https://github.com/Bare7a/gh-stats-board";

export interface ExportFile {
  id: "config" | "workflow" | "readme";
  label: string;
  /** Where it goes. */
  path: string;
  downloadName: string;
  content: string;
}

export function exportFiles(config: Config, time: WorkflowTime): ExportFile[] {
  return [
    {
      id: "config",
      label: "Config",
      path: CONFIG_PATH,
      downloadName: "gh-stats-board.yml",
      content: configYaml(config),
    },
    {
      id: "workflow",
      label: "Workflow",
      path: WORKFLOW_PATH,
      downloadName: "update-stats.yml",
      content: workflowYaml(config, time),
    },
    {
      id: "readme",
      label: "README",
      path: "README.md",
      downloadName: "readme-snippet.html",
      content: readmeSnippet(config),
    },
  ];
}

/** What a profile repo calls its branch. We can't ask GitHub. */
export type Branch = "main" | "master";

/** A profile's README comes from the repo named like its owner. */
export function profileRepoUrl(username: string): string {
  return `https://github.com/${username}/${username}`;
}

export function newRepoUrl(username: string): string {
  return `https://github.com/new?${new URLSearchParams({ name: username, visibility: "public" }).toString()}`;
}

/** With a name and what it needs filled in. */
export function newTokenUrl(permissions: readonly string[]): string {
  const query = new URLSearchParams({
    description: "gh-stats-board",
    scopes: permissions.join(","),
  });
  return `https://github.com/settings/tokens/new?${query.toString()}`;
}

export function newSecretUrl(username: string): string {
  return `${profileRepoUrl(username)}/settings/secrets/actions/new`;
}

/** GitHub can't prefill this page. */
export function editFileUrl(username: string, branch: Branch, { path }: ExportFile): string {
  return `${profileRepoUrl(username)}/edit/${branch}/${path}`;
}

/** Prefilled. Nothing is saved until it's committed there. */
export function newFileUrl(
  username: string,
  branch: Branch,
  { path, content }: ExportFile,
): string {
  const query = new URLSearchParams({ filename: path, value: content });
  return `${profileRepoUrl(username)}/new/${branch}?${query.toString()}`;
}
