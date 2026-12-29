import { phonePath } from "../config/checks";
import type { Config } from "../config/types";
import { escapeXml } from "../escape";

/** Narrower windows get the phone board. */
const PHONE_BREAKPOINT = 600;

/** The light file is the fallback, so it needs no `<source>`. */
export function readmeSnippet(config: Config): string {
  const { username, output } = config;
  const alt = escapeXml(username === undefined ? "GitHub stats" : `GitHub stats for ${username}`);
  const dark = "(prefers-color-scheme: dark)";
  const sources = [source(dark, output.dark)];
  let fallback = output.light;
  if (output.phone) {
    // GitHub drops the widths for a picked theme. In this order, dark then gets the wide board.
    const wide = `(min-width: ${PHONE_BREAKPOINT}px)`;
    sources.splice(
      0,
      1,
      source(`${dark} and ${wide}`, output.dark),
      source(dark, phonePath(output.dark)),
      source(wide, output.light),
    );
    fallback = phonePath(output.light);
  }
  return `<picture>
${sources.join("\n")}
  <img alt="${alt}" src="${toUrl(fallback)}">
</picture>
`;
}

function source(media: string, path: string): string {
  return `  <source media="${media}" srcset="${toUrl(path)}">`;
}

/** Spaces and commas would split a `srcset`. */
function toUrl(path: string): string {
  return escapeXml(path.split("/").map(encodeURIComponent).join("/"));
}
