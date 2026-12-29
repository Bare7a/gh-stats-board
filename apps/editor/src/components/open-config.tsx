import { type Config, parseConfig, type Problem } from "@gh-stats-board/core";
import { useEffect, useId, useRef, useState } from "react";

import { Button, BUTTON_STYLES, Message, TOUCH_TEXT } from "./fields";

/** Reopens a config, with problems next to their lines. */
export function OpenConfigDialog({
  initial,
  note,
  onOpen,
  onClose,
}: {
  /** Such as the config from a broken link. */
  initial: string;
  note?: string;
  onOpen: (config: Config) => void;
  onClose: () => void;
}) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const [yaml, setYaml] = useState(initial);
  const isEmpty = yaml.trim() === "";
  const result = parseConfig(yaml);
  const problems = !isEmpty && "problems" in result ? result.problems : [];

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  return (
    <dialog
      ref={dialog}
      aria-labelledby={`${id}-title`}
      onClose={onClose}
      className="m-auto w-full max-w-3xl rounded-xl border border-line bg-panel p-0 text-ink"
    >
      <form
        method="dialog"
        className="p-6"
        onSubmit={(event) => {
          event.preventDefault();
          if (!("config" in result)) return;
          onOpen(result.config);
          // `close()` puts the focus back where it was.
          dialog.current?.close();
        }}
      >
        <h2 id={`${id}-title`} className="text-base font-semibold">
          Open a config
        </h2>
        <p id={`${id}-note`} className="mt-1 text-soft">
          {note ?? (
            <>
              Paste your <code className="font-mono text-[13px]">.github/gh-stats-board.yml</code>,
              or pick the file. It stays in this browser.
            </>
          )}
        </p>
        <CodeArea
          label="Config"
          describedBy={`${id}-note ${id}-problems`}
          value={yaml}
          problems={problems}
          onChange={setYaml}
        />
        <div id={`${id}-problems`} role="status" className="mt-2 text-xs">
          {problems.length > 0 && (
            <ul className="space-y-1 text-danger">
              {problems.map(({ line, message }, index) => (
                <li key={index}>
                  {line !== undefined && <strong>Line {line}: </strong>}
                  <Message text={message} />
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="mt-5 flex flex-wrap justify-between gap-2">
          <Button onClick={() => file.current?.click()}>Pick a file…</Button>
          <input
            ref={file}
            type="file"
            accept=".yml,.yaml,text/yaml"
            aria-label="Config file"
            tabIndex={-1}
            className="sr-only"
            onChange={(event) => {
              const [picked] = event.target.files ?? [];
              event.target.value = "";
              if (picked !== undefined) void picked.text().then(setYaml);
            }}
          />
          <div className="flex gap-2">
            <Button onClick={() => dialog.current?.close()}>Cancel</Button>
            <button
              type="submit"
              disabled={isEmpty || problems.length > 0}
              className={BUTTON_STYLES.main}
            >
              Open
            </button>
          </div>
        </div>
      </form>
    </dialog>
  );
}

/** Must match `leading-5` and the text area's padding. */
const LINE_HEIGHT = 20;
const PADDING = 8;

/** A text area with line numbers, and problems at the end of lines. */
function CodeArea({
  label,
  describedBy,
  value,
  problems,
  onChange,
}: {
  label: string;
  describedBy: string;
  value: string;
  problems: readonly Problem[];
  onChange: (value: string) => void;
}) {
  const [scroll, setScroll] = useState({ x: 0, y: 0 });
  const lines = value.split("\n");
  // One message per line. The list below has all.
  const byLine = new Map([...problems].reverse().map((problem) => [problem.line ?? 1, problem]));
  return (
    <div
      className={`mt-3 flex h-72 overflow-hidden rounded-md border border-control bg-field font-mono text-[13px] focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-brand ${TOUCH_TEXT} leading-5!`}
    >
      <div
        aria-hidden
        className="w-10 shrink-0 overflow-hidden border-r border-line text-right text-soft select-none"
      >
        <div style={{ paddingTop: PADDING, transform: `translateY(${-scroll.y}px)` }}>
          {lines.map((_, index) => (
            <div
              key={index}
              className={`pr-2 ${byLine.has(index + 1) ? "bg-danger-soft font-bold text-danger" : ""}`}
            >
              {index + 1}
            </div>
          ))}
        </div>
      </div>
      <div className="relative min-w-0 flex-1 overflow-hidden">
        <textarea
          aria-label={label}
          aria-describedby={describedBy}
          aria-invalid={problems.length > 0}
          value={value}
          wrap="off"
          spellCheck={false}
          autoCapitalize="off"
          placeholder={"version: 1\npreset: developer"}
          onChange={(event) => onChange(event.target.value)}
          onScroll={({ currentTarget }) =>
            setScroll({ x: currentTarget.scrollLeft, y: currentTarget.scrollTop })
          }
          className="absolute inset-0 resize-none bg-transparent p-2 whitespace-pre outline-none"
        />
        {[...byLine].map(([line, { message }]) => (
          <span
            key={line}
            aria-hidden
            data-testid="line-problem"
            className="pointer-events-none absolute right-2 truncate text-danger"
            style={{
              top: PADDING + (line - 1) * LINE_HEIGHT - scroll.y,
              left: `calc(${(lines[line - 1] ?? "").length + 3}ch + ${PADDING - scroll.x}px)`,
            }}
          >
            {message.replaceAll("`", "")}
          </span>
        ))}
      </div>
    </div>
  );
}
