import type { AppData, Application, Category, Deadline, ISODate, Session, Status } from '../types';
import { addDays, daysBetween, inRange, today as todayFn, weekDays } from './dates';

export interface CategoryResult {
  category: Category;
  targetMin: number;
  actualMin: number;
  /** actual / target, 0 when there is no target. */
  ratio: number;
  met: boolean;
}

export interface DayResult {
  date: ISODate;
  off: boolean;
  totalMin: number;
  byCategory: Record<string, number>;
  onTrack: boolean;
}

export interface WeekSummary {
  weekStart: ISODate;
  days: DayResult[];
  workDays: number;
  categories: CategoryResult[];
  totalMin: number;
  targetMin: number;
  /** Share of the goal achieved, where extra time in one category cannot make up for another (0–1). */
  hitRate: number;
  categoriesMet: number;
  categoriesWithTarget: number;
  daysWorked: number;
  onTrackDays: number;
  sessionCount: number;
  avgSessionMin: number;
  longestSessionMin: number;
  /** Focus rating weighted by session length, or null when nothing was rated. */
  avgFocus: number | null;
  applicationsSent: number;
  applicationsGoal: number;
}

export function sessionsInRange(sessions: Session[], from: ISODate, to: ISODate): Session[] {
  return sessions.filter((s) => inRange(s.date, from, to));
}

/** The weekly goal scaled to the days actually available: each off day removes a seventh. */
export function scaledTarget(weeklyTargetMin: number, workDays: number): number {
  return Math.round((weeklyTargetMin * workDays) / 7);
}

export function verdict(hitRate: number, targetMin: number): { label: string; tone: 'great' | 'good' | 'mid' | 'low' | 'none' } {
  if (targetMin <= 0) return { label: 'No goal set', tone: 'none' };
  if (hitRate >= 0.999) return { label: 'Goal met', tone: 'great' };
  if (hitRate >= 0.8) return { label: 'Strong week', tone: 'good' };
  if (hitRate >= 0.5) return { label: 'Partly there', tone: 'mid' };
  return { label: 'Off track', tone: 'low' };
}

export function paceVerdict(ratio: number): { label: string; tone: 'great' | 'good' | 'mid' | 'low' } {
  if (ratio >= 0.999) return { label: 'On pace', tone: 'great' };
  if (ratio >= 0.8) return { label: 'Nearly on pace', tone: 'good' };
  if (ratio >= 0.5) return { label: 'Behind pace', tone: 'mid' };
  return { label: 'Well behind pace', tone: 'low' };
}

/**
 * For a week still in progress: how much of the goal you would have by now if you spread it evenly over
 * the working days. Days already over count fully; today counts by how much of 08:00–22:00 has passed.
 */
export function paceSoFar(s: WeekSummary, today: ISODate, minutesNow: number): { expectedMin: number; ratio: number } {
  if (s.workDays === 0 || s.targetMin === 0) return { expectedMin: 0, ratio: 0 };
  let elapsed = 0;
  for (const d of s.days) {
    if (d.off) continue;
    if (d.date < today) elapsed += 1;
    else if (d.date === today) elapsed += Math.max(0, Math.min(1, (minutesNow - 8 * 60) / (14 * 60)));
  }
  const expectedMin = (s.targetMin * elapsed) / s.workDays;
  const done = s.hitRate * s.targetMin;
  return { expectedMin, ratio: expectedMin > 0 ? done / expectedMin : 1 };
}

export function weekSummary(data: AppData, weekStart: ISODate): WeekSummary {
  const dates = weekDays(weekStart);
  const end = dates[6];
  const offSet = new Set(data.offDays);
  const workDays = dates.filter((d) => !offSet.has(d)).length;
  const sessions = sessionsInRange(data.sessions, weekStart, end);
  const active = data.categories.filter((c) => !c.archived || sessions.some((s) => s.categoryId === c.id));

  const categories: CategoryResult[] = active.map((category) => {
    const targetMin = category.archived ? 0 : scaledTarget(category.weeklyTargetMin, workDays);
    const actualMin = sessions.filter((s) => s.categoryId === category.id).reduce((a, s) => a + s.minutes, 0);
    return {
      category,
      targetMin,
      actualMin,
      ratio: targetMin > 0 ? actualMin / targetMin : 0,
      met: targetMin > 0 && actualMin >= targetMin,
    };
  });

  const targetMin = categories.reduce((a, c) => a + c.targetMin, 0);
  const totalMin = sessions.reduce((a, s) => a + s.minutes, 0);
  const capped = categories.reduce((a, c) => a + Math.min(c.actualMin, c.targetMin), 0);
  const dailyGoal = workDays > 0 ? targetMin / workDays : 0;

  const days: DayResult[] = dates.map((date) => {
    const daySessions = sessions.filter((s) => s.date === date);
    const byCategory: Record<string, number> = {};
    for (const s of daySessions) byCategory[s.categoryId] = (byCategory[s.categoryId] ?? 0) + s.minutes;
    const totalMinDay = daySessions.reduce((a, s) => a + s.minutes, 0);
    const off = offSet.has(date);
    return { date, off, totalMin: totalMinDay, byCategory, onTrack: !off && dailyGoal > 0 && totalMinDay >= dailyGoal };
  });

  let weighted = 0;
  let weightedMin = 0;
  for (const s of sessions) {
    if (s.focus) {
      weighted += s.focus * s.minutes;
      weightedMin += s.minutes;
    }
  }

  const withTarget = categories.filter((c) => c.targetMin > 0);
  const applicationsGoal = Math.round((data.settings.applicationsPerWeek * workDays) / 7);

  return {
    weekStart,
    days,
    workDays,
    categories,
    totalMin,
    targetMin,
    hitRate: targetMin > 0 ? capped / targetMin : 0,
    categoriesMet: withTarget.filter((c) => c.met).length,
    categoriesWithTarget: withTarget.length,
    daysWorked: days.filter((d) => d.totalMin > 0).length,
    onTrackDays: days.filter((d) => d.onTrack).length,
    sessionCount: sessions.length,
    avgSessionMin: sessions.length ? totalMin / sessions.length : 0,
    longestSessionMin: sessions.reduce((a, s) => Math.max(a, s.minutes), 0),
    avgFocus: weightedMin > 0 ? weighted / weightedMin : null,
    applicationsSent: data.applications.filter((a) => a.appliedOn && inRange(a.appliedOn, weekStart, end)).length,
    applicationsGoal,
  };
}

/**
 * Consecutive days, counting back from today, that reached the daily share of the week's goal.
 * Off days are skipped, so rest never breaks the streak. Today only counts once it is on track.
 */
export function onTrackStreak(data: AppData, today: ISODate = todayFn(), weekStartFor: (d: ISODate) => ISODate): number {
  const cache = new Map<ISODate, WeekSummary>();
  const dayResult = (d: ISODate) => {
    const ws = weekStartFor(d);
    if (!cache.has(ws)) cache.set(ws, weekSummary(data, ws));
    return cache.get(ws)!.days.find((x) => x.date === d)!;
  };
  let streak = 0;
  let d = today;
  const first = dayResult(d);
  if (!first.onTrack) d = addDays(d, -1);
  for (let i = 0; i < 400; i++, d = addDays(d, -1)) {
    const r = dayResult(d);
    if (r.off) continue;
    if (!r.onTrack) break;
    streak++;
  }
  return streak;
}

// ---------- Applications ----------

export const STAGE_ORDER: Partial<Record<Status, number>> = {
  wishlist: 0,
  applied: 1,
  screening: 2,
  interview: 3,
  offer: 4,
};

export const CLOSED: Status[] = ['rejected', 'ghosted', 'withdrawn'];

/** Furthest stage an application ever reached, from its status history. */
export function furthestStage(app: Application): number {
  let best = STAGE_ORDER[app.status] ?? 0;
  for (const h of app.history) best = Math.max(best, STAGE_ORDER[h.status] ?? 0);
  if (best === 0 && app.appliedOn) best = 1;
  return best;
}

export interface Funnel {
  applied: number;
  screening: number;
  interview: number;
  offer: number;
  active: number;
  closed: number;
}

export function funnel(apps: Application[]): Funnel {
  const f: Funnel = { applied: 0, screening: 0, interview: 0, offer: 0, active: 0, closed: 0 };
  for (const a of apps) {
    const s = furthestStage(a);
    if (s >= 1) f.applied++;
    if (s >= 2) f.screening++;
    if (s >= 3) f.interview++;
    if (s >= 4) f.offer++;
    if (CLOSED.includes(a.status)) f.closed++;
    else if (a.status !== 'wishlist') f.active++;
  }
  return f;
}

export interface DueItem {
  app: Application;
  deadline: Deadline;
  daysLeft: number;
}

/** Open deadlines from applications still in play, soonest first. */
export function openDeadlines(apps: Application[], today: ISODate = todayFn()): DueItem[] {
  const items: DueItem[] = [];
  for (const app of apps) {
    if (CLOSED.includes(app.status)) continue;
    for (const deadline of app.deadlines) {
      if (deadline.done) continue;
      items.push({ app, deadline, daysLeft: daysBetween(today, deadline.date) });
    }
  }
  return items.sort((a, b) => a.daysLeft - b.daysLeft || (a.deadline.time ?? '99').localeCompare(b.deadline.time ?? '99'));
}

export function nextDeadline(app: Application): Deadline | undefined {
  return app.deadlines.filter((d) => !d.done).sort((a, b) => a.date.localeCompare(b.date) || (a.time ?? '').localeCompare(b.time ?? ''))[0];
}

export function urgency(daysLeft: number): 'overdue' | 'soon' | 'later' {
  if (daysLeft < 0) return 'overdue';
  if (daysLeft <= 3) return 'soon';
  return 'later';
}

export function minutesPerApplication(sessions: Session[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const s of sessions) if (s.applicationId) out[s.applicationId] = (out[s.applicationId] ?? 0) + s.minutes;
  return out;
}
