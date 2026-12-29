import { GitHubError } from "./errors";

/** The only place the token goes. */
const API_URL = "https://api.github.com/graphql";

/** GitHub stops a query after 10 seconds. */
const TIMEOUT_MS = 20_000;

/** Before each new try. */
const RETRY_WAITS_MS = [1000, 3000, 9000] as const;

/** Replaced in tests. */
export interface Environment {
  fetch: (url: string, init: RequestInit) => Promise<Response>;
  now: () => Date;
  /** Ends early when the signal says so. */
  wait: (milliseconds: number, signal: AbortSignal) => Promise<void>;
}

export const DEFAULT_ENVIRONMENT: Environment = {
  fetch: (url, init) => fetch(url, init),
  now: () => new Date(),
  wait: (milliseconds, signal) =>
    new Promise((resolve) => {
      const timer = setTimeout(resolve, milliseconds);
      signal.addEventListener("abort", () => {
        clearTimeout(timer);
        resolve();
      });
    }),
};

/** Data, or a reason that may be worth another try. */
type Outcome<T> = { data: T } | { error: GitHubError; canRetry: boolean };

interface GraphQlAnswer {
  data?: object | null;
  errors?: { type?: string; message?: string }[];
  /** How GitHub reports problems outside of GraphQL. */
  message?: string;
}

export class GitHubClient {
  readonly #token: string;
  readonly #environment: Environment;
  /** Aborted with the first final failure, to stop the other requests. */
  readonly #stop = new AbortController();
  #permissions: ReadonlySet<string> | undefined;

  constructor(token: string, environment: Environment) {
    if (!/^[\x21-\x7e]+$/.test(token.trim())) {
      throw new GitHubError(
        "token",
        "This can't be a GitHub token. It's empty, or there's a space, a line break or something invisible in it. Copy it again.",
      );
    }
    this.#token = token.trim();
    this.#environment = environment;
  }

  /** What the last answer said. Undefined for a workflow's own token and fine-grained ones. */
  get permissions(): ReadonlySet<string> | undefined {
    return this.#permissions;
  }

  /** Whether GitHub may count what's in private repos. */
  get canSeePrivateRepositories(): boolean {
    // Only these don't say, and can still have access to some.
    return this.#permissions?.has("repo") ?? /^(?:github_pat_|ghu_)/.test(this.#token);
  }

  /** `variables` gets the number of tries, to ask for less each time. */
  async queryUser<T>(
    query: string,
    login: string,
    variables: (tries: number) => Record<string, unknown>,
  ): Promise<T> {
    const { user } = await this.query<{ user?: T | null }>(query, (tries) => ({
      login,
      ...variables(tries),
    }));
    if (user) return user;
    const message = `There's no GitHub user called "${login}". Organisation accounts aren't supported.`;
    return this.giveUp(new GitHubError("unknown-user", message));
  }

  async query<T>(query: string, variables: (tries: number) => Record<string, unknown>): Promise<T> {
    for (let tries = 0; ; tries += 1) {
      const outcome = await this.#send<T>(query, variables(tries));
      // Report the first failure, not being cut off by it.
      this.#stop.signal.throwIfAborted();
      if ("data" in outcome) return outcome.data;
      const wait = RETRY_WAITS_MS[tries];
      if (!outcome.canRetry || wait === undefined) this.giveUp(outcome.error);
      await this.#environment.wait(wait, this.#stop.signal);
      this.#stop.signal.throwIfAborted();
    }
  }

  /** Stops all requests, so nothing is reported after the error. */
  giveUp(error: GitHubError): never {
    this.#stop.abort(error);
    throw error;
  }

  async #send<T>(query: string, variables: Record<string, unknown>): Promise<Outcome<T>> {
    let response: Response;
    let body: string;
    try {
      response = await this.#environment.fetch(API_URL, {
        method: "POST",
        headers: {
          authorization: `bearer ${this.#token}`,
          "content-type": "application/json",
          "user-agent": "gh-stats-board",
        },
        body: JSON.stringify({ query, variables }),
        // The token mustn't follow a redirect.
        redirect: "error",
        signal: AbortSignal.any([this.#stop.signal, AbortSignal.timeout(TIMEOUT_MS)]),
      });
      body = await response.text();
    } catch (error) {
      const isTimeout = error instanceof Error && error.name === "TimeoutError";
      const reason = isTimeout
        ? `GitHub didn't answer within ${TIMEOUT_MS / 1000} seconds.`
        : "GitHub can't be reached. Check the network connection.";
      return retry(reason);
    }
    return this.#read<T>(response, body);
  }

  #read<T>(response: Response, body: string): Outcome<T> {
    const { status, headers } = response;
    const permissions = headers.get("x-oauth-scopes");
    if (permissions !== null) this.#permissions = new Set(permissions.split(/[,\s]+/));
    if (status === 401) {
      return fail("token", "GitHub refused the token. Check that it's valid and hasn't expired.");
    }
    const answer = parseAnswer(body);
    const messages = (answer?.errors ?? []).map((error) => error.message ?? "unknown error");
    const said = this.#hideToken(messages.join(" ") || (answer?.message ?? ""));

    const isRateLimit =
      status === 429 ||
      (status === 403 &&
        (headers.get("x-ratelimit-remaining") === "0" || headers.has("retry-after"))) ||
      answer?.errors?.some((error) => error.type === "RATE_LIMITED") === true ||
      /rate limit/i.test(said);
    if (isRateLimit) return fail("rate-limit", this.#rateLimitMessage(headers));

    if (status >= 500) return retry(`GitHub answered with an error (${status}).`);
    if (!response.ok) {
      return fail("answer", `GitHub refused the request (${status})${said && `: ${said}`}`);
    }
    // GitHub sometimes sends an HTML error page with status 200.
    if (answer === undefined) return retry("GitHub sent an error page instead of data.");

    if (answer.errors !== undefined && answer.errors.length > 0) {
      // No such user. `queryUser` says who.
      if (answer.errors.some((error) => error.type === "NOT_FOUND")) return { data: {} as T };
      // Partial data comes with errors too, and would be wrong.
      const error = new GitHubError("answer", `GitHub couldn't answer: ${said}`);
      return { error, canRetry: answer.errors.every(({ type }) => isPassing(type)) };
    }
    return { data: (answer.data ?? {}) as T };
  }

  #rateLimitMessage(headers: Headers): string {
    const now = this.#environment.now().getTime();
    const retryAfter = Number(headers.get("retry-after") ?? Number.NaN);
    const reset = Number(headers.get("x-ratelimit-reset") ?? Number.NaN);
    const start = "GitHub's rate limit for this token is used up.";
    const time = Number.isFinite(retryAfter) ? now + retryAfter * 1000 : reset * 1000;
    if (!Number.isFinite(time)) return `${start} Try again in an hour.`;
    const clock = new Date(time).toISOString().slice(0, 16).replace("T", " ");
    const minutes = Math.max(1, Math.ceil((time - now) / 60_000));
    return `${start} It resets at ${clock} UTC, in ${minutes} ${minutes === 1 ? "minute" : "minutes"}.`;
  }

  /** GitHub never sends it back, but just in case. */
  #hideToken(text: string): string {
    return text.replaceAll(this.#token, "***");
  }
}

function fail(kind: GitHubError["kind"], message: string): Outcome<never> {
  return { error: new GitHubError(kind, message), canRetry: false };
}

function retry(message: string): Outcome<never> {
  return { error: new GitHubError("network", message), canRetry: true };
}

/** Trouble on GitHub's side has no type. Less data can help when a query is too heavy. */
function isPassing(type: string | undefined): boolean {
  return type === undefined || type === "RESOURCE_LIMITS_EXCEEDED";
}

function parseAnswer(body: string): GraphQlAnswer | undefined {
  try {
    const value: unknown = JSON.parse(body);
    return typeof value === "object" && value !== null ? value : undefined;
  } catch {
    return undefined;
  }
}
