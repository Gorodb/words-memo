import {
  formatMinute,
  isActive,
  MAX_REMINDERS,
  parseMinute,
  planReminders,
} from '../src/features/reminders/plan';

const DAY_HOURS = { start: 9 * 60, end: 22 * 60 };
/** Local time on 2026-03-02 (a Monday). */
const at = (hours: number, minutes = 0, day = 2) =>
  new Date(2026, 2, day, hours, minutes).getTime();
const clock = (time: number) => {
  const date = new Date(time);
  return `${date.getDate()} ${formatMinute(
    date.getHours() * 60 + date.getMinutes(),
  )}`;
};

/** Deterministic Math.random stand-in. */
function seeded(seed: number) {
  let state = seed;
  return () => {
    state = (state * 1103515245 + 12345) % 2147483648;
    return state / 2147483648;
  };
}

describe('planReminders', () => {
  it('plans nothing without words', () => {
    expect(
      planReminders({
        wordIds: [],
        interval: 15,
        hours: DAY_HOURS,
        now: at(10),
      }),
    ).toEqual([]);
  });

  it('starts one interval after now and keeps the interval', () => {
    const plan = planReminders({
      wordIds: ['a'],
      interval: 15,
      hours: DAY_HOURS,
      now: at(10, 7),
      max: 3,
    });
    expect(plan.map(r => clock(r.at))).toEqual([
      '2 10:22',
      '2 10:37',
      '2 10:52',
    ]);
  });

  it('skips the night to the start of the active hours', () => {
    const plan = planReminders({
      wordIds: ['a'],
      interval: 30,
      hours: DAY_HOURS,
      now: at(21, 0),
      max: 4,
    });
    expect(plan.map(r => clock(r.at))).toEqual([
      '2 21:30',
      '2 22:00',
      '3 09:00',
      '3 09:30',
    ]);
  });

  it('waits for the start when planned before the active hours', () => {
    const plan = planReminders({
      wordIds: ['a'],
      interval: 15,
      hours: DAY_HOURS,
      now: at(6),
      max: 1,
    });
    expect(clock(plan[0].at)).toBe('2 09:00');
  });

  it('handles active hours past midnight', () => {
    const plan = planReminders({
      wordIds: ['a'],
      interval: 30,
      hours: { start: 20 * 60, end: 60 },
      now: at(0, 15),
      max: 3,
    });
    expect(plan.map(r => clock(r.at))).toEqual([
      '2 00:45',
      '2 20:00',
      '2 20:30',
    ]);
  });

  it('plans up to MAX_REMINDERS by default', () => {
    const plan = planReminders({
      wordIds: ['a', 'b'],
      interval: 15,
      hours: DAY_HOURS,
      now: at(10),
    });
    expect(plan).toHaveLength(MAX_REMINDERS);
  });

  it('shows every word once per round, never twice in a row', () => {
    const wordIds = ['a', 'b', 'c', 'd'];
    for (let seed = 1; seed <= 50; seed++) {
      const words = planReminders({
        wordIds,
        interval: 15,
        hours: DAY_HOURS,
        now: at(10),
        max: 40,
        random: seeded(seed),
      }).map(r => r.wordId);
      for (let round = 0; round < words.length; round += wordIds.length) {
        expect([...words.slice(round, round + wordIds.length)].sort()).toEqual(
          wordIds,
        );
      }
      words.slice(1).forEach((word, i) => expect(word).not.toBe(words[i]));
    }
  });
});

describe('active hours', () => {
  it('includes both ends', () => {
    expect(isActive(9 * 60, DAY_HOURS)).toBe(true);
    expect(isActive(22 * 60, DAY_HOURS)).toBe(true);
    expect(isActive(22 * 60 + 1, DAY_HOURS)).toBe(false);
    expect(isActive(8 * 60 + 59, DAY_HOURS)).toBe(false);
  });

  it('treats equal ends as all day', () => {
    expect(isActive(3 * 60, { start: 0, end: 0 })).toBe(true);
  });

  it('parses and formats times', () => {
    expect(parseMinute('9:05')).toBe(9 * 60 + 5);
    expect(parseMinute(' 21 ')).toBe(21 * 60);
    expect(parseMinute('22.30')).toBe(22 * 60 + 30);
    expect(parseMinute('24:00')).toBeNull();
    expect(parseMinute('9:60')).toBeNull();
    expect(parseMinute('nine')).toBeNull();
    expect(formatMinute(9 * 60 + 5)).toBe('09:05');
  });
});
