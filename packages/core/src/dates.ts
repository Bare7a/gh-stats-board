// Dates are YYYY-MM-DD and counted in whole days, so time zones can't interfere.

/** Since 1 January 1970. */
export type DayNumber = number;

const MS_PER_DAY = 86_400_000;

export const MONTH_NAMES = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

export interface DateParts {
  year: number;
  /** 1 to 12. */
  month: number;
  day: number;
}

export function dateParts(date: string): DateParts {
  return {
    year: Number(date.slice(0, 4)),
    month: Number(date.slice(5, 7)),
    day: Number(date.slice(8, 10)),
  };
}

export function toDayNumber(date: string): DayNumber {
  const { year, month, day } = dateParts(date);
  return Date.UTC(year, month - 1, day) / MS_PER_DAY;
}

export function fromDayNumber(day: DayNumber): string {
  return new Date(day * MS_PER_DAY).toISOString().slice(0, 10);
}

/** 0 for Sunday to 6 for Saturday. */
export function weekday(day: DayNumber): number {
  // 1 January 1970 was a Thursday.
  return (((day + 4) % 7) + 7) % 7;
}

/** A real day, so not 2026-02-30. */
export function isDate(text: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(text) && fromDayNumber(toDayNumber(text)) === text;
}

/** 29 February turns a year older on 1 March. */
export function fullYears(from: string, to: string): number {
  const start = dateParts(from);
  const end = dateParts(to);
  const hadAnniversary =
    end.month > start.month || (end.month === start.month && end.day >= start.day);
  return Math.max(0, end.year - start.year - (hadAnniversary ? 0 : 1));
}
