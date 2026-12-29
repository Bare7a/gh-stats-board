import type { LayoutName, SectionName } from "../names";

// Layouts are only data. The steps in layout.ts work for any of them.

export interface LayoutSpec {
  /** Sections that share a row as neighbours, in pixels. "rest" is what the other leaves. */
  beside: Partial<Record<SectionName, number | "rest">>;
  sizes: Sizes;
}

/** All in pixels. */
export interface Sizes {
  /** Between a frame and the sections. */
  padding: number;
  /** Between sections. */
  gap: number;
  /** Inside a section. */
  sectionPadding: number;
  /** Between a section's parts. */
  partGap: number;
  heading: number;
  label: number;
  number: number;
  /** Text along a graph. */
  axis: number;
  icon: number;
  /** Heatmap squares. */
  square: { min: number; max: number };
  /** One metric per line. */
  row: number;
  /** One metric per tile. */
  tile: { paddingX: number; paddingY: number; gap: number };
  /** Height of the bar chart. */
  chart: number;
  /** Height of the language bar. */
  languageBar: number;
}

const DEFAULT_SIZES: Sizes = {
  padding: 24,
  gap: 16,
  sectionPadding: 18,
  partGap: 14,
  heading: 12,
  label: 12,
  number: 16,
  axis: 10,
  icon: 14,
  square: { min: 7, max: 12 },
  row: 23,
  tile: { paddingX: 12, paddingY: 9, gap: 10 },
  chart: 96,
  languageBar: 8,
};

const COMPACT_SIZES: Sizes = {
  padding: 16,
  gap: 12,
  sectionPadding: 12,
  partGap: 10,
  heading: 11,
  label: 11,
  number: 14,
  axis: 9,
  icon: 12,
  square: { min: 6, max: 10 },
  row: 21,
  tile: { paddingX: 9, paddingY: 7, gap: 8 },
  chart: 72,
  languageBar: 7,
};

const DETAILED_SIZES: Sizes = {
  padding: 28,
  gap: 20,
  sectionPadding: 24,
  partGap: 18,
  heading: 13,
  label: 13,
  number: 22,
  axis: 11,
  icon: 16,
  square: { min: 10, max: 14 },
  row: 32,
  tile: { paddingX: 16, paddingY: 13, gap: 12 },
  chart: 132,
  languageBar: 10,
};

export const LAYOUT_SPECS: Readonly<Record<LayoutName, LayoutSpec>> = {
  // Next to 213, a year's squares sit on whole pixels, so they look sharp.
  default: { beside: { contributions: "rest", metrics: 213 }, sizes: DEFAULT_SIZES },
  detailed: { beside: {}, sizes: DETAILED_SIZES },
  compact: { beside: {}, sizes: COMPACT_SIZES },
};
