import { iconPath } from "@gh-stats-board/core/icons";
import { useCallback, useEffect, useReducer, useRef, useState, useSyncExternalStore } from "react";

import { Controls } from "./components/controls";
import { ExportPanel } from "./components/export-panel";
import { Button, BUTTON_STYLES } from "./components/fields";
import { OpenConfigDialog } from "./components/open-config";
import { Preview } from "./components/preview";
import { useCopy } from "./copy";
import { SOURCE_URL } from "./github";
import { fromHash, type OpenedLink, toHash } from "./link";
import { reduce } from "./state";
import { useStats } from "./stats";
import { loadInitialState, loadWorkflowTime, saveState } from "./storage";

interface Dialog {
  yaml: string;
  note?: string;
}

/** Browsers limit address changes, and sliders are faster. */
const LINK_DELAY_MS = 250;

export function App() {
  const [link] = useState(() => fromHash(location.hash));
  const [state, dispatch] = useReducer(reduce, link, loadInitialState);
  const [dialog, setDialog] = useState<Dialog | undefined>(() => dialogFor(link));
  const [time] = useState(loadWorkflowTime);
  const shown = useStats();
  const isWide = useMediaQuery("(min-width: 64rem)");
  const exportHeading = useRef<HTMLHeadingElement>(null);
  const { config } = state;

  useEffect(() => {
    const other = saveState(state);
    if (other !== undefined) dispatch({ type: "keep", board: other });
  }, [state]);

  // The address reopens this board. A broken link stays until it's fixed.
  const lastChange = useRef(Number.NEGATIVE_INFINITY);
  useEffect(() => {
    if (dialog !== undefined) return undefined;
    const update = () => history.replaceState(null, "", toHash(config));
    const isFirst = performance.now() - lastChange.current > LINK_DELAY_MS;
    lastChange.current = performance.now();
    // At once, so a quick reload has it. Only changes right after another one wait.
    if (isFirst) {
      update();
      return undefined;
    }
    const timer = setTimeout(update, LINK_DELAY_MS);
    return () => clearTimeout(timer);
  }, [config, dialog]);

  // Another link was pasted into this tab.
  useEffect(() => {
    const open = ({ newURL }: HashChangeEvent) => {
      // By now, the address can hold this board's own link again.
      const opened = fromHash(new URL(newURL).hash);
      if (opened === undefined) return;
      if ("config" in opened) dispatch({ type: "open", config: opened.config, isBorrowed: true });
      setDialog(dialogFor(opened));
    };
    window.addEventListener("hashchange", open);
    return () => window.removeEventListener("hashchange", open);
  }, []);

  const showFiles = () => {
    const isCalm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const behavior = isCalm ? "auto" : "smooth";
    exportHeading.current?.scrollIntoView({ behavior, block: "start" });
    exportHeading.current?.focus({ preventScroll: true });
  };

  const preview = (
    <div key="preview" className="px-5 py-6 lg:col-start-2 lg:px-8">
      <Preview
        config={config}
        shown={shown}
        onChange={(change) => dispatch({ type: "change", change })}
      >
        <CopyLinkButton link={new URL(toHash(config), location.href).href} />
        <Button look="main" onClick={showFiles}>
          Get the files
        </Button>
      </Preview>
    </div>
  );
  const controls = (
    <div
      key="controls"
      className="border-line bg-panel max-lg:border-y lg:sticky lg:top-0 lg:col-start-1 lg:row-span-3 lg:row-start-1 lg:h-[calc(100dvh-4rem)] lg:overflow-y-auto lg:border-r"
    >
      <Controls
        state={state}
        dispatch={dispatch}
        isSample={shown.stats?.source !== "github"}
        onOpen={() => setDialog({ yaml: "" })}
      />
    </div>
  );

  return (
    <div className="flex min-h-dvh flex-col lg:h-dvh">
      <header className="flex items-center justify-between gap-4 border-b border-line bg-panel px-5 py-3 lg:h-16">
        <div className="flex min-w-0 items-center gap-3">
          <Logo />
          <div>
            <h1 className="leading-tight font-semibold">gh-stats-board</h1>
            <p className="text-xs text-soft">
              Your GitHub stats, as one board for your profile README
            </p>
          </div>
        </div>
        <StarLink />
      </header>

      {/* The page order matches the screen, so the keyboard goes where the eyes do. */}
      <div className="flex min-h-0 flex-1 flex-col lg:relative lg:grid lg:grid-cols-[23.5rem_minmax(0,1fr)] lg:grid-rows-[auto_auto_1fr] lg:overflow-y-auto">
        <main className="contents">
          {isWide ? [controls, preview] : [preview, controls]}
          <div className="px-5 py-6 lg:col-start-2 lg:px-8">
            <ExportPanel config={config} time={time} headingRef={exportHeading} />
          </div>
        </main>
        <Footer />
      </div>

      {dialog !== undefined && (
        <OpenConfigDialog
          // Another link gets its own dialog.
          key={`${dialog.note} ${dialog.yaml}`}
          initial={dialog.yaml}
          {...(dialog.note === undefined ? {} : { note: dialog.note })}
          onOpen={(opened) => dispatch({ type: "open", config: opened, isBorrowed: false })}
          onClose={() => setDialog(undefined)}
        />
      )}
    </div>
  );
}

function dialogFor(link: OpenedLink | undefined): Dialog | undefined {
  if (link === undefined || "config" in link) return undefined;
  // Nothing left to fix in a damaged link.
  if (link.yaml === "") return { yaml: "", note: link.problems[0]?.message ?? "" };
  return { yaml: link.yaml, note: "The config in this link has problems. Fix them to open it." };
}

function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const list = window.matchMedia(query);
      list.addEventListener("change", onChange);
      return () => list.removeEventListener("change", onChange);
    },
    [query],
  );
  return useSyncExternalStore(subscribe, () => window.matchMedia(query).matches);
}

function CopyLinkButton({ link }: { link: string }) {
  const [isCopied, copy] = useCopy(link);
  const result = isCopied === true ? "Link copied" : "Copy it from the address bar";
  return (
    <Button onClick={() => void copy()}>
      <span aria-live="polite">{isCopied === undefined ? "Copy link" : result}</span>
    </Button>
  );
}

/** Only a link, because the editor never asks GitHub for anything, such as a count. */
function StarLink() {
  return (
    <a
      href={SOURCE_URL}
      target="_blank"
      rel="noreferrer"
      aria-label="Star gh-stats-board on GitHub"
      className={`${BUTTON_STYLES.normal} gap-1.5`}
    >
      <svg aria-hidden viewBox="0 0 16 16" className="size-4 fill-current text-warn">
        <path d={iconPath("star")} />
      </svg>
      Star
    </a>
  );
}

function Logo() {
  return (
    <svg aria-hidden viewBox="0 0 32 32" className="size-9 shrink-0">
      <rect width="32" height="32" rx="7" fill="#0d1117" />
      <rect x="6" y="18" width="5" height="8" rx="1.5" fill="#196c2e" />
      <rect x="13.5" y="12" width="5" height="14" rx="1.5" fill="#2ea043" />
      <rect x="21" y="6" width="5" height="20" rx="1.5" fill="#56d364" />
    </svg>
  );
}

/** Quieter than other links. */
function FooterLink({ href, children }: { href: string; children: string }) {
  return (
    <a href={href} className="whitespace-nowrap underline underline-offset-2 hover:text-ink">
      {children}
    </a>
  );
}

/** The notices the GPL asks interactive programs to show. */
function Footer() {
  return (
    <footer className="border-t border-line px-5 py-6 text-center text-xs text-balance text-soft lg:col-start-2 lg:px-8">
      <p>
        gh-stats-board is free software. You can use, change and share it under the{" "}
        <FooterLink href="./LICENSE.txt">GNU GPL version 3</FooterLink>. It comes without any
        warranty.
      </p>
      <p className="mt-2">
        © 2026 Bare7a
        {" · "}
        <FooterLink href={SOURCE_URL}>Source code</FooterLink>
        {" · "}
        <FooterLink href="./THIRD_PARTY_NOTICES.txt">Third-party notices</FooterLink>
        {" · "}
        Not affiliated with GitHub
      </p>
    </footer>
  );
}
