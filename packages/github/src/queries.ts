// GitHub's default range follows the caller's time zone, so `from` and `to` are always sent.

/** `$privacy` is PUBLIC, or null for private repos too. */
export const PROFILE_QUERY = `query Profile($login: String!, $privacy: RepositoryPrivacy, $countPrivate: Boolean!) {
  user(login: $login) {
    isViewer @include(if: $countPrivate)
    login
    name
    createdAt
    followers { totalCount }
    pullRequests { totalCount }
    mergedPullRequests: pullRequests(states: MERGED) { totalCount }
    issues { totalCount }
    repositories(ownerAffiliations: OWNER, privacy: $privacy, isFork: false) { totalCount }
    repositoriesContributedTo(privacy: $privacy, contributionTypes: [COMMIT, PULL_REQUEST, ISSUE, PULL_REQUEST_REVIEW]) { totalCount }
  }
}`;

export interface ProfileUser {
  /** Whether the token is theirs. */
  isViewer?: boolean;
  login: string;
  name: string | null;
  createdAt: string;
  followers: Count;
  pullRequests: Count;
  mergedPullRequests: Count;
  issues: Count;
  repositories: Count;
  repositoriesContributedTo: Count;
}

interface Count {
  totalCount: number;
}

/** GitHub can't filter these, so everything minus what's public is what's private. */
export const VISIBILITY_QUERY = `query Visibility(
  $pullRequests: String!
  $publicPullRequests: String!
  $mergedPullRequests: String!
  $publicMergedPullRequests: String!
  $issues: String!
  $publicIssues: String!
) {
  pullRequests: search(type: ISSUE, query: $pullRequests) { issueCount }
  publicPullRequests: search(type: ISSUE, query: $publicPullRequests) { issueCount }
  mergedPullRequests: search(type: ISSUE, query: $mergedPullRequests) { issueCount }
  publicMergedPullRequests: search(type: ISSUE, query: $publicMergedPullRequests) { issueCount }
  issues: search(type: ISSUE, query: $issues) { issueCount }
  publicIssues: search(type: ISSUE, query: $publicIssues) { issueCount }
}`;

type Searched = "pullRequests" | "mergedPullRequests" | "issues";

export type Visibility = Record<Searched | `public${Capitalize<Searched>}`, { issueCount: number }>;

export const YEAR_QUERY = `query Year($login: String!, $from: DateTime!, $to: DateTime!, $countPrivate: Boolean!) {
  user(login: $login) {
    contributionsCollection(from: $from, to: $to) {
      restrictedContributionsCount @include(if: $countPrivate)
      totalCommitContributions
      totalPullRequestReviewContributions
      contributionCalendar {
        weeks { contributionDays { date contributionCount } }
      }
    }
  }
}`;

export interface YearUser {
  contributionsCollection: {
    /** What this token can't see. */
    restrictedContributionsCount?: number;
    totalCommitContributions: number;
    totalPullRequestReviewContributions: number;
    contributionCalendar: {
      weeks: { contributionDays: { date: string; contributionCount: number }[] }[];
    };
  };
}

export const REPOSITORIES_QUERY = `query Repositories($login: String!, $first: Int!, $after: String, $privacy: RepositoryPrivacy) {
  user(login: $login) {
    repositories(
      first: $first
      after: $after
      ownerAffiliations: OWNER
      privacy: $privacy
      isFork: false
      orderBy: { field: CREATED_AT, direction: ASC }
    ) {
      pageInfo { hasNextPage endCursor }
      nodes {
        name
        stargazerCount
        languages(first: 20, orderBy: { field: SIZE, direction: DESC }) {
          edges { size node { name color } }
        }
      }
    }
  }
}`;

export interface RepositoriesUser {
  repositories: {
    pageInfo: { hasNextPage: boolean; endCursor: string | null };
    /** GitHub's schema allows null here. */
    nodes: ({
      name: string;
      stargazerCount: number;
      /** And in both places here. */
      languages: {
        edges: ({ size: number; node: { name: string; color: string | null } } | null)[];
      } | null;
    } | null)[];
  };
}
