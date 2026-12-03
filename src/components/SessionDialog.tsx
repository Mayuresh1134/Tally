import { useState, type CSSProperties } from 'react';
import { useStore } from '../store';
import type { SessionDraft } from '../ui';
import { durationBetween, fmtMinutes, isISODate } from '../lib/dates';
import { uid } from '../lib/data';
import { CLOSED } from '../lib/stats';
import { Field, Modal } from './Modal';

const FOCUS_LABELS = ['', 'Scattered', 'Distracted', 'Okay', 'Focused', 'Deep'];

export function SessionDialog({ draft, onClose }: { draft: SessionDraft; onClose: () => void }) {
  const { data, update, toast } = useStore();
  const editing = !!draft.id && data.sessions.some((s) => s.id === draft.id);
  const cats = data.categories.filter((c) => !c.archived || c.id === draft.categoryId);

  const [categoryId, setCategoryId] = useState(draft.categoryId ?? cats[0]?.id ?? '');
  const [date, setDate] = useState(draft.date);
  const [mode, setMode] = useState<'times' | 'duration'>(draft.id && !draft.start ? 'duration' : 'times');
  const [start, setStart] = useState(draft.start ?? '09:00');
  const [end, setEnd] = useState(draft.end ?? '10:00');
  const [hours, setHours] = useState(draft.minutes ? String(Math.floor(draft.minutes / 60)) : '1');
  const [mins, setMins] = useState(draft.minutes ? String(draft.minutes % 60) : '0');
  const [focus, setFocus] = useState<number | undefined>(draft.focus);
  const [note, setNote] = useState(draft.note ?? '');
  const [applicationId, setApplicationId] = useState(draft.applicationId ?? '');
  const [error, setError] = useState('');

  const apps = data.applications.filter((a) => !CLOSED.includes(a.status) || a.id === draft.applicationId);
  const minutes = mode === 'times' ? durationBetween(start, end) : (Number(hours) || 0) * 60 + (Number(mins) || 0);

  const save = () => {
    if (!categoryId) return setError('Pick a category.');
    if (!isISODate(date)) return setError('Enter a valid date.');
    if (mode === 'times' && (!start || !end)) return setError('Enter a start and end time.');
    if (minutes <= 0) return setError('The session needs to last at least a minute.');
    if (minutes > 16 * 60) return setError('That is over 16 hours. Check the times, or split it into sessions.');
    const session = {
      id: draft.id ?? uid(),
      categoryId,
      date,
      start: mode === 'times' ? start : undefined,
      end: mode === 'times' ? end : undefined,
      minutes,
      note: note.trim() || undefined,
      focus,
      applicationId: applicationId || undefined,
    };
    update((d) => ({
      ...d,
      sessions: editing ? d.sessions.map((s) => (s.id === session.id ? session : s)) : [...d.sessions, session],
    }));
    toast(editing ? 'Session updated.' : `Logged ${fmtMinutes(minutes)}.`);
    onClose();
  };

  const remove = () => {
    update((d) => ({ ...d, sessions: d.sessions.filter((s) => s.id !== draft.id) }));
    toast('Session deleted.');
    onClose();
  };

  return (
    <Modal
      title={editing ? 'Edit session' : 'Log time'}
      onClose={onClose}
      footer={
        <>
          {editing && (
            <button className="btn danger-text" onClick={remove}>
              Delete
            </button>
          )}
          <span className="grow" />
          <button className="btn" onClick={onClose}>
            Cancel
          </button>
          <button className="btn primary" onClick={save}>
            {editing ? 'Save' : 'Log'} {minutes > 0 && minutes <= 16 * 60 ? fmtMinutes(minutes) : ''}
          </button>
        </>
      }
    >
      <form
        className="form-grid"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <div className="field span2">
          <span className="field-label">Category</span>
          <div className="chip-picker">
            {cats.map((c) => (
              <button
                type="button"
                key={c.id}
                className={`cat-chip${c.id === categoryId ? ' on' : ''}`}
                style={{ '--c': c.color } as CSSProperties}
                onClick={() => setCategoryId(c.id)}
                aria-pressed={c.id === categoryId}
              >
                <i />
                {c.name}
              </button>
            ))}
          </div>
        </div>

        <Field label="Date">
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
        </Field>
        <div className="field">
          <span className="field-label">Record as</span>
          <div className="seg">
            <button type="button" className={mode === 'times' ? 'on' : ''} onClick={() => setMode('times')}>
              Start – end
            </button>
            <button type="button" className={mode === 'duration' ? 'on' : ''} onClick={() => setMode('duration')}>
              Duration
            </button>
          </div>
        </div>

        {mode === 'times' ? (
          <>
            <Field label="Start">
              <input type="time" value={start} onChange={(e) => setStart(e.target.value)} />
            </Field>
            <Field label="End" hint={start && end && end < start ? 'Ends after midnight' : undefined}>
              <input type="time" value={end} onChange={(e) => setEnd(e.target.value)} />
            </Field>
          </>
        ) : (
          <>
            <Field label="Hours">
              <input type="number" min={0} max={16} value={hours} onChange={(e) => setHours(e.target.value)} />
            </Field>
            <Field label="Minutes">
              <input type="number" min={0} max={59} step={5} value={mins} onChange={(e) => setMins(e.target.value)} />
            </Field>
          </>
        )}

        <div className="field span2">
          <span className="field-label">How focused was it? {focus ? <em>{FOCUS_LABELS[focus]}</em> : <em className="muted">optional</em>}</span>
          <div className="focus-row">
            {[1, 2, 3, 4, 5].map((n) => (
              <button
                type="button"
                key={n}
                className={`focus-dot${focus && n <= focus ? ' on' : ''}`}
                onClick={() => setFocus(focus === n ? undefined : n)}
                aria-label={`${n} – ${FOCUS_LABELS[n]}`}
                title={FOCUS_LABELS[n]}
              >
                {n}
              </button>
            ))}
          </div>
        </div>

        {apps.length > 0 && (
          <Field label="For a job application" hint="Adds this time to the application's total" wide>
            <select value={applicationId} onChange={(e) => setApplicationId(e.target.value)}>
              <option value="">None</option>
              {apps.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.company}
                  {a.role ? ` — ${a.role}` : ''}
                </option>
              ))}
            </select>
          </Field>
        )}

        <Field label="What did you work on?" wide>
          <textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Chapter 4 exercises, Anki review, PR for the Rust exercise" />
        </Field>
        {error && <p className="form-error span2">{error}</p>}
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}
