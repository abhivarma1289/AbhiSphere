import {
  nextDebtRemind,
  nextExpiryRemind,
  nextTaskRemind,
} from './next-remind';

const at = (s: string) => new Date(`2026-12-20T${s}:00+05:30`);
const due = at('18:00');

describe('nextTaskRemind', () => {
  it('default = at the due time only', () => {
    expect(nextTaskRemind({ dueAt: due }, at('10:00'))).toEqual(due);
    expect(nextTaskRemind({ dueAt: due }, at('18:00'))).toBeUndefined();
  });

  it('before + at due, in order', () => {
    const task = {
      dueAt: due,
      remind: { atDue: true, before: [60, 1440], custom: [] },
    };
    expect(nextTaskRemind(task, new Date('2026-12-18T00:00:00+05:30'))).toEqual(
      new Date('2026-12-19T18:00:00+05:30'),
    ); // 1 day before
    expect(nextTaskRemind(task, at('12:00'))).toEqual(at('17:00')); // 1 h before
    expect(nextTaskRemind(task, at('17:00'))).toEqual(due);
  });

  it('repeat every hour until done — keeps going after the due time', () => {
    const task = {
      dueAt: due,
      remind: {
        atDue: true,
        before: [],
        everyMin: 60,
        until: 'done' as const,
        custom: [],
      },
    };
    expect(nextTaskRemind(task, at('18:00'))).toEqual(at('19:00'));
    expect(nextTaskRemind(task, at('20:30'))).toEqual(at('21:00'));
  });

  it('repeats wait until 7 AM at night (10 PM – 7 AM)', () => {
    const task = {
      dueAt: due,
      remind: {
        atDue: true,
        before: [],
        everyMin: 60,
        until: 'done' as const,
        custom: [],
      },
    };
    expect(nextTaskRemind(task, at('21:30'))).toEqual(
      new Date('2026-12-21T07:00:00+05:30'),
    );
    expect(nextTaskRemind(task, new Date('2026-12-21T03:10:00+05:30'))).toEqual(
      new Date('2026-12-21T07:00:00+05:30'),
    );
  });

  it('repeat every hour until the due time — stops at due', () => {
    const task = {
      dueAt: due,
      remind: {
        atDue: false,
        before: [],
        everyMin: 60,
        until: 'due' as const,
        custom: [],
      },
    };
    expect(nextTaskRemind(task, at('15:30'))).toEqual(at('16:00'));
    expect(nextTaskRemind(task, at('17:00'))).toEqual(at('18:00'));
    expect(nextTaskRemind(task, at('18:00'))).toBeUndefined();
  });

  it('no due date + repeat → from when it was created', () => {
    const task = {
      createdAt: at('09:00'),
      remind: {
        atDue: true,
        before: [],
        everyMin: 120,
        until: 'done' as const,
        custom: [],
      },
    };
    expect(nextTaskRemind(task, at('10:00'))).toEqual(at('11:00'));
  });

  it('custom times and snooze', () => {
    const task = {
      dueAt: due,
      remind: { atDue: true, before: [], custom: [at('08:30')] },
      snoozeUntil: at('11:15'),
    };
    expect(nextTaskRemind(task, at('08:00'))).toEqual(at('08:30'));
    expect(nextTaskRemind(task, at('09:00'))).toEqual(at('11:15'));
  });
});

describe('nextDebtRemind', () => {
  it('day before → on the day → 3 and 7 days late', () => {
    const d = { dueAt: at('09:00') };
    expect(nextDebtRemind(d, new Date('2026-12-01T00:00:00+05:30'))).toEqual(
      new Date('2026-12-19T09:00:00+05:30'),
    );
    expect(nextDebtRemind(d, at('08:00'))).toEqual(at('09:00'));
    expect(nextDebtRemind(d, at('09:00'))).toEqual(
      new Date('2026-12-23T09:00:00+05:30'),
    );
    expect(
      nextDebtRemind(d, new Date('2026-12-28T00:00:00+05:30')),
    ).toBeUndefined();
  });
});

describe('nextExpiryRemind', () => {
  it('30 → 7 → 1 day before → on the day → done', () => {
    const exp = new Date('2027-03-31T09:00:00+05:30');
    expect(
      nextExpiryRemind(exp, new Date('2027-01-01T00:00:00+05:30')),
    ).toEqual(new Date('2027-03-01T09:00:00+05:30'));
    expect(
      nextExpiryRemind(exp, new Date('2027-03-01T09:00:00+05:30')),
    ).toEqual(new Date('2027-03-24T09:00:00+05:30'));
    expect(
      nextExpiryRemind(exp, new Date('2027-03-30T10:00:00+05:30')),
    ).toEqual(exp);
    expect(nextExpiryRemind(exp, exp)).toBeUndefined();
  });
});
