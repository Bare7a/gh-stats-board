import { resolve } from "node:path";

import {
  CONFIG_PATH,
  configYaml,
  fullConfigYaml,
  PRESETS,
  readmeSnippet,
  resolveConfig,
  WORKFLOW_PATH,
  workflowTime,
  workflowYaml,
} from "@gh-stats-board/core";

import { version } from "../package.json";
import { type OptionName, OPTIONS, type Options, parseArguments } from "./args";
import { drawBoards, fetchForConfig } from "./board";
import { loadConfig, loadStats, readConfig } from "./config";
import { EXIT, UsageError } from "./errors";
import { displayPath, readText, writeFiles } from "./files";
import type { Environment } from "./output";

const DEFAULT_STATS_PATH = "stats.json";

interface Command {
  description: string;
  options: readonly OptionName[];
  run(environment: Environment, options: Options): Promise<void> | void;
}

const COMMANDS: Readonly<Record<string, Command>> = {
  init: {
    description: "Write a config and a workflow, and print the README snippet",
    options: ["config", "preset", "username", "force"],
    run: init,
  },
  validate: {
    description: "Check the config",
    options: ["config"],
    async run({ cwd, output }, { config: path = CONFIG_PATH }) {
      const text = await readText(resolve(cwd, path));
      if (text === undefined) throw new UsageError(`There's no config at ${path}.`);
      readConfig(displayPath(cwd, path), text);
      output.message(`${displayPath(cwd, path)} is fine`);
    },
  },
  fetch: {
    description: "Save a stats file with your numbers from GitHub",
    options: ["config", "username", "output"],
    async run(environment, { config: path, username, output: file = DEFAULT_STATS_PATH }) {
      const { cwd, output } = environment;
      const config = await loadConfig(environment, path);
      const stats = await fetchForConfig(environment, config, username ?? config.username);
      await writeFiles(cwd, [{ path: file, content: `${JSON.stringify(stats, null, 2)}\n` }]);
      if (stats.private === "everything" && stats.repositories !== undefined) {
        output.message("This file names your private repos, so don't commit or share it");
      }
      output.result(`${displayPath(cwd, file)}\n`);
    },
  },
  render: {
    description: "Draw the boards from a stats file, without a network",
    options: ["config", "input", "out-dir"],
    async run(environment, { config: path, input = DEFAULT_STATS_PATH, "out-dir": outDir }) {
      const { output } = environment;
      const config = await loadConfig(environment, path);
      const stats = await loadStats(environment, input);
      if (stats.source === "sample")
        output.message("This is sample data, not someone's real stats");
      const { files } = await drawBoards(environment, config, stats, outDir);
      output.result(`${files.join("\n")}\n`);
    },
  },
  generate: {
    description: "Fetch your numbers and draw the boards. This is what the Action runs",
    options: ["config", "username", "out-dir"],
    async run(environment, { config: path, username, "out-dir": outDir }) {
      const config = await loadConfig(environment, path);
      const stats = await fetchForConfig(environment, config, username ?? config.username);
      const { files } = await drawBoards(environment, config, stats, outDir);
      environment.output.result(`${files.join("\n")}\n`);
    },
  },
  "snippet readme": {
    description: "Print the HTML that shows the boards in a README",
    options: ["config", "username"],
    async run(environment, { config: path, username }) {
      const config = await loadConfig(environment, path);
      const named = username === undefined ? config : { ...config, username };
      environment.output.result(readmeSnippet(named));
    },
  },
  "snippet workflow": {
    description: "Print the workflow that keeps the boards up to date",
    options: ["config"],
    async run(environment, { config: path }) {
      const { cwd, output } = environment;
      const config = await loadConfig(environment, path);
      const configPath = path === undefined ? undefined : displayPath(cwd, path);
      output.result(workflowYaml(config, workflowTime(Math.random), configPath));
    },
  },
  config: {
    description: "Print the full config, with the preset and defaults filled in",
    options: ["config"],
    async run(environment, { config: path }) {
      environment.output.result(fullConfigYaml(await loadConfig(environment, path)));
    },
  },
};

/** Returns the exit code. */
export async function run(args: readonly string[], environment: Environment): Promise<number> {
  const { output } = environment;
  try {
    if (args.includes("--help") || args.includes("-h") || args[0] === "help") {
      output.result(help());
      return EXIT.ok;
    }
    if (args.includes("--version") || args.includes("-v")) {
      output.result(`${version}\n`);
      return EXIT.ok;
    }
    const { words, options } = parseArguments(args);
    const name = words.join(" ");
    const command = Object.hasOwn(COMMANDS, name) ? COMMANDS[name] : undefined;
    if (command === undefined) {
      const reason = name === "" ? "Which command?" : `There's no command "${name}".`;
      throw new UsageError(`${reason} Run gh-stats-board --help to see all of them.`);
    }
    const wrong = Object.keys(options).find((option) => !isOneOf(option, command.options));
    if (wrong !== undefined) {
      const allowed = command.options.map((option) => `--${option}`).join(", ");
      throw new UsageError(`\`${name}\` doesn't take --${wrong}. It takes ${allowed}.`);
    }
    await command.run(environment, options);
    return EXIT.ok;
  } catch (error) {
    return output.error(error);
  }
}

async function init(
  { cwd, output }: Environment,
  { config: configPath = CONFIG_PATH, preset = "developer", username, force }: Options,
): Promise<void> {
  if (!isOneOf(preset, PRESETS)) {
    throw new UsageError(`There's no preset "${preset}". There are ${PRESETS.join(", ")}.`);
  }
  const config = resolveConfig({
    version: 1,
    preset,
    ...(username === undefined ? {} : { username }),
  });
  const content = configYaml(config);
  // Catches an impossible username.
  readConfig("The new config", content);

  const shownConfig = displayPath(cwd, configPath);
  const files = [
    { path: configPath, content },
    {
      path: WORKFLOW_PATH,
      content: workflowYaml(config, workflowTime(Math.random), shownConfig),
    },
  ];
  if (force !== true) {
    const existing: string[] = [];
    for (const { path } of files) {
      if ((await readText(resolve(cwd, path))) !== undefined) existing.push(displayPath(cwd, path));
    }
    if (existing.length > 0) {
      const what = existing.length === 1 ? "is already there" : "are already there";
      throw new UsageError(`${existing.join(" and ")} ${what}. Use --force to replace.`);
    }
  }
  await writeFiles(cwd, files);
  output.message(`Wrote ${shownConfig}`);
  output.message(`Wrote ${WORKFLOW_PATH}`);
  output.message("Commit both, and put this in your README:\n");
  output.result(readmeSnippet(config));
}

function isOneOf<T extends string>(value: string, options: readonly T[]): value is T {
  return (options as readonly string[]).includes(value);
}

function help(): string {
  const list = (entries: readonly (readonly [string, string])[]) => {
    const width = Math.max(...entries.map(([name]) => name.length));
    return entries.map(([name, text]) => `  ${name.padEnd(width)}  ${text}`).join("\n");
  };
  const commands = Object.entries(COMMANDS).map(
    ([name, command]) => [name, command.description] as const,
  );
  const options = Object.entries(OPTIONS).map(
    ([name, { placeholder, description }]) =>
      [`--${name}${placeholder === undefined ? "" : ` ${placeholder}`}`, description] as const,
  );
  return `Draws your GitHub stats as a dark and a light board for your profile README.

Usage: gh-stats-board <command> [options]

Commands
${list(commands)}

Options
${list(options)}
  --help, --version

fetch and generate read a GitHub token from GITHUB_TOKEN or GH_TOKEN.
The folder this runs in counts as the root of the repo.
Design a board at https://gh-stats-board.bare7a.eu/
`;
}
