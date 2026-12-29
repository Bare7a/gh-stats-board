// Every name a config can use, and its label.

export const PRESETS = ["developer", "maintainer", "contributor", "minimal"] as const;
export type PresetName = (typeof PRESETS)[number];

export const LAYOUTS = ["default", "compact", "detailed"] as const;
export type LayoutName = (typeof LAYOUTS)[number];

export const SECTIONS = ["contributions", "metrics", "languages"] as const;
export type SectionName = (typeof SECTIONS)[number];

export const PERIODS = ["30d", "6m", "12m", "all"] as const;
export type Period = (typeof PERIODS)[number];

export const CONTRIBUTION_ITEMS = ["graph", "total", "current_streak", "longest_streak"] as const;
export type ContributionItem = (typeof CONTRIBUTION_ITEMS)[number];

export const METRICS = [
  "stars",
  "commits",
  "pull_requests",
  "merged_pull_requests",
  "reviews",
  "issues",
  "contributed_to",
  "repositories",
  "followers",
  "account_age",
  "contributions",
  "current_streak",
  "longest_streak",
] as const;
export type MetricName = (typeof METRICS)[number];

export const THEMES = ["github", "catppuccin", "gruvbox"] as const;
export type ThemeName = (typeof THEMES)[number];

export const FONTS = ["system", "mono"] as const;
export type FontName = (typeof FONTS)[number];

export const MODES = ["dark", "light"] as const;
/** The two boards every run draws. */
export type Mode = (typeof MODES)[number];

export const SECTION_LABELS: Readonly<Record<SectionName, string>> = {
  contributions: "Contributions",
  metrics: "Metrics",
  languages: "Languages",
};

export const METRIC_LABELS: Readonly<Record<MetricName, string>> = {
  stars: "Stars",
  commits: "Commits",
  pull_requests: "Pull requests",
  merged_pull_requests: "Merged PRs",
  reviews: "Reviews",
  issues: "Issues",
  contributed_to: "Contributed to",
  repositories: "Repositories",
  followers: "Followers",
  account_age: "Years on GitHub",
  // "Contributions" is what the section calls its total for a period.
  contributions: "All contributions",
  current_streak: "Current streak",
  longest_streak: "Longest streak",
};

export const CONTRIBUTION_LABELS: Readonly<Record<ContributionItem, string>> = {
  graph: "Graph",
  total: "Contributions",
  current_streak: "Current streak",
  longest_streak: "Longest streak",
};

export const PERIOD_LABELS: Readonly<Record<Period, string>> = {
  "30d": "Last 30 days",
  "6m": "Last 26 weeks",
  "12m": "Last 12 months",
  all: "All time",
};
