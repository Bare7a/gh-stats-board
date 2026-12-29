/** 0 is an empty day, 1 to 4 go from quiet to busy. */
export type Shade = 0 | 1 | 2 | 3 | 4;

/** Four equal groups by count. A count that spans several takes the middle one. */
export function shadeDays(counts: readonly number[]): Shade[] {
  const active = counts.filter((count) => count > 0).sort((a, b) => a - b);
  const shades = new Map<number, Shade>();
  let start = 0;
  while (start < active.length) {
    const count = active[start] as number;
    let end = start;
    while (end < active.length && active[end] === count) end += 1;
    const middle = (start + end) / 2 / active.length;
    shades.set(count, Math.min(4, Math.floor(middle * 4) + 1) as Shade);
    start = end;
  }
  return counts.map((count) => shades.get(count) ?? 0);
}
