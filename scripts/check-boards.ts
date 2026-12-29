// Checks the boards that CI's Action drew, and prints their numbers: check-boards.ts <file> …

import { XML } from "bun";

const paths = process.argv.slice(2);
if (paths.length === 0) throw new Error("Which boards?");
const descriptions = new Set<string>();
for (const path of paths) {
  const { svg } = XML.parse(await Bun.file(path).text()) as {
    svg: { title: string; desc: string; "@width": string; "@height": string };
  };
  if (!svg.title.startsWith("GitHub stats for ") || svg.title.includes("sample-")) {
    throw new Error(`${path} isn't a board with real stats`);
  }
  process.stdout.write(`${path}: ${svg.title}, ${svg["@width"]} by ${svg["@height"]}\n`);
  descriptions.add(svg.desc);
}
if (descriptions.size !== 1) throw new Error("The boards don't show the same numbers");
process.stdout.write(`${[...descriptions].join("").replaceAll(". ", ".\n")}\n`);
