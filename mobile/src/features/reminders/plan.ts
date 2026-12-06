import type { ID } from '../../domain/types';

export const REMINDER_INTERVALS = [15, 30] as const;
export type ReminderInterval = (typeof REMINDER_INTERVALS)[number];

/** Active hours as minutes since local midnight, both ends included. */
export interface ActiveHours {
  start: number;
  end: number;
}

export const DEFAULT_ACTIVE_HOURS: ActiveHours = {
  start: 9 * 60,
  end: 22 * 60,
};

/**
 * Pending reminders scheduled ahead. iOS keeps at most 64 pending local
 * notifications, Android at most 500 alarms per app.
 */
export const MAX_REMINDERS = 60;

export interface PlannedReminder {
  /** Local time in ms. */
  at: number;
  wordId: ID;
}

const MINUTE = 60_000;

function minuteOfDay(time: number): number {
  const date = new Date(time);
  return date.getHours() * 60 + date.getMinutes();
}

/** An end before the start wraps past midnight; start = end is all day. */
export function isActive(minute: number, { start, end }: ActiveHours): boolean {
  if (start === end) {
    return true;
  }
  return start < end
    ? minute >= start && minute <= end
    : minute >= start || minute <= end;
}

/** The next local time after `time` whose clock shows `minute`. */
function nextAt(time: number, minute: number): number {
  const date = new Date(time);
  date.setHours(Math.floor(minute / 60), minute % 60, 0, 0);
  if (date.getTime() <= time) {
    date.setDate(date.getDate() + 1);
  }
  return date.getTime();
}

function shuffled<T>(items: T[], random: () => number): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

/**
 * Words in shuffled rounds (each word once per round), never the same word
 * twice in a row across rounds.
 */
function wordSequence(
  wordIds: ID[],
  count: number,
  random: () => number,
): ID[] {
  const result: ID[] = [];
  while (result.length < count) {
    const round = shuffled(wordIds, random);
    if (round.length > 1 && round[0] === result[result.length - 1]) {
      [round[0], round[round.length - 1]] = [round[round.length - 1], round[0]];
    }
    result.push(...round);
  }
  return result.slice(0, count);
}

/**
 * Reminder times every `interval` minutes from `now` within the active hours
 * (outside them the next one is at the start of the active hours), each with
 * a word. No words = no reminders.
 */
export function planReminders(options: {
  wordIds: ID[];
  interval: number;
  hours: ActiveHours;
  now: number;
  max?: number;
  random?: () => number;
}): PlannedReminder[] {
  const { wordIds, interval, hours, now } = options;
  const max = options.max ?? MAX_REMINDERS;
  if (wordIds.length === 0 || max <= 0) {
    return [];
  }
  const times: number[] = [];
  let at = now + interval * MINUTE;
  while (times.length < max) {
    if (!isActive(minuteOfDay(at), hours)) {
      at = nextAt(at, hours.start);
    }
    times.push(at);
    at += interval * MINUTE;
  }
  const words = wordSequence(
    wordIds,
    times.length,
    options.random ?? Math.random,
  );
  return times.map((time, i) => ({ at: time, wordId: words[i] }));
}

/** "09:00" for 540. */
export function formatMinute(minute: number): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(Math.floor(minute / 60))}:${pad(minute % 60)}`;
}

/** Minutes since midnight from "9:00", "09:30" or "21"; null when invalid. */
export function parseMinute(text: string): number | null {
  const match = /^(\d{1,2})(?:[:.](\d{2}))?$/.exec(text.trim());
  if (!match) {
    return null;
  }
  const hours = Number(match[1]);
  const minutes = Number(match[2] ?? 0);
  return hours < 24 && minutes < 60 ? hours * 60 + minutes : null;
}
