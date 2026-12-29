import { UsageError } from "./errors";

/** Options with a placeholder take a value. */
export const OPTIONS = {
  config: { placeholder: "<path>", description: "The config. Default: .github/gh-stats-board.yml" },
  username: { placeholder: "<name>", description: "Whose stats, instead of the config's username" },
  output: {
    placeholder: "<path>",
    description: "Where fetch saves the stats. Default: stats.json",
  },
  input: { placeholder: "<path>", description: "The stats file render draws. Default: stats.json" },
  "out-dir": { placeholder: "<folder>", description: "Write the boards below this folder instead" },
  preset: { placeholder: "<name>", description: "The preset init starts from. Default: developer" },
  force: { placeholder: undefined, description: "Let init replace files that are already there" },
} as const;

export type OptionName = keyof typeof OPTIONS;

export type Options = {
  [Name in OptionName]?: (typeof OPTIONS)[Name]["placeholder"] extends undefined ? true : string;
};

/** Accepts `--name value` and `--name=value`. */
export function parseArguments(args: readonly string[]): { words: string[]; options: Options } {
  const words: string[] = [];
  const options: Record<string, string | true> = {};
  const rest = [...args];
  for (let arg = rest.shift(); arg !== undefined; arg = rest.shift()) {
    if (!arg.startsWith("-") || arg === "-") {
      words.push(arg);
      continue;
    }
    const [flag = "", inline] = splitOnce(arg, "=");
    const name = flag.replace(/^--/, "");
    if (!flag.startsWith("--") || !isOption(name))
      throw new UsageError(
        `There's no option ${flag}. Run gh-stats-board --help to see all of them.`,
      );
    if (name in options) throw new UsageError(`${flag} is there twice.`);
    if (OPTIONS[name].placeholder === undefined) {
      if (inline !== undefined) throw new UsageError(`${flag} doesn't take a value.`);
      options[name] = true;
      continue;
    }
    // `--config --force` is a forgotten value.
    const value = inline ?? (rest[0]?.startsWith("--") === true ? undefined : rest.shift());
    if (value === undefined || value === "") {
      throw new UsageError(`${flag} needs a value: ${flag} ${OPTIONS[name].placeholder}`);
    }
    options[name] = value;
  }
  return { words, options };
}

function isOption(name: string): name is OptionName {
  return Object.hasOwn(OPTIONS, name);
}

function splitOnce(text: string, separator: string): [string, string | undefined] {
  const index = text.indexOf(separator);
  return index === -1 ? [text, undefined] : [text.slice(0, index), text.slice(index + 1)];
}
