import { createContext, type ReactNode, useContext, useEffect, useId, useState } from "react";

/** Core puts names in backticks. */
export function Message({ text }: { text: string }) {
  return text.split("`").map((part, index) =>
    index % 2 === 1 ? (
      <code key={index} className="font-mono">
        {part}
      </code>
    ) : (
      part
    ),
  );
}

/** Stays mounted: screen readers only announce changes inside a status they know. */
export function Status({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div role="status" className={className}>
      {children}
    </div>
  );
}

export function Section({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="border-b border-line px-5 py-5">
      <h2 id={id} className="text-[13px] font-semibold">
        {title}
      </h2>
      <div className="mt-4 space-y-4">{children}</div>
    </section>
  );
}

/** Titles of the unfolded sections, and how to change that. */
export const Unfolded = createContext<[readonly string[], (title: string) => void]>([
  [],
  () => undefined,
]);

/** Folded until needed. `toggle` hides the section on the board. */
export function FoldingSection({
  title,
  hint,
  toggle,
  notice,
  children,
}: {
  title: string;
  /** What's inside, while folded. */
  hint: string;
  toggle?: { isOn: boolean; canChange: boolean; onChange: (isOn: boolean) => void };
  /** Shown even while folded. */
  notice?: ReactNode;
  children: ReactNode;
}) {
  const id = useId();
  const [unfolded, toggleFold] = useContext(Unfolded);
  const isOff = toggle?.isOn === false;
  const isOpen = unfolded.includes(title) && !isOff;
  return (
    <section aria-labelledby={`${id}-title`} className="group border-b border-line last:border-b-0">
      <div className="flex items-center gap-3 pr-5">
        <h2 className="min-w-0 flex-1 text-[13px]">
          <button
            type="button"
            aria-labelledby={`${id}-title`}
            aria-describedby={`${id}-hint`}
            aria-expanded={isOpen}
            aria-controls={`${id}-settings`}
            aria-disabled={isOff}
            onClick={() => !isOff && toggleFold(title)}
            className="flex w-full items-baseline gap-2 py-4 pl-5 text-left -outline-offset-2! aria-disabled:cursor-default"
          >
            <span
              aria-hidden
              className={`text-base leading-none text-soft transition-transform ${isOpen ? "rotate-90" : ""} ${isOff ? "opacity-0" : ""}`}
            >
              ▸
            </span>
            <span className="min-w-0">
              <span id={`${id}-title`} className="block font-semibold">
                {title}
              </span>
              <span id={`${id}-hint`} className="block text-xs text-soft not-empty:mt-0.5">
                {isOff ? "Not on your board" : !isOpen && hint}
                {!isOpen && (
                  <span className="hidden text-danger group-has-[[aria-invalid=true]]:block">
                    Something in here doesn't count yet, because it isn't valid.
                  </span>
                )}
              </span>
            </span>
          </button>
        </h2>
        {toggle !== undefined && (
          <Switch
            label={`Show ${title.toLowerCase()}`}
            isLabelHidden
            isOn={toggle.isOn}
            isDisabled={!toggle.canChange}
            onChange={toggle.onChange}
          />
        )}
      </div>
      {toggle?.canChange === false && (
        <p className="px-5 pb-4 text-xs text-soft">At least one section has to stay on.</p>
      )}
      <div id={`${id}-settings`} hidden={!isOpen} className="space-y-4 px-5 pt-1 pb-5">
        {children}
      </div>
      {notice}
    </section>
  );
}

export function Switch({
  label,
  hint,
  problem,
  isLabelHidden = false,
  isOn,
  isDisabled = false,
  onChange,
}: {
  label: string;
  hint?: string;
  problem?: string | undefined;
  isLabelHidden?: boolean;
  isOn: boolean;
  isDisabled?: boolean;
  onChange: (isOn: boolean) => void;
}) {
  const id = useId();
  return (
    <div>
      <label className="flex items-start justify-between gap-4">
        <span className={isLabelHidden ? "sr-only" : ""}>{label}</span>
        <span className="relative mt-0.5 inline-flex shrink-0">
          <input
            type="checkbox"
            role="switch"
            checked={isOn}
            disabled={isDisabled}
            aria-describedby={hint === undefined ? undefined : id}
            onChange={(event) => onChange(event.target.checked)}
            className="peer h-5 w-9 cursor-pointer appearance-none rounded-full border border-transparent bg-control transition-colors forced-color-adjust-none checked:bg-brand disabled:cursor-not-allowed disabled:opacity-50 forced-colors:border-[ButtonText] forced-colors:bg-[Canvas] forced-colors:checked:bg-[Highlight]"
          />
          <span
            aria-hidden
            className="pointer-events-none absolute top-0.5 left-0.5 size-4 rounded-full bg-white transition-transform forced-color-adjust-none peer-checked:translate-x-4 forced-colors:bg-[ButtonText] forced-colors:peer-checked:bg-[HighlightText]"
          />
        </span>
      </label>
      {hint !== undefined && (
        <p id={id} aria-live="polite" className="mt-0.5 pr-13 text-xs text-soft">
          {hint}
          {problem !== undefined && (
            <span className="mt-1 block text-danger">
              <Message text={problem} />
            </span>
          )}
        </p>
      )}
    </div>
  );
}

export interface ChoiceOption<T extends string | boolean> {
  value: T;
  label: string;
  hint?: string;
  swatches?: readonly string[];
}

/** Real radio buttons, for arrow keys and screen readers. */
export function Choice<T extends string | boolean>({
  label,
  options,
  value,
  onChange,
  columns = "auto",
  isLabelHidden = false,
}: {
  label: string;
  options: readonly ChoiceOption<T>[];
  value: T;
  onChange: (value: T) => void;
  columns?: "auto" | "two";
  isLabelHidden?: boolean;
}) {
  const name = useId();
  return (
    <fieldset className="min-w-0">
      <legend className={isLabelHidden ? "sr-only" : "mb-1.5"}>{label}</legend>
      <div
        className={
          columns === "two" ? "grid grid-cols-2 gap-2" : "grid auto-cols-fr grid-flow-col gap-1.5"
        }
      >
        {options.map((option) => (
          <label
            key={String(option.value)}
            // High contrast mode replaces our colours, so a thick frame marks the choice.
            className="relative flex cursor-pointer flex-col rounded-md border border-line bg-field px-1.5 py-2 text-center text-[13px] has-checked:border-brand has-checked:bg-brand-soft has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-brand forced-colors:has-checked:border-4 forced-colors:has-checked:border-[Highlight]"
          >
            <input
              type="radio"
              name={name}
              value={String(option.value)}
              checked={option.value === value}
              onChange={() => onChange(option.value)}
              className="absolute inset-0 cursor-pointer opacity-0"
            />
            {option.swatches !== undefined && (
              <span aria-hidden className="mb-1.5 flex justify-center gap-0.5">
                {option.swatches.map((color, index) => (
                  <span
                    key={index}
                    className="size-3 rounded-xs border border-line"
                    style={{ background: color }}
                  />
                ))}
              </span>
            )}
            <span className="font-medium">{option.label}</span>
            {option.hint !== undefined && (
              <span className="mt-0.5 text-xs text-soft">{option.hint}</span>
            )}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** iPhones zoom into fields with smaller text. */
export const TOUCH_TEXT = "pointer-coarse:text-base";

const FIELD = `w-full rounded-md border border-control bg-field px-2.5 py-1.5 placeholder:text-soft aria-invalid:border-danger ${TOUCH_TEXT}`;

interface Draft {
  text: string;
  /** From before typing started, for when the text ends up invalid. */
  before: string;
  /** If the value differs from this, it was changed from outside. */
  expected: string;
}

/** Only passes on valid text, trimmed. Until then, the config keeps its value. */
export function TextField({
  label,
  isLabelHidden = false,
  hint,
  value,
  placeholder,
  suggestions,
  check,
  tidy = (text) => text,
  onChange,
  button,
  isCode = false,
}: {
  label: string;
  isLabelHidden?: boolean;
  hint?: string;
  value: string;
  placeholder?: string;
  suggestions?: readonly string[];
  /** What's wrong with the text, if anything. */
  check: (text: string) => string | undefined;
  /** How valid text ends up in the config. */
  tidy?: (text: string) => string;
  onChange: (text: string) => void;
  /** At the end of the field. It wins over half-typed text, even if it sets what's set already. */
  button?: { label: string; onClick: () => void };
  isCode?: boolean;
}) {
  const id = useId();
  const [draft, setDraft] = useState<Draft>();
  // Changes from outside win over half-typed text.
  if (draft !== undefined && draft.expected !== value) setDraft(undefined);
  const problem = draft === undefined ? undefined : check(draft.text.trim());

  const apply = (text: string) => {
    const before = draft?.before ?? value;
    const next = check(text.trim()) === undefined ? tidy(text.trim()) : before;
    setDraft({ text, before, expected: next });
    if (next !== value) onChange(next);
  };

  // Another field can fix what was wrong, such as two equal paths.
  useEffect(() => {
    if (draft === undefined || problem !== undefined) return;
    if (tidy(draft.text.trim()) !== draft.expected) apply(draft.text);
  });

  return (
    <div>
      <label htmlFor={id} className={isLabelHidden ? "sr-only" : "mb-1.5 block"}>
        {label}
      </label>
      <div className="flex gap-2">
        <input
          id={id}
          type="text"
          value={draft?.text ?? value}
          placeholder={placeholder}
          list={suggestions === undefined ? undefined : `${id}-list`}
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          aria-invalid={problem !== undefined}
          aria-describedby={`${id}-note`}
          onChange={(event) => apply(event.target.value)}
          // Valid text is shown the way it was understood.
          onBlur={() => problem === undefined && setDraft(undefined)}
          className={`${FIELD} ${isCode ? "font-mono text-[13px]" : ""}`}
        />
        {button !== undefined && (
          <Button
            onClick={() => {
              setDraft(undefined);
              button.onClick();
            }}
          >
            {button.label}
          </Button>
        )}
      </div>
      {suggestions !== undefined && (
        <datalist id={`${id}-list`}>
          {suggestions.map((suggestion) => (
            <option key={suggestion} value={suggestion} />
          ))}
        </datalist>
      )}
      <p
        id={`${id}-note`}
        aria-live="polite"
        className={`text-xs not-empty:mt-1 ${problem === undefined ? "text-soft" : "text-danger"}`}
      >
        {problem === undefined ? hint : <Message text={problem} />}
      </p>
    </div>
  );
}

/** A slider for a rough pick, a field for an exact one. */
export function NumberField({
  label,
  unit,
  min,
  max,
  value,
  onChange,
}: {
  label: string;
  unit?: string;
  min: number;
  max: number;
  value: number;
  onChange: (value: number) => void;
}) {
  const id = useId();
  const [draft, setDraft] = useState<{ text: string; before: number }>();
  const isValid = (text: string) =>
    /^\d+$/.test(text) && Number(text) >= min && Number(text) <= max;
  const isWrong = draft !== undefined && !isValid(draft.text);
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between gap-3">
        <label htmlFor={id}>{label}</label>
        <span className="flex items-center gap-1.5 text-soft">
          <input
            type="text"
            inputMode="numeric"
            aria-label={`${label}${unit === undefined ? "" : ` in ${unit}`}, from ${min} to ${max}`}
            aria-invalid={isWrong}
            value={draft?.text ?? String(value)}
            onChange={(event) => {
              const text = event.target.value.trim();
              const before = draft?.before ?? value;
              setDraft({ text, before });
              // On the way to 3500, nobody means 350.
              onChange(isValid(text) ? Number(text) : before);
            }}
            onBlur={() => setDraft(undefined)}
            className={`w-16 rounded-md border border-control bg-field px-2 py-1 text-right text-ink aria-invalid:border-danger ${TOUCH_TEXT}`}
          />
          {unit}
        </span>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        value={value}
        onChange={(event) => {
          setDraft(undefined);
          onChange(Number(event.target.value));
        }}
        className="block w-full accent-brand"
      />
      <p aria-live="polite" className="text-xs text-danger not-empty:mt-1">
        {isWrong && `Pick a whole number from ${min} to ${max}.`}
      </p>
    </div>
  );
}

const BUTTON =
  "inline-flex shrink-0 items-center justify-center rounded-md border px-3 py-1.5 font-medium whitespace-nowrap disabled:cursor-not-allowed disabled:opacity-50 aria-disabled:cursor-not-allowed aria-disabled:opacity-50";

export const BUTTON_STYLES = {
  main: `${BUTTON} border-transparent bg-brand text-brand-ink not-disabled:hover:opacity-90`,
  normal: `${BUTTON} border-line bg-field not-disabled:hover:border-control`,
  quiet: "font-medium text-brand underline-offset-2 hover:underline",
} as const;

export function Button({
  look = "normal",
  isDisabled = false,
  onClick,
  children,
}: {
  look?: keyof typeof BUTTON_STYLES;
  /** Still focusable, so the keyboard keeps its place. */
  isDisabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-disabled={isDisabled}
      onClick={() => !isDisabled && onClick()}
      className={BUTTON_STYLES[look]}
    >
      {children}
    </button>
  );
}
