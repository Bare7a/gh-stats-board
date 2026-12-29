import {
  type Board,
  type Config,
  DEFAULT_WIDTHS,
  MissingStatsError,
  type Mode,
  MODES,
  PAGE_COLORS,
  phoneConfig,
  renderBoard,
  type StatsFile,
} from "@gh-stats-board/core";
import { type ReactNode, useCallback, useId, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";

import { readStatsFile, SAMPLES } from "../samples";
import { phoneProblem } from "../state";
import type { StatsSource, useStats } from "../stats";
import { Button, Choice, Message, Status, TOUCH_TEXT } from "./fields";

/** README width on GitHub in 1440, 1024 and 390 pixel windows. */
const WIDTHS = { desktop: 846, tablet: 575, phone: 309 } as const;
type Device = keyof typeof WIDTHS;

/** Label size per layout. Below about 7 it's hard to read. */
const LABEL_SIZES = { default: 12, compact: 11, detailed: 13 } as const;
const SMALLEST_READABLE = 7;

export function Preview({
  config,
  shown,
  onChange,
  children,
}: {
  config: Config;
  shown: ReturnType<typeof useStats>;
  onChange: (change: Partial<Config>) => void;
  /** What to do with the board, below it. */
  children: ReactNode;
}) {
  // What this visitor would see on GitHub.
  const [modes, setModes] = useState<Mode | "both">(() =>
    window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light",
  );
  const [device, setDevice] = useState<Device>(() =>
    window.innerWidth < 640 ? "phone" : "desktop",
  );
  const [frame, room] = useWidth();
  const heading = useRef<HTMLHeadingElement>(null);

  const { stats } = shown;
  const isPhoneBoard = device === "phone" && config.output.phone;
  const drawn = useMemo(
    () => stats && draw(isPhoneBoard ? phoneConfig(config) : config, stats),
    [config, stats, isPhoneBoard],
  );
  const board = drawn !== undefined && "board" in drawn ? drawn.board : undefined;
  const problem = drawn !== undefined && "problem" in drawn ? drawn.problem : shown.problem;

  /** The hint goes away, so the focus moves to the heading. */
  const followHint = (change: Partial<Config>) => {
    flushSync(() => onChange(change));
    heading.current?.focus();
  };

  return (
    <section aria-labelledby="preview-title">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="flex items-center gap-3">
          <h2
            ref={heading}
            id="preview-title"
            tabIndex={-1}
            className="text-base font-semibold outline-none"
          >
            Preview
          </h2>
          {stats !== undefined && <SourceBadge stats={stats} />}
        </div>
        <div className="flex flex-wrap gap-3">
          <Choice
            label="Which board to show"
            isLabelHidden
            value={modes}
            onChange={setModes}
            options={[
              { value: "dark", label: "Dark" },
              { value: "light", label: "Light" },
              { value: "both", label: "Both" },
            ]}
          />
          <Choice
            label="Screen to show it on"
            isLabelHidden
            value={device}
            onChange={setDevice}
            options={[
              { value: "desktop", label: "Desktop" },
              { value: "tablet", label: "Tablet" },
              { value: "phone", label: "Phone" },
            ]}
          />
        </div>
      </div>

      <Status>
        {problem !== undefined && (
          <p className="mt-4 rounded-md bg-danger-soft px-4 py-3 text-danger">
            <Message text={problem} />
          </p>
        )}
      </Status>
      {board !== undefined && (
        <div className="mt-4 overflow-hidden rounded-xl border border-line">
          {(modes === "both" ? MODES : [modes]).map((mode, index) => (
            <div key={mode} className="p-3 sm:p-6" style={{ background: PAGE_COLORS[mode] }}>
              <div ref={index === 0 ? frame : undefined}>
                <div className="mx-auto" style={{ width: Math.min(WIDTHS[device], room) }}>
                  <BoardImage board={board} mode={mode} />
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        {board !== undefined && (
          <SizeNote board={board} device={device} room={room} isPhoneBoard={isPhoneBoard} />
        )}
        <div className="flex flex-wrap gap-2">{children}</div>
      </div>
      <Status>
        {board !== undefined && !isPhoneBoard && (
          <TextSizeHint board={board} device={device} config={config} onChange={followHint} />
        )}
      </Status>
      <SourcePicker {...shown} />
    </section>
  );
}

/** An element's width, kept up to date. */
function useWidth(): [(element: HTMLElement | null) => (() => void) | undefined, number] {
  const [width, setWidth] = useState(Number.POSITIVE_INFINITY);
  const ref = useCallback((element: HTMLElement | null) => {
    if (element === null) return undefined;
    const observer = new ResizeObserver(([entry]) => {
      if (entry !== undefined) setWidth(entry.contentRect.width);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return [ref, width];
}

function draw(config: Config, stats: StatsFile): { board: Board } | { problem: string } {
  try {
    return { board: renderBoard(config, stats) };
  } catch (error) {
    if (error instanceof MissingStatsError) return { problem: error.message };
    throw error;
  }
}

/** As an image, so nothing in a pasted config can run. */
function BoardImage({ board, mode }: { board: Board; mode: Mode }) {
  const svg = board[mode];
  const description = /<desc>(.*?)<\/desc>/s.exec(svg)?.[1] ?? "";
  return (
    <img
      src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`}
      width={board.width}
      height={board.height}
      alt={`The ${mode} board. ${unescapeXml(description)}`}
      className="block h-auto max-w-full"
    />
  );
}

function unescapeXml(text: string): string {
  return text
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll("&#39;", "'")
    .replaceAll("&amp;", "&");
}

function SizeNote({
  board,
  device,
  room,
  isPhoneBoard,
}: {
  board: Board;
  device: Device;
  room: number;
  isPhoneBoard: boolean;
}) {
  const kilobytes = (svg: string) => (new Blob([svg]).size / 1024).toFixed(1);
  const { width, height, dark, light } = board;
  const onGitHub = Math.min(width, WIDTHS[device]);
  const percent = Math.round((Math.min(onGitHub, room) / onGitHub) * 100);
  return (
    <p className="text-xs text-soft">
      <span data-testid="board-size">
        {width} × {height} px, {kilobytes(dark)} KB dark, {kilobytes(light)} KB light
      </span>
      {isPhoneBoard && ". This is the phone version"}
      {percent < 100 && `. Shown at ${percent}% to fit in here`}
    </p>
  );
}

/** GitHub shrinks wide boards, and their text with them. */
function TextSizeHint({
  board,
  device,
  config,
  onChange,
}: {
  board: Board;
  device: Device;
  config: Config;
  onChange: (change: Partial<Config>) => void;
}) {
  const scale = Math.min(1, WIDTHS[device] / board.width);
  const size = LABEL_SIZES[config.layout] * scale;
  if (size >= SMALLEST_READABLE) return null;
  const remedies: [string, Partial<Config>][] = [
    ["Use the compact layout", { layout: "compact", width: DEFAULT_WIDTHS.compact }],
  ];
  // Tablets always get the wide board.
  if (device === "phone" && phoneProblem(config) === undefined) {
    remedies.unshift(["Turn on the phone version", { output: { ...config.output, phone: true } }]);
  }
  return (
    <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md bg-warn-soft px-3 py-2 text-xs text-warn">
      <p>
        On a {device}, labels are only {size.toFixed(1)} px tall.
      </p>
      {remedies.map(([label, change]) => (
        <button
          key={label}
          type="button"
          onClick={() => onChange(change)}
          className="font-semibold underline underline-offset-2"
        >
          {label}
        </button>
      ))}
    </div>
  );
}

function SourceBadge({ stats }: { stats: StatsFile }) {
  const isSample = stats.source === "sample";
  return (
    <span
      className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${isSample ? "bg-warn-soft text-warn" : "bg-brand-soft text-brand"}`}
    >
      {isSample ? "Sample data" : `Stats of ${stats.user.login}`}
    </span>
  );
}

function SourcePicker({ source, setSource, own, openOwn }: ReturnType<typeof useStats>) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [problem, setProblem] = useState<string>();

  const open = async (file: File) => {
    const result = await readStatsFile(file);
    if ("stats" in result) openOwn(result.stats);
    setProblem("problem" in result ? result.problem : undefined);
  };

  return (
    <div className="mt-4 text-xs text-soft">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <label htmlFor={id}>Preview with</label>
        <select
          id={id}
          value={source}
          onChange={(event) => {
            setProblem(undefined);
            setSource(event.target.value as StatsSource);
          }}
          className={`rounded-md border border-control bg-field px-2 py-1.5 text-ink ${TOUCH_TEXT}`}
        >
          {Object.entries(SAMPLES).map(([name, { label }]) => (
            <option key={name} value={name}>
              Sample: {label}
            </option>
          ))}
          {own !== undefined && <option value="own">My file: {own.user.login}</option>}
        </select>
        <Button onClick={() => input.current?.click()}>Open my stats file…</Button>
        <input
          ref={input}
          type="file"
          accept=".json,application/json"
          aria-label="Stats file"
          tabIndex={-1}
          className="sr-only"
          onChange={(event) => {
            const [file] = event.target.files ?? [];
            // So the same file can be picked again.
            event.target.value = "";
            if (file !== undefined) void open(file);
          }}
        />
      </div>
      <Status className="text-danger not-empty:mt-2">
        {problem !== undefined && <Message text={problem} />}
      </Status>
      <p className="mt-2">
        Make one with <code className="font-mono">bunx gh-stats-board fetch --username you</code>{" "}
        and a GitHub token in <code className="font-mono">GITHUB_TOKEN</code>. It stays in this
        browser.
      </p>
    </div>
  );
}
