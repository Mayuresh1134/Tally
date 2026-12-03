import { useState } from 'react';
import { useStore } from '../store';
import type { Application, Deadline, DeadlineKind, Status } from '../types';
import { DEADLINE_KINDS, STATUSES } from '../types';
import { fmtDate, fmtMinutes, isISODate, today } from '../lib/dates';
import { uid } from '../lib/data';
import { Field, Modal } from './Modal';

export const STATUS_LABEL: Record<Status, string> = {
  wishlist: 'Wishlist',
  applied: 'Applied',
  screening: 'Screening',
  interview: 'Interview',
  offer: 'Offer',
  rejected: 'Rejected',
  ghosted: 'Ghosted',
  withdrawn: 'Withdrawn',
};

export const KIND_LABEL: Record<DeadlineKind, string> = {
  application: 'Application deadline',
  assessment: 'Assessment due',
  interview: 'Interview',
  offer: 'Offer response',
  followup: 'Follow up',
  other: 'Other',
};

function blank(): Application {
  return {
    id: uid(),
    company: '',
    role: '',
    status: 'wishlist',
    workMode: '',
    foundOn: today(),
    deadlines: [],
    history: [{ status: 'wishlist', date: today() }],
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
}

export function ApplicationDialog({ id, onClose }: { id: string | null; onClose: () => void }) {
  const { data, update, toast } = useStore();
  const existing = id ? data.applications.find((a) => a.id === id) : undefined;
  const [app, setApp] = useState<Application>(() => (existing ? structuredClone(existing) : blank()));
  const [error, setError] = useState('');

  const set = <K extends keyof Application>(k: K, v: Application[K]) => setApp((a) => ({ ...a, [k]: v }));
  const setDeadline = (did: string, patch: Partial<Deadline>) =>
    setApp((a) => ({ ...a, deadlines: a.deadlines.map((d) => (d.id === did ? { ...d, ...patch } : d)) }));

  const linked = data.sessions.filter((s) => s.applicationId === app.id);
  const linkedMin = linked.reduce((a, s) => a + s.minutes, 0);

  const changeStatus = (status: Status) => {
    setApp((a) => ({
      ...a,
      status,
      appliedOn: !a.appliedOn && status !== 'wishlist' && status !== 'withdrawn' ? today() : a.appliedOn,
    }));
  };

  const save = () => {
    if (!app.company.trim()) return setError('Enter the company name.');
    const bad = app.deadlines.find((d) => !isISODate(d.date));
    if (bad) return setError('Every deadline needs a date.');
    const prevStatus = existing?.status;
    const history =
      existing && prevStatus !== app.status ? [...app.history, { status: app.status, date: today() }] : app.history;
    const saved: Application = {
      ...app,
      company: app.company.trim(),
      role: app.role.trim(),
      history: existing ? history : [{ status: app.status, date: today() }],
      updatedAt: Date.now(),
    };
    update((d) => ({
      ...d,
      applications: existing ? d.applications.map((a) => (a.id === saved.id ? saved : a)) : [...d.applications, saved],
    }));
    toast(existing ? 'Application saved.' : `Added ${saved.company}.`);
    onClose();
  };

  const remove = () => {
    if (!window.confirm(`Delete the application to ${app.company || 'this company'}? Time logged against it stays, unlinked.`)) return;
    update((d) => ({
      ...d,
      applications: d.applications.filter((a) => a.id !== app.id),
      sessions: d.sessions.map((s) => (s.applicationId === app.id ? { ...s, applicationId: undefined } : s)),
    }));
    toast('Application deleted.');
    onClose();
  };

  const addDeadline = () =>
    setApp((a) => ({
      ...a,
      deadlines: [...a.deadlines, { id: uid(), kind: a.status === 'wishlist' ? 'application' : 'followup', date: today(), done: false }],
    }));

  return (
    <Modal
      wide
      title={existing ? `${existing.company}${existing.role ? ' — ' + existing.role : ''}` : 'New application'}
      onClose={onClose}
      footer={
        <>
          {existing && (
            <button className="btn danger-text" onClick={remove}>
              Delete
            </button>
          )}
          <span className="grow" />
          <button className="btn" onClick={onClose}>
            Cancel
          </button>
          <button className="btn primary" onClick={save}>
            {existing ? 'Save' : 'Add application'}
          </button>
        </>
      }
    >
      <form
        className="form-grid three"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <Field label="Company">
          <input value={app.company} onChange={(e) => set('company', e.target.value)} required />
        </Field>
        <Field label="Role">
          <input value={app.role} onChange={(e) => set('role', e.target.value)} />
        </Field>
        <Field label="Status">
          <select value={app.status} onChange={(e) => changeStatus(e.target.value as Status)}>
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {STATUS_LABEL[s]}
              </option>
            ))}
          </select>
        </Field>

        <Field label="Job posting link" wide>
          <input type="url" value={app.link ?? ''} onChange={(e) => set('link', e.target.value)} placeholder="https://" />
        </Field>
        <Field label="Source">
          <input list="sources" value={app.source ?? ''} onChange={(e) => set('source', e.target.value)} />
          <datalist id="sources">
            {['LinkedIn', 'Company website', 'Referral', 'StepStone', 'Indeed', 'XING', 'University job board', 'Recruiter'].map((s) => (
              <option key={s} value={s} />
            ))}
          </datalist>
        </Field>

        <Field label="Location">
          <input value={app.location ?? ''} onChange={(e) => set('location', e.target.value)} />
        </Field>
        <Field label="Work mode">
          <select value={app.workMode ?? ''} onChange={(e) => set('workMode', e.target.value as Application['workMode'])}>
            <option value="">—</option>
            <option value="onsite">On-site</option>
            <option value="hybrid">Hybrid</option>
            <option value="remote">Remote</option>
          </select>
        </Field>
        <Field label="Salary range">
          <input value={app.salary ?? ''} onChange={(e) => set('salary', e.target.value)} placeholder="e.g. €52–58k" />
        </Field>

        <Field label="Found on">
          <input type="date" value={app.foundOn ?? ''} onChange={(e) => set('foundOn', e.target.value || undefined)} />
        </Field>
        <Field label="Applied on">
          <input type="date" value={app.appliedOn ?? ''} onChange={(e) => set('appliedOn', e.target.value || undefined)} />
        </Field>
        <Field label="Resume / cover letter version">
          <input value={app.resumeVersion ?? ''} onChange={(e) => set('resumeVersion', e.target.value)} placeholder="e.g. CV-backend-v3" />
        </Field>

        <Field label="Contact person">
          <input value={app.contactName ?? ''} onChange={(e) => set('contactName', e.target.value)} />
        </Field>
        <Field label="Contact email" wide>
          <input type="email" value={app.contactEmail ?? ''} onChange={(e) => set('contactEmail', e.target.value)} />
        </Field>

        <div className="field span3">
          <div className="row-between">
            <span className="field-label">Deadlines and dates</span>
            <button type="button" className="btn small" onClick={addDeadline}>
              + Add date
            </button>
          </div>
          {app.deadlines.length === 0 ? (
            <p className="muted small-text">No dates yet. Add the application deadline, interviews, assessments or a follow-up reminder.</p>
          ) : (
            <div className="deadline-list">
              {app.deadlines.map((d) => (
                <div className={`deadline-row${d.done ? ' done' : ''}`} key={d.id}>
                  <input
                    type="checkbox"
                    checked={d.done}
                    onChange={(e) => setDeadline(d.id, { done: e.target.checked })}
                    aria-label="Done"
                    title="Done"
                  />
                  <select value={d.kind} onChange={(e) => setDeadline(d.id, { kind: e.target.value as DeadlineKind })} aria-label="Type">
                    {DEADLINE_KINDS.map((k) => (
                      <option key={k} value={k}>
                        {KIND_LABEL[k]}
                      </option>
                    ))}
                  </select>
                  <input type="date" value={d.date} onChange={(e) => setDeadline(d.id, { date: e.target.value })} aria-label="Date" />
                  <input type="time" value={d.time ?? ''} onChange={(e) => setDeadline(d.id, { time: e.target.value || undefined })} aria-label="Time" />
                  <input
                    value={d.label ?? ''}
                    onChange={(e) => setDeadline(d.id, { label: e.target.value })}
                    placeholder="Note (e.g. 2nd round, coding task)"
                    aria-label="Note"
                  />
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={() => setApp((a) => ({ ...a, deadlines: a.deadlines.filter((x) => x.id !== d.id) }))}
                    aria-label="Remove date"
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <Field label="Notes" wide>
          <textarea rows={3} value={app.notes ?? ''} onChange={(e) => set('notes', e.target.value)} />
        </Field>
        <div className="field">
          <span className="field-label">Time spent</span>
          <p className="stat-inline">
            {linkedMin ? fmtMinutes(linkedMin) : '—'}
            <span className="muted"> {linked.length ? `in ${linked.length} session${linked.length > 1 ? 's' : ''}` : 'Link sessions when you log time'}</span>
          </p>
        </div>

        {existing && existing.history.length > 0 && (
          <div className="field span3">
            <span className="field-label">History</span>
            <ol className="history">
              {existing.history.map((h, i) => (
                <li key={i}>
                  <span className={`status-tag s-${h.status}`}>{STATUS_LABEL[h.status]}</span> {fmtDate(h.date, { day: 'numeric', month: 'short', year: 'numeric' })}
                </li>
              ))}
            </ol>
          </div>
        )}
        {error && <p className="form-error span3">{error}</p>}
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}
