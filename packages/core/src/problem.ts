/** Worded for the file's owner. */
export interface Problem {
  /** A full sentence, with a suggestion if there is one. */
  message: string;
  /** Such as `theme.dark.accent`. Empty for the whole file. */
  path: string;
  /** From 1. Left out for stats files. */
  line?: number;
  column?: number;
}

/** `["days", 3, "count"]` is `days[3].count`. */
export function formatPath(path: readonly PropertyKey[]): string {
  let text = "";
  for (const part of path) {
    if (typeof part === "number") text += `[${part}]`;
    else text += text === "" ? String(part) : `.${String(part)}`;
  }
  return text;
}
