import { stringify } from "yaml";

import { neededData } from "../config/needs";
import type { Config } from "../config/types";

export const CONFIG_PATH = ".github/gh-stats-board.yml";
export const WORKFLOW_PATH = ".github/workflows/update-stats.yml";

/** Holds the user's own token, if the board needs one. */
export const TOKEN_SECRET = "GH_STATS_TOKEN";

/** In UTC. */
export interface WorkflowTime {
  /** 0 to 23. */
  hour: number;
  /** 0 to 59. GitHub is busiest at 0. */
  minute: number;
}

/** Away from the start of the hour, when GitHub delays jobs. Pass `Math.random`. */
export function workflowTime(random: () => number): WorkflowTime {
  return { hour: Math.floor(random() * 24), minute: 7 + Math.floor(random() * 47) };
}

/** `configPath` is only needed for an unusual place. */
export function workflowYaml(
  config: Config,
  time: WorkflowTime,
  configPath: string = CONFIG_PATH,
): string {
  const inputs: string[] = [];
  if (configPath !== CONFIG_PATH) inputs.push(`config: ${scalar(configPath)}`);
  if (neededData(config).private !== "none") {
    inputs.push(`token: \${{ secrets.${TOKEN_SECRET} }}`);
  }
  const settings = inputs.map((input) => `\n          ${input}`).join("");
  const clock = [time.hour, time.minute].map((part) => String(part).padStart(2, "0")).join(":");
  // GitHub reads this as a pattern.
  const pattern = scalar(configPath.replace(/[*?+![\]\\]/g, "\\$&"));
  return `name: Update stats board

on:
  push:
    paths:
      - ${pattern}
      - ${WORKFLOW_PATH}
  schedule:
    # Every day at ${clock} UTC. GitHub is less busy at odd times.
    - cron: "${time.minute} ${time.hour} * * *"
  # By hand, with the "Run workflow" button in the Actions tab.
  workflow_dispatch:

permissions:
  contents: write

concurrency:
  group: gh-stats-board

jobs:
  update:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - uses: Bare7a/gh-stats-board@v1${settings && `\n        with:${settings}`}
`;
}

/** Quoted if YAML would misread it. */
function scalar(value: string): string {
  return stringify(value, { lineWidth: 0 }).trimEnd();
}
