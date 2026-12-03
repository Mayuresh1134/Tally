import type { AppData, Application, Category, Deadline, Session, Settings } from '../types';
import { DEADLINE_KINDS, STATUSES } from '../types';
import { isISODate } from './dates';

export function uid(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

export const PALETTE = ['#c2255c', '#1971c2', '#0c8599', '#e8590c', '#2f9e44', '#7048e8', '#d6336c', '#5c940d', '#495057', '#9c36b5'];

export function defaultCategories(): Category[] {
  const h = (n: number) => n * 60;
  return [
    { id: uid(), name: 'Job search', color: '#c2255c', weeklyTargetMin: h(8) },
    { id: uid(), name: 'Study', color: '#1971c2', weeklyTargetMin: h(10) },
    { id: uid(), name: 'German', color: '#0c8599', weeklyTargetMin: h(5) },
    { id: uid(), name: 'Summer of Bitcoin', color: '#e8590c', weeklyTargetMin: h(6) },
    { id: uid(), name: 'Project building', color: '#2f9e44', weeklyTargetMin: h(8) },
    { id: uid(), name: 'Seminar work', color: '#7048e8', weeklyTargetMin: h(4) },
  ];
}

export const DEFAULT_SETTINGS: Settings = { weekStartsOn: 1, applicationsPerWeek: 5, theme: 'system' };

export function emptyData(): AppData {
  return {
    app: 'tally',
    version: 1,
    categories: defaultCategories(),
    sessions: [],
    applications: [],
    offDays: [],
    reviews: {},
    settings: { ...DEFAULT_SETTINGS },
    timer: null,
    updatedAt: Date.now(),
  };
}

const str = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() !== '' ? v : undefined);
const num = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
const time = (v: unknown): string | undefined => (typeof v === 'string' && /^\d{2}:\d{2}$/.test(v) ? v : undefined);

export class DataError extends Error {}

/**
 * Checks a parsed file and fills in anything missing, so an older or hand-edited backup still loads.
 * Throws DataError when the file is not a Tally backup at all.
 */
export function normalizeData(raw: unknown): AppData {
  if (!raw || typeof raw !== 'object') throw new DataError('This file does not contain Tally data.');
  const r = raw as Record<string, unknown>;
  if (r.app !== 'tally' || !Array.isArray(r.categories) || !Array.isArray(r.sessions)) {
    throw new DataError('This file does not look like a Tally backup.');
  }
  if (typeof r.version === 'number' && r.version > 1) {
    throw new DataError('This backup was made by a newer version of Tally.');
  }

  const categories: Category[] = (r.categories as any[])
    .filter((c) => c && str(c.id) && str(c.name))
    .map((c) => ({
      id: c.id,
      name: c.name,
      color: str(c.color) ?? '#495057',
      weeklyTargetMin: Math.max(0, num(c.weeklyTargetMin, 0)),
      archived: !!c.archived || undefined,
    }));
  const catIds = new Set(categories.map((c) => c.id));

  const sessions: Session[] = (r.sessions as any[])
    .filter((s) => s && str(s.id) && catIds.has(s.categoryId) && isISODate(s.date) && num(s.minutes, -1) > 0)
    .map((s) => ({
      id: s.id,
      categoryId: s.categoryId,
      date: s.date,
      start: time(s.start),
      end: time(s.end),
      minutes: Math.round(s.minutes),
      note: str(s.note),
      focus: typeof s.focus === 'number' && s.focus >= 1 && s.focus <= 5 ? Math.round(s.focus) : undefined,
      applicationId: str(s.applicationId),
    }));

  const applications: Application[] = (Array.isArray(r.applications) ? (r.applications as any[]) : [])
    .filter((a) => a && str(a.id))
    .map((a) => {
      const deadlines: Deadline[] = (Array.isArray(a.deadlines) ? a.deadlines : [])
        .filter((d: any) => d && isISODate(d.date))
        .map((d: any) => ({
          id: str(d.id) ?? uid(),
          kind: DEADLINE_KINDS.includes(d.kind) ? d.kind : 'other',
          date: d.date,
          time: time(d.time),
          label: str(d.label),
          done: !!d.done,
        }));
      return {
        id: a.id,
        company: str(a.company) ?? 'Untitled company',
        role: str(a.role) ?? '',
        link: str(a.link),
        location: str(a.location),
        workMode: ['onsite', 'hybrid', 'remote'].includes(a.workMode) ? a.workMode : '',
        status: STATUSES.includes(a.status) ? a.status : 'wishlist',
        source: str(a.source),
        contactName: str(a.contactName),
        contactEmail: str(a.contactEmail),
        salary: str(a.salary),
        resumeVersion: str(a.resumeVersion),
        notes: str(a.notes),
        foundOn: isISODate(a.foundOn) ? a.foundOn : undefined,
        appliedOn: isISODate(a.appliedOn) ? a.appliedOn : undefined,
        deadlines,
        history: (Array.isArray(a.history) ? a.history : []).filter(
          (h: any) => h && STATUSES.includes(h.status) && isISODate(h.date),
        ),
        createdAt: num(a.createdAt, Date.now()),
        updatedAt: num(a.updatedAt, Date.now()),
      } satisfies Application;
    });

  const s = (r.settings ?? {}) as Record<string, unknown>;
  const settings: Settings = {
    weekStartsOn: s.weekStartsOn === 0 ? 0 : 1,
    applicationsPerWeek: Math.max(0, Math.round(num(s.applicationsPerWeek, DEFAULT_SETTINGS.applicationsPerWeek))),
    theme: s.theme === 'light' || s.theme === 'dark' ? s.theme : 'system',
  };

  const reviews: Record<string, string> = {};
  if (r.reviews && typeof r.reviews === 'object') {
    for (const [k, v] of Object.entries(r.reviews as Record<string, unknown>)) if (isISODate(k) && typeof v === 'string') reviews[k] = v;
  }

  const t = r.timer as any;
  const timer =
    t && catIds.has(t.categoryId) && typeof t.startedAt === 'number' ? { categoryId: t.categoryId, startedAt: t.startedAt, applicationId: str(t.applicationId) } : null;

  return {
    app: 'tally',
    version: 1,
    categories,
    sessions,
    applications,
    offDays: Array.isArray(r.offDays) ? [...new Set((r.offDays as unknown[]).filter(isISODate))] : [],
    reviews,
    settings,
    timer,
    updatedAt: num(r.updatedAt, Date.now()),
  };
}

export function serialize(data: AppData): string {
  return JSON.stringify(data, null, 2);
}

export function parseBackup(text: string): AppData {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new DataError('This file is not valid JSON.');
  }
  return normalizeData(raw);
}

export function hasContent(d: AppData): boolean {
  return d.sessions.length > 0 || d.applications.length > 0;
}
