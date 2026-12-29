import { type Config, configYaml, parseConfig, type Problem } from "@gh-stats-board/core";

const PREFIX = "#config=";

/** The config as the part after `#`, which browsers never send to a server. */
export function toHash(config: Config): string {
  const yaml = configYaml(config).replace(/^#.*\n/, "");
  const bytes = new TextEncoder().encode(yaml);
  const base64 = btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(""));
  // + / and = don't belong in a link.
  return PREFIX + base64.replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

export type OpenedLink = { config: Config } | { yaml: string; problems: Problem[] };

/** Undefined if the address holds no config. */
export function fromHash(hash: string): OpenedLink | undefined {
  if (!hash.startsWith(PREFIX)) return undefined;
  const base64 = hash.slice(PREFIX.length).replaceAll("-", "+").replaceAll("_", "/");
  let yaml: string;
  try {
    const bytes = Uint8Array.from(atob(base64), (character) => character.charCodeAt(0));
    yaml = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    const message = "This link is damaged. Part of it may be missing.";
    return { yaml: "", problems: [{ path: "", message }] };
  }
  const result = parseConfig(yaml);
  return "config" in result ? result : { yaml, problems: result.problems };
}
