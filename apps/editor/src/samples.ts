import { parseStats, type StatsFile } from "@gh-stats-board/core";

/** Invented people from `fixtures`, loaded when needed. */
export const SAMPLES = {
  developer: {
    label: "Developer",
    load: () => import("../../../fixtures/developer.json"),
  },
  maintainer: {
    label: "Maintainer",
    load: () => import("../../../fixtures/maintainer.json"),
  },
  contributor: {
    label: "Contributor",
    load: () => import("../../../fixtures/contributor.json"),
  },
} as const;

export type SampleName = keyof typeof SAMPLES;

export async function loadSample(name: SampleName): Promise<StatsFile> {
  const { default: stats } = await SAMPLES[name].load();
  return stats as StatsFile;
}

/** Read in the browser and never sent anywhere. */
export async function readStatsFile(
  file: File,
): Promise<{ stats: StatsFile } | { problem: string }> {
  const result = parseStats(await file.text());
  if ("stats" in result) return result;
  const [first] = result.problems;
  return { problem: first?.message ?? "This isn't a stats file." };
}
