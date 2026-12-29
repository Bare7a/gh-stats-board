// Each returns what's wrong, to follow "`setting` is …. It", or null.

// Also used in the JSON Schema, which can't ignore case.
export const HEX_COLOR = /^#(?:[0-9A-Fa-f]{3}|[0-9A-Fa-f]{6}|[0-9A-Fa-f]{8})$/;
export const USERNAME = /^[A-Za-z0-9][A-Za-z0-9_-]{0,38}$/;
export const REPOSITORY_NAME = /^[A-Za-z0-9._-]+$/;

// eslint-disable-next-line no-control-regex -- a path with one in it is always a mistake
const BAD_PATH_CHARACTERS = /[<>:"|?*\u0000-\u001f\u007f]/;

/** Half of a pair, which no file name can hold. */
const LONE_SURROGATE = /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/;

export function checkTimeZone(name: string): string | null {
  return isTimeZone(name) ? null : "has to be a time zone name such as UTC or America/New_York";
}

function isTimeZone(name: string): boolean {
  // Only some engines take offsets like +02:00.
  if (!/^[a-z][a-z0-9_+\-/]*$/i.test(name)) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: name });
    return true;
  } catch {
    return false;
  }
}

/** Inside the repo, and valid on every system. */
export function checkSvgPath(path: string): string | null {
  if (path.includes("\\")) return "has to use / between folders";
  if (/^(?:[a-z]:|[/~])/i.test(path))
    return "has to be a path from the repo root, such as assets/dark.svg";
  if (BAD_PATH_CHARACTERS.test(path)) return "can't contain < > : \" | ? or *";
  if (LONE_SURROGATE.test(path)) return "contains half a character";
  const parts = path.split("/");
  if (parts.includes("..")) return "can't leave the repo";
  if (parts.some((part) => part.toLowerCase() === ".git")) return "can't be inside .git";
  if (!/[^/]\.svg$/i.test(path)) return "has to end in .svg";
  return null;
}

/** `assets/dark.svg` becomes `assets/dark-phone.svg`. */
export function phonePath(path: string): string {
  return path.replace(/\.svg$/i, "-phone$&");
}

/** `./assets//dark.svg` is `assets/dark.svg`. */
export function normalizePath(path: string): string {
  return path
    .split("/")
    .filter((part) => part !== "" && part !== ".")
    .join("/");
}
