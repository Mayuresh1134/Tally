import { useCallback, useEffect, useMemo, useState } from 'react';
import { useStore } from './store';
import { UIContext, type Route, type SessionDraft, type UI } from './ui';
import { CalendarPage } from './pages/CalendarPage';
import { ReviewPage } from './pages/ReviewPage';
import { ApplicationsPage } from './pages/ApplicationsPage';
import { SettingsPage } from './pages/SettingsPage';
import { SessionDialog } from './components/SessionDialog';
import { ApplicationDialog } from './components/ApplicationDialog';
import { BackupPill, TimerWidget } from './components/TopBits';
import { fileApiSupported } from './lib/storage';
import { isISODate, timeAgo, today } from './lib/dates';
import { openDeadlines } from './lib/stats';

interface Loc {
  route: Route;
  params: URLSearchParams;
}

const ROUTES: Route[] = ['calendar', 'review', 'applications', 'settings'];

function readHash(): Loc {
  const [path, query] = window.location.hash.replace(/^#\/?/, '').split('?');
  const route = (ROUTES.includes(path as Route) ? path : 'calendar') as Route;
  return { route, params: new URLSearchParams(query ?? '') };
}

function writeHash(route: Route, params?: Record<string, string>) {
  const q = params && Object.keys(params).length ? `?${new URLSearchParams(params)}` : '';
  window.location.hash = `/${route}${q}`;
}

export default function App() {
  const store = useStore();
  const { phase, data } = store;
  const [loc, setLoc] = useState<Loc>(readHash);
  const [session, setSession] = useState<SessionDraft | null>(null);
  const [appId, setAppId] = useState<string | null | undefined>(undefined);

  useEffect(() => {
    const on = () => setLoc(readHash());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);

  useEffect(() => {
    const t = data.settings.theme;
    const apply = () => {
      const dark = t === 'dark' || (t === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
      document.documentElement.dataset.theme = dark ? 'dark' : 'light';
      document.querySelector('meta[name=theme-color]')?.setAttribute('content', dark ? '#14171c' : '#f6f3ec');
    };
    apply();
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [data.settings.theme]);

  const ui: UI = useMemo(
    () => ({
      openSession: (d) => setSession(d),
      openApplication: (id) => setAppId(id),
      go: (route, params) => writeHash(route, params),
    }),
    [],
  );
  const closeSession = useCallback(() => setSession(null), []);
  const closeApp = useCallback(() => setAppId(undefined), []);

  if (phase === 'loading') return <div className="loading">Loading…</div>;
  if (phase === 'welcome') return <Welcome />;

  const p = loc.params;
  const date = isISODate(p.get('date')) ? p.get('date')! : today();
  const overdue = openDeadlines(data.applications).filter((x) => x.daysLeft < 0).length;

  return (
    <UIContext.Provider value={ui}>
      <a className="skip" href="#main">
        Skip to content
      </a>
      <header className="topbar">
        <a className="brand" href="#/calendar">
          <svg viewBox="0 0 32 32" aria-hidden>
            <g strokeWidth="2.6" strokeLinecap="round">
              <path d="M8 8v16M13 8v16M18 8v16M23 8v16" stroke="currentColor" />
              <path d="M5 21 27 11" stroke="var(--accent)" />
            </g>
          </svg>
          Tally
        </a>
        <nav className="tabs" aria-label="Main">
          {(
            [
              ['calendar', 'Calendar'],
              ['review', 'Week review'],
              ['applications', 'Applications'],
              ['settings', 'Settings'],
            ] as [Route, string][]
          ).map(([r, label]) => (
            <a key={r} href={`#/${r}`} className={loc.route === r ? 'on' : ''} aria-current={loc.route === r ? 'page' : undefined}>
              {label}
              {r === 'applications' && overdue > 0 && <span className="badge" title={`${overdue} overdue`}>{overdue}</span>}
            </a>
          ))}
        </nav>
        <div className="topbar-right">
          <TimerWidget />
          <BackupPill />
        </div>
      </header>

      {store.newerFile && (
        <div className="banner">
          <span>
            Your backup file has newer data (changed {timeAgo(store.newerFile.updatedAt)}) than this browser. This happens if you used Tally on another computer with the same file.
          </span>
          <button className="btn small primary" onClick={store.loadNewerFile}>
            Load the file's data
          </button>
          <button className="btn small" onClick={store.dismissNewerFile}>
            Keep this browser's data
          </button>
        </div>
      )}

      <main id="main">
        {loc.route === 'calendar' && (
          <CalendarPage
            view={p.get('view') === 'month' ? 'month' : 'week'}
            date={date}
            onNavigate={(view, d) => writeHash('calendar', { view, date: d })}
          />
        )}
        {loc.route === 'review' && <ReviewPage week={isISODate(p.get('week')) ? p.get('week')! : today()} onWeek={(w) => writeHash('review', { week: w })} />}
        {loc.route === 'applications' && <ApplicationsPage />}
        {loc.route === 'settings' && <SettingsPage />}
      </main>

      {session && <SessionDialog key={session.id ?? 'new'} draft={session} onClose={closeSession} />}
      {appId !== undefined && <ApplicationDialog key={appId ?? 'new'} id={appId} onClose={closeApp} />}

      <div className="toasts" role="status" aria-live="polite">
        {store.toasts.map((t) => (
          <div key={t.id} className={`toast ${t.tone}`}>
            {t.text}
          </div>
        ))}
      </div>
    </UIContext.Provider>
  );
}

function Welcome() {
  const { startFresh, restoreFromFile, toasts } = useStore();
  return (
    <div className="welcome">
      <div className="welcome-card card">
        <div className="brand big">
          <svg viewBox="0 0 32 32" aria-hidden>
            <g strokeWidth="2.6" strokeLinecap="round">
              <path d="M8 8v16M13 8v16M18 8v16M23 8v16" stroke="currentColor" />
              <path d="M5 21 27 11" stroke="var(--accent)" />
            </g>
          </svg>
          Tally
        </div>
        <p className="lede">Weekly hour goals, a calendar of where your time went, and every job application with its deadlines.</p>
        <div className="welcome-actions">
          <button className="btn primary big" onClick={startFresh}>
            Start fresh
          </button>
          <button className="btn big" onClick={restoreFromFile}>
            Restore from a backup file
          </button>
        </div>
        <p className="muted small-text">
          Your data stays on this computer.{' '}
          {fileApiSupported()
            ? 'After you start, pick a backup file and Tally will save every change to it, so clearing browser data cannot lose anything.'
            : 'This browser cannot save to a file automatically, so use Settings → Download a copy now and then. Chrome or Edge can save automatically.'}
        </p>
      </div>
      <div className="toasts" role="status" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast ${t.tone}`}>
            {t.text}
          </div>
        ))}
      </div>
    </div>
  );
}
