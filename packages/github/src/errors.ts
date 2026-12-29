/** `network`: no usable answer. `answer`: one with a problem, or one that makes no sense. */
export type GitHubErrorKind = "token" | "rate-limit" | "network" | "unknown-user" | "answer";

/** For the person running it. Never holds the token. */
export class GitHubError extends Error {
  override name = "GitHubError";
  readonly kind: GitHubErrorKind;

  constructor(kind: GitHubErrorKind, message: string) {
    super(message);
    this.kind = kind;
  }
}
