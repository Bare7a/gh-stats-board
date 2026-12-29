import { afterAll, beforeAll, setDefaultTimeout } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { type Config, parseConfig, parseStats, type StatsFile } from "@gh-stats-board/core";

import { toHash } from "../src/link";

// The built site in a real browser, with real clicks and keys.

const BASE = "/gh-stats-board/";
const FIXTURES = `${import.meta.dir}/../../../fixtures`;

let folder = "";
let server: Bun.Server<undefined> | undefined;

export const requests: { path: string; status: number }[] = [];

/** The site without its files, like an old version after an update. */
export const outage = { isOn: false };

/** Builds and serves the site. Call it at the top of a test file. */
export function serveSite(): void {
  setDefaultTimeout(20_000);
  beforeAll(async () => {
    folder = await mkdtemp(join(tmpdir(), "gh-stats-board-site-"));
    const command = [process.execPath, `${import.meta.dir}/../build.ts`, "--outdir", folder];
    const build = Bun.spawnSync(command, { stdout: "pipe", stderr: "pipe" });
    if (!build.success) throw new Error(build.stderr.toString());
    server = Bun.serve({
      port: 0,
      async fetch(request) {
        const { pathname } = new URL(request.url);
        const file = Bun.file(join(folder, pathname.slice(BASE.length) || "index.html"));
        const isFound = !outage.isOn && pathname.startsWith(BASE) && (await file.exists());
        requests.push({ path: pathname, status: isFound ? 200 : 404 });
        return isFound ? new Response(file) : new Response("Not found", { status: 404 });
      },
    });
  });
  afterAll(async () => {
    await server?.stop(true);
    // Only ever the folder made above.
    if (folder !== "") {
      await rm(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    }
  });
}

export function siteUrl(): string {
  if (server === undefined) throw new Error("Call serveSite() at the top of the test file");
  return server.url.origin + BASE;
}

export async function sample(name: string): Promise<StatsFile> {
  const result = parseStats(await Bun.file(`${FIXTURES}/${name}.json`).text());
  if ("problems" in result) throw new Error(`${name} is broken`);
  return result.stats;
}

/** Finds something by its name, like a person. */
export const FIND = `(name) => {
  const all = [...document.querySelectorAll("button, a, input, select, textarea, summary, [role=tab]")]
    // The colours have names that others have too, so they only count once they're open.
    .filter((element) => element.matches("summary") || !element.closest("details:not([open])"));
  const textOf = (ids) => ids?.split(" ").map((id) => document.getElementById(id).textContent).join(" ");
  const labelOf = (element) => element.getAttribute("aria-label")
    ?? textOf(element.getAttribute("aria-labelledby"))
    ?? [...(element.labels ?? [])].map((label) => label.innerText).join(" ")
    ?? "";
  const nameOf = (element) => (labelOf(element) || element.innerText || "").replace(/\\s+/g, " ").trim();
  return all.find((element) => nameOf(element) === name)
    ?? all.find((element) => nameOf(element).startsWith(name));
}`;

/** Unfolds the group that something is in. */
const UNFOLD = `async (element) => {
  const settings = element.closest("[hidden]");
  if (settings === null) return;
  document.querySelector(\`[aria-controls="\${settings.id}"]\`).click();
  await new Promise(requestAnimationFrame);
}`;

/** A visitor with nothing saved. */
export class Visitor implements AsyncDisposable {
  readonly view: Bun.WebView;
  readonly errors: string[] = [];

  private constructor(width: number) {
    this.view = new Bun.WebView({
      width,
      height: 900,
      backend: {
        type: "chrome",
        url: false,
        // CI doesn't always allow Chrome's sandbox. This only opens our own page.
        ...(process.env.CI === undefined ? {} : { argv: ["--no-sandbox"] }),
      },
      console: (type: string, ...values: unknown[]) => {
        if (type === "error" || type === "warn") this.errors.push(values.map(String).join(" "));
      },
    });
  }

  static async open(hash = "", width = 1440): Promise<Visitor> {
    const visitor = new Visitor(width);
    // All views share one browser, so old work has to go.
    await visitor.view.navigate(siteUrl());
    await visitor.resize(width);
    await visitor.view.evaluate("localStorage.clear()");
    await visitor.view.navigate("about:blank");
    await visitor.goTo(hash);
    return visitor;
  }

  /** Chrome's windows don't get as narrow as a phone. */
  async resize(width: number, height = 900): Promise<void> {
    await this.view.cdp("Emulation.setDeviceMetricsOverride", {
      width,
      height,
      deviceScaleFactor: 1,
      mobile: width < 640,
    });
  }

  async goTo(hash: string): Promise<void> {
    await this.view.navigate(siteUrl() + hash);
    // The sample loads late and moves what's below.
    await this.until("document.querySelector('section img')?.complete");
  }

  [Symbol.asyncDispose](): Promise<void> {
    this.view.close();
    return Promise.resolve();
  }

  run<T>(expression: string): Promise<T> {
    return this.view.evaluate<T>(expression);
  }

  async until(condition: string): Promise<void> {
    let cause: unknown;
    for (let tries = 0; tries < 200; tries += 1) {
      try {
        if (await this.run<boolean>(`Boolean(${condition})`)) return;
      } catch (error) {
        // A page that reloads doesn't answer.
        cause = error;
      }
      await Bun.sleep(25);
    }
    throw new Error(`Never happened: ${condition}`, { cause });
  }

  /** Marks an element for a real click. */
  async target(name: string): Promise<void> {
    await this.run(`(async () => {
      document.querySelector("[data-target]")?.removeAttribute("data-target");
      const element = (${FIND})(${JSON.stringify(name)});
      if (!element) throw new Error("Nothing here is called " + ${JSON.stringify(name)});
      await (${UNFOLD})(element);
      element.setAttribute("data-target", "");
      element.scrollIntoView({ block: "center" });
    })()`);
  }

  async click(name: string): Promise<void> {
    await this.target(name);
    try {
      await this.view.click("[data-target]", { timeout: 3000 });
    } catch (error) {
      throw new Error(`"${name}" can't be clicked`, { cause: error });
    }
  }

  async fill(name: string, text: string): Promise<void> {
    await this.click(name);
    await this.run("document.activeElement.select()");
    await this.view.press("Backspace");
    if (text !== "") await this.view.type(text);
  }

  async focus(name: string): Promise<void> {
    await this.run(`(async () => {
      const element = (${FIND})(${JSON.stringify(name)});
      await (${UNFOLD})(element);
      element.focus();
    })()`);
  }

  isVisible(name: string): Promise<boolean> {
    return this.run<boolean>(`(${FIND})(${JSON.stringify(name)}).checkVisibility()`);
  }

  /** The name of what has the focus. */
  focused(): Promise<string> {
    return this.run<string>(`(() => {
      const { activeElement } = document;
      const { ariaLabel, labels, innerText } = activeElement;
      const title = document.getElementById(activeElement.getAttribute("aria-labelledby"));
      return (ariaLabel ?? title?.innerText ?? labels?.[0]?.innerText ?? innerText).trim();
    })()`);
  }

  /** What's written with a field. */
  note(name: string): Promise<string> {
    return this.run<string>(`(() => {
      const ids = (${FIND})(${JSON.stringify(name)}).getAttribute("aria-describedby").split(" ");
      return ids.map((id) => document.getElementById(id).innerText).join(" ").trim();
    })()`);
  }

  text(): Promise<string> {
    return this.run<string>("document.body.innerText");
  }

  async untilText(text: string): Promise<void> {
    await this.until(`document.body.innerText.includes(${JSON.stringify(text)})`);
  }

  /** The boards' SVG source. */
  async boards(): Promise<string[]> {
    await this.until("document.querySelector('section img')");
    const sources = await this.run<string[]>(
      "[...document.querySelectorAll('section img')].map((image) => image.src)",
    );
    return sources.map((source) =>
      decodeURIComponent(source.replace(/^data:image\/svg\+xml;[^,]*,/, "")),
    );
  }

  /** What this tab offers to copy. */
  async exported(tab: string): Promise<string> {
    await this.click(tab);
    return this.run<string>("document.querySelector('[role=tabpanel] pre').textContent");
  }

  async exportedConfig(): Promise<Config> {
    const result = parseConfig(await this.exported("1. Config"));
    if ("problems" in result) throw new Error("The exported config has problems");
    return result.config;
  }

  /** Waits for the address, and returns its `#` part. */
  async link(expected: Config): Promise<string> {
    await this.until(`location.hash === ${JSON.stringify(toHash(expected))}`);
    return this.run<string>("location.hash");
  }

  /** Fills a file picker, which clicks can't. */
  async pick(name: string, content: string): Promise<void> {
    await this.run(`(() => {
      const input = document.querySelector('input[type=file][aria-label=${JSON.stringify(name)}]');
      const files = new DataTransfer();
      files.items.add(new File([${JSON.stringify(content)}], "file"));
      input.files = files.files;
      input.dispatchEvent(new Event("change", { bubbles: true }));
    })()`);
  }
}
