import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { useStore } from '../store';
import { useUI } from '../ui';
import type { Application, Deadline, Session } from '../types';
import {
  addDays,
  daysBetween,
  fmtDate,
  fmtHours,
  fmtMinutes,
  fmtWeekRange,
  hhmmToMinutes,
  isoWeekNumber,
  minutesToHHMM,
  monthGrid,
  parseISODate,
  startOfWeek,
  today,
  weekDays,
  weekdayShort,
} from '../lib/dates';
import { CLOSED, openDeadlines, urgency, weekSummary } from '../lib/stats';
import { KIND_LABEL } from '../components/ApplicationDialog';
import { Progress } from '../components/Charts';

const HOUR = 46;

interface Props {
  view: 'week' | 'month';
  date: string;
  onNavigate: (view: 'week' | 'month', date: string) => void;
}

type DayDeadline = { app: Application; d: Deadline };

function useDeadlinesByDay(apps: Application[]) {
  return useMemo(() => {
    const map = new Map<string, DayDeadline[]>();
    for (const app of apps) {
      if (CLOSED.includes(app.status)) continue;
      for (const d of app.deadlines) {
        const list = map.get(d.date) ?? [];
        list.push({ app, d });
        map.set(d.date, list);
      }
    }
    for (const list of map.values()) list.sort((a, b) => (a.d.time ?? '').localeCompare(b.d.time ?? ''));
    return map;
  }, [apps]);
}

export function CalendarPage({ view, date, onNavigate }: Props) {
  const { data } = useStore();
  const ui = useUI();
  const ws = data.settings.weekStartsOn;
  const weekStart = startOfWeek(date, ws);
  const deadlinesByDay = useDeadlinesByDay(data.applications);
  const d = parseISODate(date);

  const step = (dir: number) => {
    if (view === 'week') onNavigate(view, addDays(date, 7 * dir));
    else onNavigate(view, toFirst(new Date(d.getFullYear(), d.getMonth() + dir, 1)));
  };

  return (
    <div className="page calendar-page">
      <div className="page-head">
        <div className="nav-group">
          <button className="icon-btn big" onClick={() => step(-1)} aria-label={`Previous ${view}`}>
            ‹
          </button>
          <button className="btn small" onClick={() => onNavigate(view, today())}>
            Today
          </button>
          <button className="icon-btn big" onClick={() => step(1)} aria-label={`Next ${view}`}>
            ›
          </button>
          <h1>
            {view === 'week' ? (
              <>
                <span className="eyebrow">Week {isoWeekNumber(weekStart)}</span>
                {fmtWeekRange(weekStart)}
              </>
            ) : (
              fmtDate(date, { month: 'long', year: 'numeric' })
            )}
          </h1>
        </div>
        <div className="nav-group">
          <div className="seg">
            <button className={view === 'week' ? 'on' : ''} onClick={() => onNavigate('week', date)}>
              Week
            </button>
            <button className={view === 'month' ? 'on' : ''} onClick={() => onNavigate('month', date)}>
              Month
            </button>
          </div>
          <button className="btn primary" onClick={() => ui.openSession({ date: inWeekOrToday(weekStart, view === 'week' ? date : today()) })}>
            + Log time
          </button>
        </div>
      </div>

      {view === 'week' ? (
        <div className="week-layout">
          <WeekGrid weekStart={weekStart} deadlinesByDay={deadlinesByDay} />
          <WeekSide weekStart={weekStart} />
        </div>
      ) : (
        <MonthGrid date={date} deadlinesByDay={deadlinesByDay} onPick={(day) => onNavigate('week', day)} />
      )}
    </div>
  );
}

const toFirst = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
const inWeekOrToday = (weekStart: string, fallback: string) => {
  const t = today();
  return t >= weekStart && t <= addDays(weekStart, 6) ? t : fallback;
};

// ---------- Week ----------

interface Placed {
  s: Session;
  top: number;
  height: number;
  col: number;
  cols: number;
}

/** Lays out timed sessions so overlapping ones sit side by side. */
export function layoutDay(sessions: Session[]): Placed[] {
  const timed = sessions
    .filter((s) => s.start)
    .map((s) => {
      const a = hhmmToMinutes(s.start!);
      const b = Math.min(24 * 60, a + s.minutes);
      return { s, a, b };
    })
    .sort((x, y) => x.a - y.a || y.b - x.b);
  const out: Placed[] = [];
  let cluster: { s: Session; a: number; b: number; col: number }[] = [];
  let clusterEnd = -1;
  const close = () => {
    const cols = Math.max(1, ...cluster.map((c) => c.col + 1));
    for (const c of cluster) out.push({ s: c.s, top: c.a, height: c.b - c.a, col: c.col, cols });
    cluster = [];
  };
  for (const t of timed) {
    if (t.a >= clusterEnd && cluster.length) close();
    const used = new Set(cluster.filter((c) => c.b > t.a).map((c) => c.col));
    let col = 0;
    while (used.has(col)) col++;
    cluster.push({ ...t, col });
    clusterEnd = Math.max(clusterEnd, t.b);
  }
  if (cluster.length) close();
  return out;
}

function WeekGrid({ weekStart, deadlinesByDay }: { weekStart: string; deadlinesByDay: Map<string, DayDeadline[]> }) {
  const { data, update } = useStore();
  const ui = useUI();
  const days = weekDays(weekStart);
  const t = today();
  const scroller = useRef<HTMLDivElement>(null);
  const cat = useMemo(() => new Map(data.categories.map((c) => [c.id, c])), [data.categories]);
  const summary = useMemo(() => weekSummary(data, weekStart), [data, weekStart]);
  const dailyGoal = summary.workDays ? summary.targetMin / summary.workDays : 0;
  const [nowMin, setNowMin] = useState(() => new Date().getHours() * 60 + new Date().getMinutes());

  useEffect(() => {
    const id = setInterval(() => setNowMin(new Date().getHours() * 60 + new Date().getMinutes()), 60_000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    const starts = data.sessions.filter((s) => s.start && s.date >= weekStart && s.date <= days[6]).map((s) => hhmmToMinutes(s.start!));
    const first = Math.min(7 * 60, ...starts);
    scroller.current?.scrollTo({ top: Math.max(0, (first / 60 - 0.5) * HOUR) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [weekStart]);

  const toggleOff = (day: string) =>
    update((d) => ({ ...d, offDays: d.offDays.includes(day) ? d.offDays.filter((x) => x !== day) : [...d.offDays, day] }));

  return (
    <div className="week-grid card">
      <div className="wg-head">
        <div className="wg-gutter" />
        {days.map((day, i) => {
          const r = summary.days[i];
          const pct = dailyGoal ? Math.min(1, r.totalMin / dailyGoal) : 0;
          return (
            <div key={day} className={`wg-dayhead${day === t ? ' today' : ''}${r.off ? ' off' : ''}`}>
              <div className="wg-date">
                <span className="wd">{weekdayShort(day)}</span>
                <span className="dn">{parseISODate(day).getDate()}</span>
              </div>
              <div className="wg-daymeta">
                {r.off ? (
                  <span className="off-tag">Day off</span>
                ) : (
                  <span className="day-total" title={dailyGoal ? `Daily share of the goal: ${fmtMinutes(dailyGoal)}` : undefined}>
                    {r.totalMin ? fmtMinutes(r.totalMin) : '—'}
                    {r.onTrack && <b className="tick" aria-label="on track">✓</b>}
                  </span>
                )}
                <button className="link-btn" onClick={() => toggleOff(day)}>
                  {r.off ? 'Undo' : 'Mark off'}
                </button>
              </div>
              {!r.off && <span className="day-bar" style={{ '--p': pct } as CSSProperties} />}
            </div>
          );
        })}
      </div>

      <div className="wg-allday">
        <div className="wg-gutter label">Due</div>
        {days.map((day) => {
          const dls = deadlinesByDay.get(day) ?? [];
          const untimed = data.sessions.filter((s) => s.date === day && !s.start);
          return (
            <div key={day} className="wg-alldaycell">
              {dls.map(({ app, d }) => (
                <button
                  key={d.id}
                  className={`dl-chip ${d.done ? 'done' : urgency(daysBetween(t, day))}`}
                  onClick={() => ui.openApplication(app.id)}
                  title={`${KIND_LABEL[d.kind]}${d.label ? ': ' + d.label : ''} — ${app.company}${app.role ? ', ' + app.role : ''}`}
                >
                  {d.time && <b>{d.time}</b>} {app.company}
                </button>
              ))}
              {untimed.map((s) => {
                const c = cat.get(s.categoryId);
                return (
                  <button key={s.id} className="untimed" style={{ '--c': c?.color } as CSSProperties} onClick={() => ui.openSession(s)}>
                    {fmtMinutes(s.minutes)} {c?.name}
                  </button>
                );
              })}
            </div>
          );
        })}
      </div>

      <div className="wg-scroll" ref={scroller}>
        <div className="wg-body" style={{ height: 24 * HOUR }}>
          <div className="wg-gutter hours">
            {Array.from({ length: 24 }, (_, h) => (
              <span key={h} style={{ top: h * HOUR }}>
                {h ? `${String(h).padStart(2, '0')}:00` : ''}
              </span>
            ))}
          </div>
          {days.map((day) => {
            const placed = layoutDay(data.sessions.filter((s) => s.date === day));
            const off = data.offDays.includes(day);
            return (
              <div
                key={day}
                className={`wg-col${off ? ' off' : ''}${day === t ? ' today' : ''}`}
                onClick={(e) => {
                  if (e.target !== e.currentTarget) return;
                  const y = e.nativeEvent.offsetY;
                  const m = Math.floor(((y / HOUR) * 60) / 30) * 30;
                  ui.openSession({ date: day, start: minutesToHHMM(m), end: minutesToHHMM(Math.min(m + 60, 24 * 60 - 1)) });
                }}
                title="Click to log time here"
              >
                {placed.map(({ s, top, height, col, cols }) => {
                  const c = cat.get(s.categoryId);
                  const h = (height / 60) * HOUR;
                  return (
                    <button
                      key={s.id}
                      className={`block${h < 34 ? ' tiny' : ''}`}
                      style={
                        {
                          '--c': c?.color,
                          top: (top / 60) * HOUR,
                          height: Math.max(18, h - 2),
                          left: `calc(${(col / cols) * 100}% + 2px)`,
                          width: `calc(${100 / cols}% - 4px)`,
                        } as CSSProperties
                      }
                      onClick={() => ui.openSession(s)}
                      title={`${c?.name} · ${s.start}–${s.end ?? ''} · ${fmtMinutes(s.minutes)}${s.note ? '\n' + s.note : ''}`}
                    >
                      <span className="b-title">{c?.name}</span>
                      <span className="b-time">
                        {s.start}–{s.end} {s.focus ? '· ' + '●'.repeat(s.focus) : ''}
                      </span>
                      {s.note && h > 60 && <span className="b-note">{s.note}</span>}
                    </button>
                  );
                })}
                {day === t && <div className="now-line" style={{ top: (nowMin / 60) * HOUR }} />}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function WeekSide({ weekStart }: { weekStart: string }) {
  const { data } = useStore();
  const ui = useUI();
  const s = useMemo(() => weekSummary(data, weekStart), [data, weekStart]);
  const due = useMemo(() => openDeadlines(data.applications).filter((x) => x.daysLeft <= 14), [data.applications]);

  return (
    <aside className="week-side">
      <section className="card pad">
        <div className="row-between">
          <h3>This week</h3>
          <button className="link-btn" onClick={() => ui.go('review', { week: weekStart })}>
            Full review →
          </button>
        </div>
        <div className="big-number">
          {fmtHours(s.totalMin)}
          <span className="muted"> of {fmtHours(s.targetMin)}</span>
        </div>
        {s.workDays < 7 && <p className="muted small-text">Goal lowered for {7 - s.workDays} day{7 - s.workDays > 1 ? 's' : ''} off.</p>}
        <ul className="cat-progress">
          {s.categories
            .filter((c) => c.targetMin > 0 || c.actualMin > 0)
            .map((c) => (
              <li key={c.category.id}>
                <div className="row-between">
                  <span className="cat-name">
                    <i style={{ background: c.category.color }} />
                    {c.category.name}
                  </span>
                  <span className={`num${c.met ? ' met' : ''}`}>
                    {fmtHours(c.actualMin)} / {fmtHours(c.targetMin)}
                  </span>
                </div>
                <Progress value={c.ratio} color={c.category.color} />
              </li>
            ))}
        </ul>
      </section>

      <section className="card pad">
        <div className="row-between">
          <h3>Coming up</h3>
          <button className="link-btn" onClick={() => ui.go('applications')}>
            All →
          </button>
        </div>
        {due.length === 0 ? (
          <p className="muted small-text">No application dates in the next two weeks.</p>
        ) : (
          <ul className="due-list">
            {due.slice(0, 8).map(({ app, deadline, daysLeft }) => (
              <li key={deadline.id}>
                <button className={`due ${urgency(daysLeft)}`} onClick={() => ui.openApplication(app.id)}>
                  <span className="due-when">
                    {daysLeft < 0 ? `${-daysLeft}d late` : daysLeft === 0 ? 'Today' : daysLeft === 1 ? 'Tomorrow' : fmtDate(deadline.date, { weekday: 'short', day: 'numeric' })}
                  </span>
                  <span className="due-what">
                    <b>{app.company}</b>
                    <span>
                      {KIND_LABEL[deadline.kind]}
                      {deadline.time ? ` · ${deadline.time}` : ''}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </aside>
  );
}

// ---------- Month ----------

function MonthGrid({ date, deadlinesByDay, onPick }: { date: string; deadlinesByDay: Map<string, DayDeadline[]>; onPick: (d: string) => void }) {
  const { data } = useStore();
  const d = parseISODate(date);
  const days = monthGrid(d.getFullYear(), d.getMonth(), data.settings.weekStartsOn);
  const t = today();
  const cat = useMemo(() => new Map(data.categories.map((c) => [c.id, c])), [data.categories]);
  const weekly = useMemo(() => {
    const m = new Map<string, ReturnType<typeof weekSummary>>();
    for (let i = 0; i < days.length; i += 7) m.set(days[i], weekSummary(data, days[i]));
    return m;
  }, [data, days[0], days.length]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="month card">
      <div className="month-head">
        {days.slice(0, 7).map((x) => (
          <span key={x}>{weekdayShort(x)}</span>
        ))}
        <span className="wk">Week</span>
      </div>
      {Array.from({ length: days.length / 7 }, (_, w) => {
        const row = days.slice(w * 7, w * 7 + 7);
        const s = weekly.get(row[0])!;
        return (
          <div className="month-row" key={row[0]}>
            {row.map((day, i) => {
              const r = s.days[i];
              const dls = deadlinesByDay.get(day) ?? [];
              const out = parseISODate(day).getMonth() !== d.getMonth();
              const dailyGoal = s.workDays ? s.targetMin / s.workDays : 0;
              const scale = Math.max(dailyGoal, r.totalMin) || 1;
              return (
                <button key={day} className={`mcell${out ? ' out' : ''}${day === t ? ' today' : ''}${r.off ? ' off' : ''}`} onClick={() => onPick(day)}>
                  <span className="mnum">{parseISODate(day).getDate()}</span>
                  {r.totalMin > 0 && (
                    <span className="mtotal">
                      {fmtMinutes(r.totalMin)}
                      {r.onTrack && <b className="tick">✓</b>}
                    </span>
                  )}
                  {r.off && <span className="off-tag">off</span>}
                  {r.totalMin > 0 && (
                    <span className="mbar" title="Share of the daily goal, by category">
                      {Object.entries(r.byCategory).map(([cid, m]) => (
                        <i key={cid} style={{ width: `${(m / scale) * 100}%`, background: cat.get(cid)?.color }} />
                      ))}
                    </span>
                  )}
                  <span className="mdls">
                    {dls.slice(0, 3).map(({ app, d: dl }) => (
                      <span key={dl.id} className={`dl-chip ${dl.done ? 'done' : urgency(daysBetween(t, day))}`}>
                        {app.company}
                      </span>
                    ))}
                    {dls.length > 3 && <span className="muted small-text">+{dls.length - 3} more</span>}
                  </span>
                </button>
              );
            })}
            {row[0] > t ? (
              <div className="mweek muted">—</div>
            ) : (
              <div className="mweek" title={`${fmtHours(s.totalMin)} of ${fmtHours(s.targetMin)} · goal hit rate`}>
                <b>{Math.round(s.hitRate * 100)}%</b>
                <span className="muted">{fmtHours(s.totalMin)}</span>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
