import {
  type Document,
  isAlias,
  isMap,
  isNode,
  isScalar,
  isSeq,
  LineCounter,
  type Node,
  parseDocument,
  type YAMLError,
} from "yaml";
import type * as z from "zod";

import { formatPath, type Problem } from "../problem";
import { normalizePath, phonePath } from "./checks";
import { resolveConfig } from "./presets";
import { configSchema, KNOWN_KEYS } from "./schema";
import { closest } from "./suggest";
import type { Config, ConfigFile } from "./types";

type Path = readonly PropertyKey[];
type Issue = z.core.$ZodIssue;

/** Before its place in the file is known. */
interface Finding {
  path: Path;
  message: string;
  /** Point at the name, not the value. */
  atKey?: boolean;
}

/** Returns the complete config, or every problem with its place. */
export function parseConfig(yaml: string): { config: Config } | { problems: Problem[] } {
  const lines = new LineCounter();
  const document = parseDocument(yaml, {
    lineCounter: lines,
    prettyErrors: false,
    stringKeys: true,
  });
  const broken = [...document.errors, ...document.warnings];
  if (broken.length > 0) {
    return { problems: broken.map((error) => describeYamlError(error, lines)) };
  }

  const value = readValue(document);
  const findings = "error" in value ? [value.error] : check(value.data);
  if (Array.isArray(findings)) {
    const problems = findings.map((finding) => locate(finding, document, lines));
    problems.sort((a, b) => (a.line ?? 1) - (b.line ?? 1) || (a.column ?? 1) - (b.column ?? 1));
    return { problems };
  }
  return findings;
}

function readValue(document: Document.Parsed): { data: unknown } | { error: Finding } {
  try {
    return { data: document.toJS() as unknown };
  } catch {
    // An alias to nowhere, or too many of them.
    return {
      error: { path: [], message: "This isn't valid YAML: an alias (*) can't be resolved." },
    };
  }
}

function check(data: unknown): Finding[] | { config: Config } {
  const kindProblem = checkKind(data);
  if (kindProblem !== null) return [kindProblem];
  const settings = data as Record<string, unknown>;
  // Another version's settings can't be judged.
  if ("version" in settings && settings.version !== 1) return [wrongVersion(settings.version)];

  const result = configSchema.safeParse({ version: 1, ...settings });
  const problems = result.success
    ? []
    : result.error.issues.flatMap((issue) => explain(issue, [], settings));
  if (!("version" in settings)) {
    problems.unshift({ path: [], message: "`version` is missing. Add `version: 1` at the top." });
  }
  if (!result.success || problems.length > 0) return withoutRepeats(problems);

  const file: ConfigFile = result.data;
  if (file.output?.dark !== undefined) file.output.dark = normalizePath(file.output.dark);
  if (file.output?.light !== undefined) file.output.light = normalizePath(file.output.light);
  const config = resolveConfig(file);
  const findings = checkTogether(config, file);
  return findings.length > 0 ? findings : { config };
}

/** One mistake can break several rules. */
function withoutRepeats(findings: readonly Finding[]): Finding[] {
  return [...new Map(findings.map((finding) => [finding.message, finding])).values()];
}

function checkKind(data: unknown): Finding | null {
  if (data === null || data === undefined) {
    return { path: [], message: "The config is empty. It needs at least `version: 1`." };
  }
  if (typeof data !== "object" || Array.isArray(data)) {
    return { path: [], message: "A config is a group of settings, such as `version: 1`." };
  }
  return null;
}

/** Version 2 is read by release 2. */
function wrongVersion(version: unknown): Finding {
  const isLater = typeof version === "number" && Number.isInteger(version) && version > 1;
  const message = isLater
    ? `\`version\` is ${version}, which needs release ${version} of gh-stats-board. This release reads version 1.`
    : `\`version\` ${isWhat(version)}. It has to be 1.`;
  return { path: ["version"], message, atKey: version === null };
}

/** Rules about several settings, once defaults are in. */
function checkTogether(config: Config, file: ConfigFile): Finding[] {
  const findings: Finding[] = [];
  if (config.contributions === false && config.metrics === false && config.languages === false) {
    const hidden = (["languages", "metrics", "contributions"] as const).find(
      (name) => file[name] !== undefined,
    );
    findings.push({
      path: hidden === undefined ? [] : [hidden],
      message: "Every section is hidden. Turn on contributions, metrics or languages.",
      atKey: true,
    });
  }
  const clash = findClash(config.output);
  if (clash !== undefined) {
    findings.push({
      path: ["output", file.output?.light === undefined ? "dark" : "light"],
      message: `\`output.dark\` and \`output.light\` ${clash}. Give each board its own path.`,
    });
  }
  return findings;
}

/** Why the two boards' files would clash, if they would. */
function findClash({ dark, light, phone }: Config["output"]): string | undefined {
  const filesOf = (path: string) => {
    // Windows and macOS ignore case.
    const file = path.toLowerCase();
    return phone ? [file, phonePath(file)] : [file];
  };
  const pairs = filesOf(dark).flatMap((a) => filesOf(light).map((b) => [a, b] as const));
  if (pairs[0]?.[0] === pairs[0]?.[1]) return "are the same file";
  if (pairs.some(([a, b]) => a === b)) return "or their phone versions are the same file";
  const isFolder = pairs.some(([a, b]) => a.startsWith(`${b}/`) || b.startsWith(`${a}/`));
  return isFolder ? "can't both be there, because one is a folder of the other" : undefined;
}

/** `base` is the path of the union the issue is in. */
function explain(issue: Issue, base: Path, data: unknown): Finding[] {
  const path = [...base, ...issue.path];
  const value = valueAt(data, path);

  if (issue.code === "unrecognized_keys") {
    return issue.keys.map((key) => ({
      path: [...path, key],
      message: explainUnknownKey(key, formatPath(path)),
      atKey: true,
    }));
  }
  if (issue.code === "invalid_union" && typeof value === "object" && value !== null) {
    // Every union starts with `false`, so a group or list means the last option.
    const nested = issue.errors.at(-1) ?? [];
    const wrongKind = nested.some(
      (entry) => entry.code === "invalid_type" && entry.path.length === 0,
    );
    if (nested.length > 0 && !wrongKind) {
      return nested.flatMap((entry) => explain(entry, path, data));
    }
  }
  return [{ path, message: explainValue(issue, path, value), atKey: value === null }];
}

function explainUnknownKey(key: string, parent: string): string {
  const known = KNOWN_KEYS[parent] ?? [];
  const match = closest(key, known);
  const prefix = parent === "" ? "" : `${parent}.`;
  let suggestion = match === undefined ? undefined : `${prefix}${match}`;
  // Right name, wrong place: `radius` belongs in `theme`.
  if (suggestion === undefined) {
    const home = Object.keys(KNOWN_KEYS).find(
      (name) => name !== parent && KNOWN_KEYS[name]?.includes(key),
    );
    if (home !== undefined) suggestion = home === "" ? key : `${home}.${key}`;
  }
  const start = `There's no setting called \`${prefix}${brief(key).slice(1, -1)}\`.`;
  return suggestion === undefined
    ? `${start} Settings here are ${known.join(", ")}.`
    : `${start} Did you mean \`${suggestion}\`?`;
}

/** Lists that can hide their section instead. */
const SECTION_LISTS: Readonly<Record<string, string>> = {
  metrics: "metrics",
  "contributions.show": "contributions",
};

function explainValue(issue: Issue, path: Path, value: unknown): string {
  const name = `\`${formatPath(path)}\``;
  if (value === null && isColorPath(path)) {
    return `${name} is empty. Put the colour in quotes, as in "#58a6ff", because YAML reads # as the start of a comment.`;
  }
  const section = SECTION_LISTS[formatPath(path)];
  if (section !== undefined && Array.isArray(value) && value.length === 0) {
    return `${name} is an empty list. Name at least one, or write \`${section}: false\` to hide the section.`;
  }
  const start = `${name} ${isWhat(value)}.`;
  const suggestion = suggest(issue, path, value);
  if (suggestion === undefined) return `${start} It ${issue.message}.`;
  // A good guess beats a long list.
  const isLongList = issue.code === "invalid_value" && issue.values.length > 5;
  return isLongList
    ? `${start} Did you mean ${suggestion}?`
    : `${start} It ${issue.message}. Did you mean ${suggestion}?`;
}

function suggest(issue: Issue, path: Path, value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  if (issue.code === "invalid_value") {
    // YAML 1.1 took these as true and false.
    if (issue.values.includes(true)) {
      if (/^(?:yes|on)$/i.test(value)) return "true";
      if (/^(?:no|off)$/i.test(value)) return "false";
    }
    return closest(value, issue.values.map(String));
  }
  if (formatPath(path) === "timezone") return closest(value, Intl.supportedValuesOf("timeZone"));
  return undefined;
}

function isColorPath(path: Path): boolean {
  return path[0] === "theme" && (path[1] === "dark" || path[1] === "light") && path.length > 2;
}

/** As in `is "wide"`, `is empty` or `is a list of 2`. */
function isWhat(value: unknown): string {
  if (value === null) return "is empty";
  if (typeof value === "string") return `is ${brief(value)}`;
  if (typeof value === "number" || typeof value === "boolean") return `is ${value}`;
  if (!Array.isArray(value)) return "is a group";
  return value.length === 0 ? "is an empty list" : `is a list of ${value.length}`;
}

/** In quotes, short and on one line. */
function brief(text: string): string {
  const characters = [...text];
  return JSON.stringify(characters.length > 40 ? `${characters.slice(0, 40).join("")}…` : text);
}

function valueAt(data: unknown, path: Path): unknown {
  let value = data;
  for (const key of path) {
    if (typeof value !== "object" || value === null) return undefined;
    value = (value as Record<PropertyKey, unknown>)[key];
  }
  return value;
}

function describeYamlError(error: YAMLError, lines: LineCounter): Problem {
  const { line, col } = lines.linePos(error.pos[0]);
  return { path: "", message: yamlMessage(error), line, column: col };
}

function yamlMessage(error: YAMLError): string {
  switch (error.code) {
    case "DUPLICATE_KEY":
      return "This setting is already in the file. Keep one of the two.";
    case "TAB_AS_INDENT":
      return "Indent with spaces. YAML doesn't allow tabs here.";
    case "MULTIPLE_DOCS":
      return "A config is one YAML document. Remove the `---` line and what follows it.";
    default:
      return `This isn't valid YAML: ${error.message.replace(/\.$/, "")}.`;
  }
}

function locate(finding: Finding, document: Document.Parsed, lines: LineCounter): Problem {
  const offset = findOffset(document, finding.path, finding.atKey === true);
  const { line, col } = lines.linePos(offset);
  // `linePos` answers 0 for an empty file.
  return {
    path: formatPath(finding.path),
    message: finding.message,
    line: Math.max(1, line),
    column: Math.max(1, col),
  };
}

/** Stops at the closest parent if the value isn't there. */
function findOffset(document: Document.Parsed, path: Path, atKey: boolean): number {
  let node: Node | null = document.contents;
  let found: Node | null = null;
  for (const [index, part] of path.entries()) {
    const parent: unknown = isAlias(node) ? node.resolve(document) : node;
    if (isMap(parent)) {
      const pair = parent.items.find((item) => keyOf(item.key) === String(part));
      if (pair === undefined) break;
      node = isNode(pair.value) ? pair.value : null;
      const wantsKey = node === null || (atKey && index === path.length - 1);
      found = wantsKey && isNode(pair.key) ? pair.key : node;
    } else if (isSeq(parent)) {
      const item: unknown = parent.items[Number(part)];
      if (!isNode(item)) break;
      node = item;
      found = item;
    } else {
      break;
    }
  }
  return found?.range?.[0] ?? 0;
}

function keyOf(key: unknown): string {
  return String(isScalar(key) ? key.value : key);
}
