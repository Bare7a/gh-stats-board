import { type Config, SECTION_LABELS, type SectionName } from "@gh-stats-board/core";

import { orderSections } from "../state";
import { OrderList } from "./order-list";

/** Only lists shown sections. Moving a hidden one would change nothing. */
export function SectionOrder({
  config,
  onChange,
}: {
  config: Config;
  onChange: (order: SectionName[]) => void;
}) {
  const shown = config.order.filter((name) => config[name] !== false);
  if (shown.length < 2) return null;
  // Only then can something come between them.
  const canShareRow = config.layout === "default" && shown.length === 3;
  return (
    <div>
      <p className="mb-1.5">Order</p>
      <OrderList
        label="Sections, in the order they have on the board"
        items={shown}
        labels={SECTION_LABELS}
        onChange={(next) => onChange(orderSections(config.order, next))}
      />
      {canShareRow && (
        <p className="mt-1.5 text-xs text-soft">
          Contributions and metrics share a row when they're next to each other and both fit.
        </p>
      )}
    </div>
  );
}
