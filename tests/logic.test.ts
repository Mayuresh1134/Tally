import { describe, expect, it } from 'vitest';
import {
  addDays,
  daysBetween,
  durationBetween,
  fmtMinutes,
  isISODate,
  isoWeekNumber,
  monthGrid,
  startOfWeek,
} from '../src/lib/dates';
import { emptyData, normalizeData, parseBackup, serialize, DataError } from '../src/lib/data';
import { funnel, onTrackStreak, openDeadlines, paceSoFar, scaledTarget, verdict, weekSummary } from '../src/lib/stats';
import { layoutDay } from '../src/pages/CalendarPage';
import type { AppData, Application, Session } from '../src/types';

const WEEK = '2026-11-16'; // a Monday

function data(): AppData {
  const d = emptyData();
  d.categories = [
    { id: 'job', name: 'Job search', color: '#c00', weeklyTargetMin: 420 },
    { id: 'ger', name: 'German', color: '#0cc', weeklyTargetMin: 210 },
  ];
  return d;
}

let n = 0;
const sess = (categoryId: string, date: string, minutes: number, extra: Partial<Session> = {}): Session => ({
  id: `s${n++}`,
  categoryId,
  date,
  minutes,
  ...extra,
});

const app = (over: Partial<Application> = {}): Application => ({
  id: `a${n++}`,
  company: 'Acme',
  role: 'Dev',
  status: 'applied',
  workMode: '',
  deadlines: [],
  history: [],
  createdAt: 0,
  updatedAt: 0,
  ...over,
});

describe('dates', () => {
  it('finds the week start for Monday and Sunday weeks', () => {
    expect(startOfWeek('2026-11-18', 1)).toBe('2026-11-16');
    expect(startOfWeek('2026-11-16', 1)).toBe('2026-11-16');
    expect(startOfWeek('2026-11-22', 1)).toBe('2026-11-16'); // Sunday belongs to the Monday week
    expect(startOfWeek('2026-11-22', 0)).toBe('2026-11-22');
    expect(startOfWeek('2026-11-18', 0)).toBe('2026-11-15');
  });

  it('adds days across month, year and daylight-saving boundaries', () => {
    expect(addDays('2026-10-24', 1)).toBe('2026-10-25');
    expect(addDays('2026-10-25', 1)).toBe('2026-10-26'); // DST ends in Europe
    expect(addDays('2026-03-28', 2)).toBe('2026-03-30'); // DST starts
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(daysBetween('2026-03-28', '2026-03-30')).toBe(2);
    expect(daysBetween('2026-11-20', '2026-11-18')).toBe(-2);
  });

  it('checks dates and builds whole-week month grids', () => {
    expect(isISODate('2026-02-30')).toBe(false);
    expect(isISODate('2026-02-28')).toBe(true);
    const nov = monthGrid(2026, 10, 1);
    expect(nov.length % 7).toBe(0);
    expect(nov[0]).toBe('2026-10-26');
    expect(nov.at(-1)).toBe('2026-12-06');
  });

  it('measures durations, including past midnight', () => {
    expect(durationBetween('09:00', '10:30')).toBe(90);
    expect(durationBetween('23:30', '00:15')).toBe(45);
    expect(fmtMinutes(45)).toBe('45m');
    expect(fmtMinutes(120)).toBe('2h');
    expect(fmtMinutes(135)).toBe('2h 15m');
  });

  it('numbers ISO weeks', () => {
    expect(isoWeekNumber('2026-11-18')).toBe(47);
    expect(isoWeekNumber('2027-01-01')).toBe(53);
  });
});

describe('weekly summary', () => {
  it('scores each category only up to its own goal', () => {
    const d = data();
    d.sessions = [sess('job', '2026-11-16', 840), sess('ger', '2026-11-17', 105)];
    const s = weekSummary(d, WEEK);
    expect(s.targetMin).toBe(630);
    expect(s.totalMin).toBe(945);
    // job is capped at 420, german contributes 105: (420 + 105) / 630
    expect(s.hitRate).toBeCloseTo(525 / 630);
    expect(s.categoriesMet).toBe(1);
    expect(verdict(s.hitRate, s.targetMin).label).toBe('Strong week');
  });

  it('lowers the goal for days off and ignores sessions outside the week', () => {
    const d = data();
    d.offDays = ['2026-11-21', '2026-11-22'];
    d.sessions = [sess('job', '2026-11-15', 600), sess('job', '2026-11-23', 600)];
    const s = weekSummary(d, WEEK);
    expect(s.workDays).toBe(5);
    expect(s.categories[0].targetMin).toBe(scaledTarget(420, 5));
    expect(s.categories[0].targetMin).toBe(300);
    expect(s.totalMin).toBe(0);
    expect(verdict(s.hitRate, s.targetMin).label).toBe('Off track');
  });

  it('counts days worked, on-track days, session stats and weighted focus', () => {
    const d = data();
    // daily goal = 630 / 7 = 90 min
    d.sessions = [
      sess('job', '2026-11-16', 60, { focus: 5 }),
      sess('ger', '2026-11-16', 30, { focus: 2 }),
      sess('job', '2026-11-17', 45),
    ];
    const s = weekSummary(d, WEEK);
    expect(s.daysWorked).toBe(2);
    expect(s.onTrackDays).toBe(1);
    expect(s.sessionCount).toBe(3);
    expect(s.longestSessionMin).toBe(60);
    expect(s.avgFocus).toBeCloseTo((5 * 60 + 2 * 30) / 90);
  });

  it('keeps a streak through days off and breaks it on a missed day', () => {
    const d = data();
    d.offDays = ['2026-11-15'];
    d.sessions = [
      sess('job', '2026-11-13', 100),
      sess('job', '2026-11-14', 100),
      // 15th is off
      sess('job', '2026-11-16', 100),
      sess('job', '2026-11-17', 100),
      // 18th (today) has nothing yet: does not break the streak
    ];
    const wsFor = (x: string) => startOfWeek(x, 1);
    expect(onTrackStreak(d, '2026-11-18', wsFor)).toBe(4);
    d.sessions = d.sessions.filter((s) => s.date !== '2026-11-14');
    expect(onTrackStreak(d, '2026-11-18', wsFor)).toBe(2);
  });

  it('judges a week in progress against its pace so far', () => {
    const d = data(); // 630 min over 7 days = 90 a day
    d.sessions = [sess('job', '2026-11-16', 90), sess('ger', '2026-11-17', 90)];
    const s = weekSummary(d, WEEK);
    // Wednesday 08:00: two full days elapsed, so 180 expected and 180 done
    expect(paceSoFar(s, '2026-11-18', 8 * 60)).toEqual({ expectedMin: 180, ratio: 1 });
    // Wednesday 22:00: three days elapsed
    expect(paceSoFar(s, '2026-11-18', 22 * 60).ratio).toBeCloseTo(180 / 270);
  });

  it('counts applications sent in the week against a goal scaled for days off', () => {
    const d = data();
    d.settings.applicationsPerWeek = 7;
    d.offDays = ['2026-11-22'];
    d.applications = [app({ appliedOn: '2026-11-17' }), app({ appliedOn: '2026-11-10' })];
    const s = weekSummary(d, WEEK);
    expect(s.applicationsSent).toBe(1);
    expect(s.applicationsGoal).toBe(6);
  });
});

describe('applications', () => {
  it('builds the funnel from the furthest stage ever reached', () => {
    const apps = [
      app({ status: 'wishlist' }),
      app({ status: 'applied' }),
      app({ status: 'rejected', history: [{ status: 'applied', date: WEEK }, { status: 'interview', date: WEEK }, { status: 'rejected', date: WEEK }] }),
      app({ status: 'offer' }),
    ];
    const f = funnel(apps);
    expect(f).toMatchObject({ applied: 3, screening: 2, interview: 2, offer: 1, active: 2, closed: 1 });
  });

  it('lists open deadlines soonest first, skipping done items and closed applications', () => {
    const apps = [
      app({ company: 'Late', deadlines: [{ id: 'd1', kind: 'followup', date: '2026-11-15', done: false }] }),
      app({ company: 'Done', deadlines: [{ id: 'd2', kind: 'interview', date: '2026-11-19', done: true }] }),
      app({ company: 'Closed', status: 'rejected', deadlines: [{ id: 'd3', kind: 'interview', date: '2026-11-19', done: false }] }),
      app({ company: 'Soon', deadlines: [{ id: 'd4', kind: 'assessment', date: '2026-11-20', done: false }] }),
    ];
    const due = openDeadlines(apps, '2026-11-18');
    expect(due.map((x) => [x.app.company, x.daysLeft])).toEqual([
      ['Late', -3],
      ['Soon', 2],
    ]);
  });
});

describe('calendar layout', () => {
  it('puts overlapping sessions side by side', () => {
    const placed = layoutDay([
      sess('job', WEEK, 120, { start: '09:00' }),
      sess('ger', WEEK, 60, { start: '10:00' }),
      sess('ger', WEEK, 60, { start: '13:00' }),
      sess('ger', WEEK, 30), // untimed: not placed
    ]);
    expect(placed).toHaveLength(3);
    const [a, b, c] = placed;
    expect([a.col, a.cols, b.col, b.cols]).toEqual([0, 2, 1, 2]);
    expect([c.col, c.cols]).toEqual([0, 1]);
  });
});

describe('backup files', () => {
  it('round-trips through JSON', () => {
    const d = data();
    d.sessions = [sess('job', WEEK, 60, { start: '09:00', end: '10:00', focus: 4 })];
    d.applications = [app({ deadlines: [{ id: 'x', kind: 'interview', date: WEEK, time: '14:00', done: false }] })];
    d.reviews[WEEK] = 'Good week';
    expect(JSON.parse(serialize(parseBackup(serialize(d))))).toEqual(JSON.parse(serialize(d)));
  });

  it('rejects files that are not Tally backups', () => {
    expect(() => parseBackup('not json')).toThrow(DataError);
    expect(() => parseBackup('{"foo":1}')).toThrow(DataError);
    expect(() => parseBackup(JSON.stringify({ ...emptyData(), version: 9 }))).toThrow(/newer version/);
  });

  it('drops broken entries instead of failing', () => {
    const d = data() as any;
    d.sessions = [sess('job', WEEK, 60), sess('missing-category', WEEK, 60), { id: 'bad', categoryId: 'job', date: '2026-13-01', minutes: 5 }];
    d.applications = [{ id: 'a', company: 'X', status: 'nonsense', deadlines: [{ kind: 'weird', date: WEEK }] }];
    const out = normalizeData(d);
    expect(out.sessions).toHaveLength(1);
    expect(out.applications[0].status).toBe('wishlist');
    expect(out.applications[0].deadlines[0].kind).toBe('other');
    expect(out.applications[0].history).toEqual([]);
  });
});
