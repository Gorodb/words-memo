import { create } from 'zustand';
import {
  deleteSetting,
  readSettings,
  writeSetting,
} from '../../db/repositories/settings';
import type { ID } from '../../domain/types';
import {
  DEFAULT_ACTIVE_HOURS,
  REMINDER_INTERVALS,
  type ActiveHours,
  type ReminderInterval,
} from './plan';

/** Device settings, not synced: reminders belong to this phone. */
const KEYS = {
  setId: 'reminders.setId',
  interval: 'reminders.interval',
  start: 'reminders.start',
  end: 'reminders.end',
};

interface ReminderState {
  /** The set whose starred words are sent; null = reminders off. */
  setId: ID | null;
  interval: ReminderInterval;
  hours: ActiveHours;
  /** Turns reminders on for one set (replacing another one). */
  enable: (setId: ID, interval: ReminderInterval) => void;
  disable: () => void;
  setHours: (hours: ActiveHours) => void;
}

export const useReminderStore = create<ReminderState>(set => ({
  setId: null,
  interval: 15,
  hours: DEFAULT_ACTIVE_HOURS,
  enable: (setId, interval) => {
    writeSetting(KEYS.setId, setId);
    writeSetting(KEYS.interval, String(interval));
    set({ setId, interval });
  },
  disable: () => {
    deleteSetting(KEYS.setId);
    set({ setId: null });
  },
  setHours: hours => {
    writeSetting(KEYS.start, String(hours.start));
    writeSetting(KEYS.end, String(hours.end));
    set({ hours });
  },
}));

function minuteSetting(value: string | undefined, fallback: number): number {
  const minute = Number(value);
  return value !== undefined &&
    Number.isInteger(minute) &&
    minute >= 0 &&
    minute < 24 * 60
    ? minute
    : fallback;
}

/** Loads the saved reminder settings into the store. */
export function hydrateReminders(): void {
  const saved = readSettings();
  const interval = REMINDER_INTERVALS.find(
    i => String(i) === saved[KEYS.interval],
  );
  useReminderStore.setState({
    setId: saved[KEYS.setId] ?? null,
    ...(interval && { interval }),
    hours: {
      start: minuteSetting(saved[KEYS.start], DEFAULT_ACTIVE_HOURS.start),
      end: minuteSetting(saved[KEYS.end], DEFAULT_ACTIVE_HOURS.end),
    },
  });
}
