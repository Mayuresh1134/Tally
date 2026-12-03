import { useEffect, useState, type CSSProperties } from 'react';
import { useStore } from '../store';
import { useUI } from '../ui';
import { minutesToHHMM, timeAgo, toISODate } from '../lib/dates';
import { uid } from '../lib/data';

const pad = (n: number) => String(n).padStart(2, '0');

function useNow(intervalMs: number, active = true) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(t);
  }, [intervalMs, active]);
  return now;
}

export function TimerWidget() {
  const { data, update, toast } = useStore();
  const ui = useUI();
  const cats = data.categories.filter((c) => !c.archived);
  const [pick, setPick] = useState(cats[0]?.id ?? '');
  const timer = data.timer;
  const now = useNow(1000, !!timer);

  useEffect(() => {
    if (!cats.some((c) => c.id === pick)) setPick(cats[0]?.id ?? '');
  }, [cats, pick]);

  const running = timer ? data.categories.find((c) => c.id === timer.categoryId) : undefined;

  useEffect(() => {
    if (!timer || !running) {
      document.title = 'Tally';
      return;
    }
    const s = Math.floor((now - timer.startedAt) / 1000);
    document.title = `${Math.floor(s / 3600)}:${pad(Math.floor(s / 60) % 60)} · ${running.name} — Tally`;
  }, [now, timer, running]);

  if (timer && running) {
    const s = Math.max(0, Math.floor((now - timer.startedAt) / 1000));
    const stop = () => {
      const end = Date.now();
      const minutes = Math.round((end - timer.startedAt) / 60000);
      if (minutes < 1) {
        update((d) => ({ ...d, timer: null }));
        toast('Stopped under a minute, so nothing was logged.');
        return;
      }
      const startD = new Date(timer.startedAt);
      const endD = new Date(end);
      const session = {
        id: uid(),
        categoryId: timer.categoryId,
        date: toISODate(startD),
        start: minutesToHHMM(startD.getHours() * 60 + startD.getMinutes()),
        end: minutesToHHMM(endD.getHours() * 60 + endD.getMinutes()),
        minutes,
        applicationId: timer.applicationId,
      };
      update((d) => ({ ...d, timer: null, sessions: [...d.sessions, session] }));
      ui.openSession(session);
    };
    return (
      <div className="timer running" style={{ '--c': running.color } as CSSProperties}>
        <span className="pulse" aria-hidden />
        <span className="timer-cat">{running.name}</span>
        <span className="timer-time" aria-live="off">
          {Math.floor(s / 3600)}:{pad(Math.floor(s / 60) % 60)}:{pad(s % 60)}
        </span>
        <button className="btn small primary" onClick={stop}>
          Stop
        </button>
        <button
          className="icon-btn"
          title="Discard timer"
          aria-label="Discard timer"
          onClick={() => {
            if (window.confirm('Discard this timer without logging the time?')) update((d) => ({ ...d, timer: null }));
          }}
        >
          ×
        </button>
      </div>
    );
  }

  const color = cats.find((c) => c.id === pick)?.color ?? '#999';
  return (
    <div className="timer" style={{ '--c': color } as CSSProperties}>
      <span className="dot" aria-hidden />
      <select value={pick} onChange={(e) => setPick(e.target.value)} aria-label="Category to time">
        {cats.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </select>
      <button
        className="btn small primary"
        disabled={!pick}
        onClick={() => update((d) => ({ ...d, timer: { categoryId: pick, startedAt: Date.now() } }))}
      >
        ▶ Start
      </button>
    </div>
  );
}

export function BackupPill() {
  const { backup, reconnectFile, linkNewFile, exportNow } = useStore();
  const ui = useUI();
  useNow(30_000);

  if (backup.kind === 'file') {
    if (backup.error)
      return (
        <button className="pill warn" onClick={() => ui.go('settings')} title={backup.error}>
          <i /> Backup file failed — check
        </button>
      );
    return (
      <button className="pill ok" onClick={() => ui.go('settings')} title={`Every change is saved to ${backup.fileName}`}>
        <i /> Saved to file {backup.lastSave ? `· ${timeAgo(backup.lastSave)}` : ''}
      </button>
    );
  }
  if (backup.kind === 'needs-permission')
    return (
      <button className="pill warn" onClick={reconnectFile} title={`Allow Tally to keep saving to ${backup.fileName}`}>
        <i /> Reconnect backup file
      </button>
    );
  if (backup.supported)
    return (
      <button className="pill warn" onClick={linkNewFile} title="Pick a file on your computer that every change is saved to">
        <i /> Set up backup file
      </button>
    );
  const stale = backup.dirtySince && (!backup.lastExport || Date.now() - backup.lastExport > 3 * 86_400_000);
  return (
    <button className={`pill ${stale ? 'warn' : 'ok'}`} onClick={exportNow} title="Download a backup file">
      <i /> {backup.lastExport ? `Exported ${timeAgo(backup.lastExport)}` : 'Not backed up'} · Export
    </button>
  );
}
