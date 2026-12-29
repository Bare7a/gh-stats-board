import {
  type Config,
  contrastWarnings,
  type GraphColors,
  MIN_CONTRAST,
  type Mode,
  resolveColors,
  type ThemeColors,
} from "@gh-stats-board/core";
import { useState } from "react";

import { problemWith } from "../state";
import { Button, Choice, Status, TextField } from "./fields";

const COLORS = [
  ["background", "Background"],
  ["card", "Sections"],
  ["border", "Borders"],
  ["text", "Text"],
  ["muted", "Quiet text"],
  ["accent", "Accent"],
] as const;

const SHADES = ["Empty day", "Quiet day", "Normal day", "Busy day", "Busiest day"] as const;

const SURFACES = { background: "number boxes", card: "sections" } as const;
const TEXTS = { text: "Text", muted: "Quiet text" } as const;

/** Colours that replace the theme's own, per board. */
export function ColorFields({
  config,
  onChange,
}: {
  config: Config;
  onChange: (change: Partial<Config>) => void;
}) {
  const [mode, setMode] = useState<Mode>("dark");
  const [presses, setPresses] = useState(0);
  const own = config.theme[mode];
  const shown = resolveColors(config, mode);

  const withColors = (colors: Partial<ThemeColors>): Partial<Config> => ({
    theme: { ...config.theme, [mode]: colors },
  });
  const check = (colors: Partial<ThemeColors>) => problemWith(config, withColors(colors));
  const press = (colors: Partial<ThemeColors>) => {
    setPresses(presses + 1);
    onChange(withColors(colors));
  };
  const withShade = (index: number, color: string) => ({
    ...own,
    graph: shown.graph.map((shade, place) => (place === index ? color : shade)) as GraphColors,
  });

  return (
    <div className="space-y-4">
      <Choice
        label="Colours of the"
        value={mode}
        onChange={setMode}
        options={[
          { value: "dark", label: "Dark board" },
          { value: "light", label: "Light board" },
        ]}
      />
      {/* The key drops half-typed colours when the board changes or a button is pressed. */}
      <div key={`${mode} ${presses}`} className="space-y-2">
        {COLORS.map(([name, label]) => (
          <ColorRow
            key={name}
            label={label}
            value={shown[name]}
            check={(color) => check({ ...own, [name]: color })}
            onChange={(color) => onChange(withColors({ ...own, [name]: color }))}
          />
        ))}
        {SHADES.map((label, index) => (
          <ColorRow
            key={label}
            label={label}
            value={shown.graph[index] ?? ""}
            check={(color) => check(withShade(index, color))}
            onChange={(color) => onChange(withColors(withShade(index, color)))}
          />
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        {config.theme.frame && (
          <Button onClick={() => press({ ...own, background: "#00000000" })}>
            See-through board
          </Button>
        )}
        <Button isDisabled={Object.keys(own).length === 0} onClick={() => press({})}>
          Back to the theme's colours
        </Button>
      </div>
    </div>
  );
}

function ColorRow({
  label,
  value,
  check,
  onChange,
}: {
  label: string;
  value: string;
  check: (color: string) => string | undefined;
  onChange: (color: string) => void;
}) {
  return (
    <div className="grid grid-cols-[5.5rem_1fr] items-start gap-x-3">
      <span aria-hidden className="py-1.5">
        {label}
      </span>
      <div className="flex gap-2">
        <input
          type="color"
          aria-label={`${label}, colour picker`}
          value={withoutAlpha(value)}
          onChange={(event) => onChange(event.target.value)}
          className="h-8.5 w-10 shrink-0 cursor-pointer rounded-md border border-control bg-field p-1"
        />
        <div className="min-w-0 flex-1">
          <TextField
            label={label}
            isLabelHidden
            isCode
            value={value}
            check={check}
            onChange={onChange}
          />
        </div>
      </div>
    </div>
  );
}

/** Colour pickers only know `#rrggbb`. */
function withoutAlpha(color: string): string {
  if (color.length === 4) return color.replace(/[0-9a-f]/gi, "$&$&");
  return color.slice(0, 7);
}

export function ContrastWarnings({ config }: { config: Config }) {
  const warnings = contrastWarnings(config);
  return (
    <Status className="not-empty:px-5 not-empty:pb-5">
      {warnings.length > 0 && (
        <div className="rounded-md bg-warn-soft px-3 py-2 text-xs text-warn">
          <p className="font-semibold">Some text may be hard to read</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-4">
            {warnings.map(({ mode, color, on, ratio }) => (
              <li key={`${mode} ${color} ${on}`}>
                {TEXTS[color]} on {SURFACES[on]}, {mode}: contrast {roundDown(ratio)}. From{" "}
                {MIN_CONTRAST} up it's fine.
              </li>
            ))}
          </ul>
        </div>
      )}
    </Status>
  );
}

/** 4.48 isn't enough, so it mustn't read 4.5. */
function roundDown(ratio: number): string {
  return (Math.floor(ratio * 10) / 10).toFixed(1);
}
