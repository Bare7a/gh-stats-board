import type { StatsFile } from "@gh-stats-board/core";
import { useEffect, useState } from "react";

import { loadSample, type SampleName } from "./samples";

/** An invented person, or an opened file. */
export type StatsSource = SampleName | "own";

interface Loaded {
  /** Undefined while loading, or when that failed. */
  stats?: StatsFile;
  problem?: string;
}

/** Whose numbers the preview shows. Until a sample is loaded, the last board stays. */
export function useStats() {
  const [source, setSource] = useState<StatsSource>("developer");
  /** Kept while a sample is shown. */
  const [own, setOwn] = useState<StatsFile>();
  const [sample, setSample] = useState<Loaded>({});
  useEffect(() => {
    if (source === "own") return undefined;
    let isCurrent = true;
    const show = (loaded: Loaded) => isCurrent && setSample(loaded);
    // The site was updated, and the old files are gone.
    const problem = "This sample couldn't be loaded. Reload the page and try again.";
    loadSample(source).then(
      (stats) => show({ stats }),
      () => show({ problem }),
    );
    return () => {
      isCurrent = false;
    };
  }, [source]);
  const openOwn = (stats: StatsFile) => {
    setOwn(stats);
    setSource("own");
  };
  const { stats, problem }: Loaded =
    source === "own" && own !== undefined ? { stats: own } : sample;
  return { source, setSource, own, openOwn, stats, problem };
}
