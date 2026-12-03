import { useMemo, useState } from 'react';
import { useStore } from '../store';
import { useUI } from '../ui';
import type { Application, Status } from '../types';
import { STATUSES } from '../types';
import { daysBetween, fmtDate, fmtMinutes, relativeDays, startOfWeek, today, addDays, inRange } from '../lib/dates';
import { CLOSED, funnel, minutesPerApplication, nextDeadline, openDeadlines, urgency } from '../lib/stats';
import { KIND_LABEL, STATUS_LABEL } from '../components/ApplicationDialog';

type Filter = 'all' | 'active' | Status;
type Sort = 'deadline' | 'updated' | 'company' | 'applied';

const MODE_LABEL = { onsite: 'On-site', hybrid: 'Hybrid', remote: 'Remote' } as const;
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : '—');

export function setStatus(app: Application, status: Status): Application {
  if (app.status === status) return app;
  return {
    ...app,
    status,
    appliedOn: !app.appliedOn && status !== 'wishlist' && status !== 'withdrawn' ? today() : app.appliedOn,
    history: [...app.history, { status, date: today() }],
    updatedAt: Date.now(),
  };
}

export function ApplicationsPage() {
  const { data, update } = useStore();
  const ui = useUI();
  const [filter, setFilter] = useState<Filter>('active');
  const [sort, setSort] = useState<Sort>('deadline');
  const [q, setQ] = useState('');
  const apps = data.applications;
  const f = useMemo(() => funnel(apps), [apps]);
  const spent = useMemo(() => minutesPerApplication(data.sessions), [data.sessions]);
  const due = useMemo(() => openDeadlines(apps).filter((x) => x.daysLeft <= 7), [apps]);
  const ws = startOfWeek(today(), data.settings.weekStartsOn);
  const sentThisWeek = apps.filter((a) => a.appliedOn && inRange(a.appliedOn, ws, addDays(ws, 6))).length;

  const counts = useMemo(() => {
    const c: Record<string, number> = { all: apps.length, active: 0 };
    for (const s of STATUSES) c[s] = 0;
    for (const a of apps) {
      c[a.status]++;
      if (!CLOSED.includes(a.status) && a.status !== 'wishlist') c.active++;
    }
    return c;
  }, [apps]);

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const list = apps.filter((a) => {
      if (filter === 'active' && (CLOSED.includes(a.status) || a.status === 'wishlist')) return false;
      if (filter !== 'all' && filter !== 'active' && a.status !== filter) return false;
      if (!needle) return true;
      return [a.company, a.role, a.location, a.source, a.notes].some((x) => x?.toLowerCase().includes(needle));
    });
    const nd = (a: Application) => nextDeadline(a)?.date ?? '9999';
    return list.sort((a, b) => {
      if (sort === 'deadline') return nd(a).localeCompare(nd(b)) || b.updatedAt - a.updatedAt;
      if (sort === 'updated') return b.updatedAt - a.updatedAt;
      if (sort === 'applied') return (b.appliedOn ?? '').localeCompare(a.appliedOn ?? '');
      return a.company.localeCompare(b.company);
    });
  }, [apps, filter, sort, q]);

  const changeStatus = (id: string, status: Status) =>
    update((d) => ({ ...d, applications: d.applications.map((a) => (a.id === id ? setStatus(a, status) : a)) }));

  return (
    <div className="page apps-page">
      <div className="page-head">
        <h1>Job applications</h1>
        <div className="nav-group">
          <input className="search" type="search" placeholder="Search company, role, notes…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search applications" />
          <button className="btn primary" onClick={() => ui.openApplication(null)}>
            + New application
          </button>
        </div>
      </div>

      <section className="funnel card">
        <div className="fstep">
          <span>Applied</span>
          <b>{f.applied}</b>
        </div>
        <div className="fstep">
          <span>Screening</span>
          <b>{f.screening}</b>
          <em>{pct(f.screening, f.applied)} of applied</em>
        </div>
        <div className="fstep">
          <span>Interview</span>
          <b>{f.interview}</b>
          <em>{pct(f.interview, f.applied)} of applied</em>
        </div>
        <div className="fstep">
          <span>Offer</span>
          <b>{f.offer}</b>
          <em>{pct(f.offer, f.applied)} of applied</em>
        </div>
        <div className="fstep alt">
          <span>Still open</span>
          <b>{f.active}</b>
          <em>{f.closed} closed</em>
        </div>
        <div className="fstep alt">
          <span>Sent this week</span>
          <b>
            {sentThisWeek}
            <small>/{data.settings.applicationsPerWeek}</small>
          </b>
          <em>weekly goal</em>
        </div>
      </section>

      <div className="apps-layout">
        <section className="card">
          <div className="table-tools">
            <div className="filters" role="tablist" aria-label="Filter by status">
              {(['active', 'all', ...STATUSES] as Filter[])
                .filter((x) => x === 'active' || x === 'all' || counts[x] > 0)
                .map((x) => (
                  <button key={x} className={`fchip${filter === x ? ' on' : ''}`} onClick={() => setFilter(x)} role="tab" aria-selected={filter === x}>
                    {x === 'active' ? 'In progress' : x === 'all' ? 'All' : STATUS_LABEL[x as Status]} <span>{counts[x]}</span>
                  </button>
                ))}
            </div>
            <label className="sort">
              Sort
              <select value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
                <option value="deadline">Next date</option>
                <option value="updated">Last changed</option>
                <option value="applied">Applied on</option>
                <option value="company">Company</option>
              </select>
            </label>
          </div>

          {rows.length === 0 ? (
            <div className="empty">
              {apps.length === 0 ? (
                <>
                  <p>No applications yet.</p>
                  <button className="btn primary" onClick={() => ui.openApplication(null)}>
                    Add your first one
                  </button>
                </>
              ) : (
                <p className="muted">Nothing matches this filter.</p>
              )}
            </div>
          ) : (
            <div className="table-wrap">
              <table className="apps-table">
                <thead>
                  <tr>
                    <th>Company and role</th>
                    <th>Status</th>
                    <th>Next date</th>
                    <th>Applied</th>
                    <th>Source</th>
                    <th className="num">Time</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((a) => {
                    const next = nextDeadline(a);
                    const left = next ? daysBetween(today(), next.date) : 0;
                    return (
                      <tr key={a.id} onClick={() => ui.openApplication(a.id)} className={CLOSED.includes(a.status) ? 'closed' : ''}>
                        <td>
                          <div className="co">
                            <b>{a.company}</b>
                            {a.link && (
                              <a href={a.link} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()} title="Open posting" aria-label="Open job posting">
                                ↗
                              </a>
                            )}
                          </div>
                          <span className="muted">
                            {a.role}
                            {a.location ? ` · ${a.location}` : ''}
                            {a.workMode && a.workMode !== a.location?.toLowerCase() ? ` · ${MODE_LABEL[a.workMode]}` : ''}
                          </span>
                        </td>
                        <td onClick={(e) => e.stopPropagation()}>
                          <select className={`status-select s-${a.status}`} value={a.status} onChange={(e) => changeStatus(a.id, e.target.value as Status)} aria-label={`Status for ${a.company}`}>
                            {STATUSES.map((s) => (
                              <option key={s} value={s}>
                                {STATUS_LABEL[s]}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td>
                          {next && !CLOSED.includes(a.status) ? (
                            <span className={`next ${urgency(left)}`}>
                              <b>{relativeDays(next.date)}</b>
                              <span>
                                {KIND_LABEL[next.kind]} · {fmtDate(next.date)}
                                {next.time ? ` ${next.time}` : ''}
                              </span>
                            </span>
                          ) : (
                            <span className="muted">—</span>
                          )}
                        </td>
                        <td>{a.appliedOn ? fmtDate(a.appliedOn) : <span className="muted">—</span>}</td>
                        <td>{a.source || <span className="muted">—</span>}</td>
                        <td className="num">{spent[a.id] ? fmtMinutes(spent[a.id]) : <span className="muted">—</span>}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <aside className="card pad">
          <h3>Due in the next 7 days</h3>
          {due.length === 0 ? (
            <p className="muted small-text">Nothing due. Overdue items show here too.</p>
          ) : (
            <ul className="due-list">
              {due.map(({ app, deadline, daysLeft }) => (
                <li key={deadline.id} className="due-row">
                  <button className={`due ${urgency(daysLeft)}`} onClick={() => ui.openApplication(app.id)}>
                    <span className="due-when">{daysLeft < 0 ? `${-daysLeft}d late` : relativeDays(deadline.date)}</span>
                    <span className="due-what">
                      <b>{app.company}</b>
                      <span>
                        {KIND_LABEL[deadline.kind]}
                        {deadline.label ? ` — ${deadline.label}` : ''}
                        {deadline.time ? ` · ${deadline.time}` : ''}
                      </span>
                    </span>
                  </button>
                  <button
                    className="icon-btn"
                    title="Mark done"
                    aria-label="Mark done"
                    onClick={() =>
                      update((d) => ({
                        ...d,
                        applications: d.applications.map((x) =>
                          x.id === app.id ? { ...x, deadlines: x.deadlines.map((y) => (y.id === deadline.id ? { ...y, done: true } : y)), updatedAt: Date.now() } : x,
                        ),
                      }))
                    }
                  >
                    ✓
                  </button>
                </li>
              ))}
            </ul>
          )}
        </aside>
      </div>
    </div>
  );
}
