import {
  type Config,
  CONTRIBUTION_ITEMS,
  CONTRIBUTION_LABELS,
  LANGUAGE_LIMIT,
  METRIC_LABELS,
  METRICS,
  MODES,
  type PresetName,
  RADIUS,
  type SectionName,
  THEME_COLORS,
  THEMES,
  WIDTH,
} from "@gh-stats-board/core";
import { useRef, useState } from "react";
import { flushSync } from "react-dom";

import {
  canHide,
  type EditorAction,
  type EditorState,
  isCustom,
  joinList,
  phoneProblem,
  problemWith,
  splitList,
  tidyPath,
  toggleContribution,
  toggleMetric,
} from "../state";
import { ColorFields, ContrastWarnings } from "./color-fields";
import {
  Button,
  Choice,
  type ChoiceOption,
  FoldingSection,
  NumberField,
  Section,
  Status,
  Switch,
  TextField,
  Unfolded,
} from "./fields";
import { OrderList } from "./order-list";
import { SectionOrder } from "./section-order";

const PRESET_OPTIONS: readonly ChoiceOption<PresetName>[] = [
  { value: "developer", label: "Developer", hint: "For most people" },
  { value: "maintainer", label: "Maintainer", hint: "With popular repos" },
  { value: "contributor", label: "Contributor", hint: "Busy in others' repos" },
  { value: "minimal", label: "Minimal", hint: "Small and quiet" },
];

/** On the board it's "Contributions", which says nothing in this section. */
const SHOW_LABELS = { ...CONTRIBUTION_LABELS, total: "Total" };

const TIME_ZONES = ["UTC", ...Intl.supportedValuesOf("timeZone").filter((name) => name !== "UTC")];

export function Controls({
  state,
  dispatch,
  isSample,
  onOpen,
}: {
  state: EditorState;
  dispatch: (action: EditorAction) => void;
  /** The preview shows invented numbers. */
  isSample: boolean;
  /** Asks for a config to open. */
  onOpen: () => void;
}) {
  const { config } = state;
  // Up here, so another board doesn't fold everything.
  const [unfolded, setUnfolded] = useState<readonly string[]>([]);
  const toggleFold = (title: string) =>
    setUnfolded(
      unfolded.includes(title) ? unfolded.filter((other) => other !== title) : [...unfolded, title],
    );
  return (
    <Unfolded value={[unfolded, toggleFold]}>
      <Section title="Start from a preset">
        <PresetPicker state={state} dispatch={dispatch} />
        <p className="text-xs text-soft">
          Have a board already?{" "}
          <Button look="quiet" onClick={onOpen}>
            Open a config…
          </Button>
        </p>
      </Section>
      <Settings key={state.revision} config={config} dispatch={dispatch} isSample={isSample} />
    </Unfolded>
  );
}

/** Everything but the preset. Remounted for another config, to drop half-typed text. */
function Settings({
  config,
  dispatch,
  isSample,
}: {
  config: Config;
  dispatch: (action: EditorAction) => void;
  isSample: boolean;
}) {
  const { contributions, languages, metrics, output, theme } = config;
  const change = (part: Partial<Config>) => dispatch({ type: "change", change: part });
  const check = (part: Partial<Config>) => problemWith(config, part);
  const toggle = (name: SectionName) => ({
    isOn: config[name] !== false,
    canChange: config[name] === false || canHide(config, name),
    onChange: (isShown: boolean) => dispatch({ type: "section", name, isShown }),
  });
  const phone = phoneProblem(config);

  return (
    <>
      <Section title="You">
        <TextField
          label="GitHub username"
          placeholder="octocat"
          hint={
            isSample
              ? "The preview shows sample data. Your own numbers come in once the board is in your repo."
              : "The preview shows the stats file you opened."
          }
          value={config.username ?? ""}
          check={(username) => (username === "" ? undefined : check({ username }))}
          onChange={(username) => dispatch({ type: "username", username })}
        />
        <TextField
          label="Time zone"
          hint="Decides when a new day starts."
          value={config.timezone}
          suggestions={TIME_ZONES}
          check={(timezone) => check({ timezone })}
          onChange={(timezone) => change({ timezone })}
          button={{
            label: "Use mine",
            onClick: () => change({ timezone: Intl.DateTimeFormat().resolvedOptions().timeZone }),
          }}
        />
        <Switch
          label="Count private work"
          hint='Adds what you do in private repos. It takes a token of your own, as "Put it on your profile" explains.'
          isOn={config.count_private}
          onChange={(isOn) => change({ count_private: isOn })}
        />
      </Section>

      <FoldingSection title="Layout" hint="Arrangement, order, width and a version for phones">
        <Choice
          label="Layout"
          isLabelHidden
          options={[
            { value: "default", label: "Default" },
            { value: "compact", label: "Compact" },
            { value: "detailed", label: "Detailed" },
          ]}
          value={config.layout}
          onChange={(layout) => dispatch({ type: "layout", layout })}
        />
        <SectionOrder config={config} onChange={(order) => change({ order })} />
        <NumberField
          label="Width"
          unit="px"
          min={WIDTH.min}
          max={WIDTH.max}
          value={config.width}
          onChange={(width) => change({ width })}
        />
        <Switch
          label="Phone version"
          hint="GitHub shrinks a board on phones until it's hard to read. This adds a narrow one for small screens."
          problem={phone}
          isDisabled={phone !== undefined}
          isOn={output.phone}
          onChange={(isOn) => change({ output: { ...output, phone: isOn } })}
        />
      </FoldingSection>

      <FoldingSection
        title="Contributions"
        hint="The graph, the total and the streaks"
        toggle={toggle("contributions")}
      >
        {contributions !== false && (
          <>
            <Choice
              label="Period"
              options={[
                { value: "30d", label: "30 days" },
                { value: "6m", label: "26 weeks" },
                { value: "12m", label: "1 year" },
                { value: "all", label: "All time" },
              ]}
              value={contributions.period}
              onChange={(period) => change({ contributions: { ...contributions, period } })}
            />
            <div>
              <p className="mb-1.5">Show</p>
              <OrderList
                label="What the section shows. The ticked ones are on the board, in this order"
                all={CONTRIBUTION_ITEMS}
                items={contributions.show}
                labels={SHOW_LABELS}
                toggle={toggleContribution}
                onChange={(show) => change({ contributions: { ...contributions, show } })}
              />
            </div>
          </>
        )}
      </FoldingSection>

      <FoldingSection
        title="Metrics"
        hint="Stars, commits, followers and more"
        toggle={toggle("metrics")}
      >
        {metrics !== false && (
          <OrderList
            label="Metrics. The ticked ones are on the board, in this order"
            all={METRICS}
            items={metrics}
            labels={METRIC_LABELS}
            toggle={toggleMetric}
            onChange={(next) => change({ metrics: next })}
          />
        )}
      </FoldingSection>

      <FoldingSection
        title="Languages"
        hint="How many to name, and which to leave out"
        toggle={toggle("languages")}
      >
        {languages !== false && (
          <>
            <NumberField
              label="How many to name"
              min={LANGUAGE_LIMIT.min}
              max={LANGUAGE_LIMIT.max}
              value={languages.limit}
              onChange={(limit) => change({ languages: { ...languages, limit } })}
            />
            <Switch
              label="Percentages"
              isOn={languages.percentages}
              onChange={(percentages) => change({ languages: { ...languages, percentages } })}
            />
            <TextField
              label="Leave out languages"
              placeholder="HTML, CSS"
              hint="Separate them with commas."
              value={joinList(languages.exclude)}
              check={(text) => check({ languages: { ...languages, exclude: splitList(text) } })}
              tidy={(text) => joinList(splitList(text))}
              onChange={(text) => change({ languages: { ...languages, exclude: splitList(text) } })}
            />
          </>
        )}
      </FoldingSection>

      <FoldingSection
        title="Look"
        hint="Theme, icons, font, frame, corners and colours"
        notice={<ContrastWarnings config={config} />}
      >
        <Choice
          label="Theme"
          options={THEMES.map((name) => ({
            value: name,
            label: THEME_COLORS[name].label,
            swatches: MODES.flatMap((mode) => {
              const { background, accent } = THEME_COLORS[name][mode];
              return [background, accent];
            }),
          }))}
          value={theme.name}
          onChange={(name) => change({ theme: { ...theme, name } })}
        />
        <Choice
          label="Icons"
          options={[
            { value: true, label: "All" },
            { value: "sections", label: "Titles" },
            { value: "metrics", label: "Metrics" },
            { value: false, label: "None" },
          ]}
          value={config.icons}
          onChange={(icons) => change({ icons })}
        />
        <Choice
          label="Font"
          options={[
            { value: "system", label: "System" },
            { value: "mono", label: "Monospace" },
          ]}
          value={theme.font}
          onChange={(font) => change({ theme: { ...theme, font } })}
        />
        <Switch
          label="Frame"
          hint="A box around the whole board. GitHub already draws one around your README."
          isOn={theme.frame}
          onChange={(frame) => change({ theme: { ...theme, frame } })}
        />
        <NumberField
          label="Round corners"
          unit="px"
          min={RADIUS.min}
          max={RADIUS.max}
          value={theme.radius}
          onChange={(radius) => change({ theme: { ...theme, radius } })}
        />
        <details>
          <summary className="font-medium text-brand">Change colours</summary>
          <div className="mt-3">
            <ColorFields config={config} onChange={change} />
          </div>
        </details>
      </FoldingSection>

      <FoldingSection
        title="Repos and files"
        hint="Repos that don't count, and where the boards go"
      >
        <TextField
          label="Leave out repos"
          placeholder="dotfiles, homework"
          hint="Their stars and languages don't count. Separate them with commas."
          value={joinList(config.exclude_repositories)}
          check={(text) => check({ exclude_repositories: splitList(text) })}
          tidy={(text) => joinList(splitList(text))}
          onChange={(text) => change({ exclude_repositories: splitList(text) })}
        />
        {MODES.map((mode) => (
          <TextField
            key={mode}
            label={mode === "dark" ? "Dark board" : "Light board"}
            isCode
            value={output[mode]}
            check={(path) => check({ output: { ...output, [mode]: path } })}
            tidy={(path) => tidyPath(config, mode, path)}
            onChange={(path) => change({ output: { ...output, [mode]: path } })}
          />
        ))}
      </FoldingSection>
    </>
  );
}

/** "Custom" isn't a preset, only the name for a changed one. */
function PresetPicker({
  state,
  dispatch,
}: {
  state: EditorState;
  dispatch: (action: EditorAction) => void;
}) {
  const { config, replaced, isBorrowed } = state;
  const picker = useRef<HTMLDivElement>(null);
  const label = PRESET_OPTIONS.find(({ value }) => value === config.preset)?.label;

  /** These buttons go away when used, so the focus moves to the preset. */
  const dispatchAndFocus = (action: EditorAction) => {
    flushSync(() => dispatch(action));
    picker.current?.querySelector<HTMLInputElement>("input:checked")?.focus();
  };

  return (
    <div ref={picker}>
      <Choice
        label="Preset"
        isLabelHidden
        columns="two"
        options={PRESET_OPTIONS}
        value={config.preset}
        onChange={(name) => dispatch({ type: "preset", name })}
      />
      <Status className="space-y-1.5 text-xs text-soft not-empty:mt-3">
        {isBorrowed && <p>This board came with a link. It's saved once you change something.</p>}
        {isCustom(config) && (
          <p>
            <strong className="font-semibold text-ink">Custom</strong>, based on {label}.{" "}
            <Button
              look="quiet"
              onClick={() => dispatchAndFocus({ type: "preset", name: config.preset })}
            >
              Back to {label}
            </Button>
          </p>
        )}
        {replaced.length > 0 && (
          <p>
            Your board from before is still here.{" "}
            <Button look="quiet" onClick={() => dispatchAndFocus({ type: "undo" })}>
              Bring it back
            </Button>
          </p>
        )}
      </Status>
    </div>
  );
}
