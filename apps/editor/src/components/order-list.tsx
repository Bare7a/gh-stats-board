import { type DragEvent, useRef, useState } from "react";
import { flushSync } from "react-dom";

import { moveItem } from "../state";

/** A sortable list. With `toggle`, items can be ticked too, and keep their focus. */
export function OrderList<T extends string>({
  label,
  items,
  all = items,
  labels,
  toggle,
  onChange,
}: {
  label: string;
  items: readonly T[];
  /** With the ones that aren't ticked. */
  all?: readonly T[];
  labels: Readonly<Record<T, string>>;
  /** The list with the item added or removed. */
  toggle?: (items: readonly T[], item: T, isShown: boolean) => T[];
  onChange: (items: T[]) => void;
}) {
  const [dragged, setDragged] = useState<T>();
  const [announcement, setAnnouncement] = useState("");
  /** For a drag that's called off. */
  const beforeDrag = useRef(items);

  /** Drops have to be allowed at every step. Drags from elsewhere aren't. */
  const accept = (event: DragEvent) => {
    if (dragged !== undefined) event.preventDefault();
  };

  const move = (item: T, to: number) => {
    const moved = moveItem(items, item, to);
    onChange(moved);
    setAnnouncement(`${labels[item]} is now number ${moved.indexOf(item) + 1} of ${moved.length}`);
  };

  const tick = (item: T, next: T[]) => {
    onChange(next);
    const place = next.indexOf(item) + 1;
    setAnnouncement(
      place > 0
        ? `${labels[item]} added as number ${place}`
        : `${labels[item]} taken off the board`,
    );
  };

  return (
    <div>
      <ul
        aria-label={label}
        // The whole list, so a drop between two items counts.
        onDragEnter={accept}
        onDragOver={accept}
        onDrop={accept}
        className="space-y-1"
      >
        {[...items, ...all.filter((item) => !items.includes(item))].map((item, index) => {
          const isOrdered = index < items.length;
          const frame = !isOrdered
            ? "border-transparent text-soft"
            : dragged === item
              ? "border-brand bg-field opacity-60"
              : "border-line bg-field";
          return (
            <li
              key={item}
              draggable={isOrdered}
              onDragStart={(event) => {
                event.dataTransfer.effectAllowed = "move";
                event.dataTransfer.setData("text/plain", labels[item]);
                beforeDrag.current = items;
                setDragged(item);
              }}
              onDragEnter={() => {
                if (dragged !== undefined && dragged !== item && isOrdered) move(dragged, index);
              }}
              onDragEnd={(event) => {
                setDragged(undefined);
                const isDropped = event.dataTransfer.dropEffect !== "none";
                if (isDropped || items === beforeDrag.current) return;
                onChange([...beforeDrag.current]);
                setAnnouncement(`${labels[item]} is back where it was`);
              }}
              className={`flex min-h-9.5 items-center gap-2 rounded-md border py-1 pr-1 pl-2.5 ${frame}`}
            >
              {toggle === undefined ? (
                <span className="min-w-0 flex-1 truncate">{labels[item]}</span>
              ) : (
                <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 has-disabled:cursor-not-allowed">
                  <input
                    type="checkbox"
                    checked={isOrdered}
                    // The last one stays.
                    disabled={isOrdered && items.length === 1}
                    onChange={({ target }) =>
                      keepInView(target, () => tick(item, toggle(items, item, target.checked)))
                    }
                    className="size-4 shrink-0 accent-brand"
                  />
                  <span className="truncate">{labels[item]}</span>
                </label>
              )}
              {isOrdered && (
                <>
                  <MoveButton
                    label={`Move ${labels[item]} up`}
                    arrow="↑"
                    isAtEnd={index === 0}
                    onClick={() => move(item, index - 1)}
                  />
                  <MoveButton
                    label={`Move ${labels[item]} down`}
                    arrow="↓"
                    isAtEnd={index === items.length - 1}
                    onClick={() => move(item, index + 1)}
                  />
                </>
              )}
            </li>
          );
        })}
      </ul>
      <p aria-live="polite" className="sr-only">
        {announcement}
      </p>
    </div>
  );
}

/** A control moves along with its item, and could leave the screen. */
function keepInView(control: Element, change: () => void): void {
  flushSync(change);
  control.scrollIntoView({ block: "nearest" });
}

/** Focusable at the ends too, so the keyboard keeps its place. */
function MoveButton({
  label,
  arrow,
  isAtEnd,
  onClick,
}: {
  label: string;
  arrow: string;
  isAtEnd: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-disabled={isAtEnd}
      onClick={(event) => !isAtEnd && keepInView(event.currentTarget, onClick)}
      className="size-7 shrink-0 rounded text-soft hover:bg-brand-soft hover:text-ink aria-disabled:cursor-not-allowed aria-disabled:opacity-40"
    >
      <span aria-hidden>{arrow}</span>
    </button>
  );
}
