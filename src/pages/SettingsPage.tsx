import { useStore } from '../store';
import type { Category, Settings } from '../types';
import { fmtHours, timeAgo } from '../lib/dates';
import { PALETTE, emptyData, uid } from '../lib/data';

export function SettingsPage() {
  const { data, update, backup, persisted, linkNewFile, reconnectFile, unlinkFile, exportNow, importBackup, toast } = useStore();
  const setSettings = (patch: Partial<Settings>) => update((d) => ({ ...d, settings: { ...d.settings, ...patch } }));
  const setCat = (id: string, patch: Partial<Category>) =>
    update((d) => ({ ...d, categories: d.categories.map((c) => (c.id === id ? { ...c, ...patch } : c)) }));
  const used = new Set(data.sessions.map((s) => s.categoryId));
  const totalGoal = data.categories.filter((c) => !c.archived).reduce((a, c) => a + c.weeklyTargetMin, 0);

  return (
    <div className="page settings-page">
      <div className="page-head">
        <h1>Settings</h1>
      </div>

      <section className="card pad settings-section">
        <h2>Your data</h2>
        <p className="muted">
          Everything is kept in this browser. Clearing browsing data can delete it, so keep a backup file on your computer as well.
        </p>

        <div className={`backup-box ${backup.kind === 'file' && !backup.error ? 'ok' : 'warn'}`}>
          {backup.kind === 'file' && (
            <>
              <div>
                <b>Saving every change to {backup.fileName}</b>
                <p className="muted small-text">
                  {backup.error ? `The last save failed: ${backup.error}` : backup.lastSave ? `Last saved ${timeAgo(backup.lastSave)}.` : 'Waiting for the first change.'} If browser
                  data is ever cleared, open Tally and choose “Restore from a backup file”.
                </p>
              </div>
              <div className="btn-row">
                <button className="btn" onClick={linkNewFile}>
                  Save to a different file
                </button>
                <button className="btn" onClick={unlinkFile}>
                  Disconnect
                </button>
              </div>
            </>
          )}
          {backup.kind === 'needs-permission' && (
            <>
              <div>
                <b>{backup.fileName} needs your permission again</b>
                <p className="muted small-text">Browsers ask again after a restart. Until you allow it, changes are kept in this browser only.</p>
              </div>
              <div className="btn-row">
                <button className="btn primary" onClick={reconnectFile}>
                  Allow saving
                </button>
                <button className="btn" onClick={unlinkFile}>
                  Disconnect
                </button>
              </div>
            </>
          )}
          {backup.kind === 'none' && backup.supported && (
            <>
              <div>
                <b>No backup file yet</b>
                <p className="muted small-text">Pick a file, for example in Documents or a synced folder. Tally writes every change to it.</p>
              </div>
              <div className="btn-row">
                <button className="btn primary" onClick={linkNewFile}>
                  Choose backup file
                </button>
              </div>
            </>
          )}
          {backup.kind === 'none' && !backup.supported && (
            <>
              <div>
                <b>Automatic file backup needs Chrome, Edge or Opera</b>
                <p className="muted small-text">
                  In this browser, export a backup now and then. {backup.lastExport ? `Last export: ${timeAgo(backup.lastExport)}.` : 'You have not exported yet.'}
                </p>
              </div>
            </>
          )}
        </div>

        <div className="btn-row">
          <button className="btn" onClick={exportNow}>
            Download a copy (.json)
          </button>
          <button className="btn" onClick={importBackup}>
            Import a backup…
          </button>
        </div>
        <p className="muted small-text">
          Browser storage protection:{' '}
          {persisted === true ? 'on — the browser will not clear Tally’s data by itself to free space.' : persisted === false ? 'not granted. The backup file matters more here.' : 'not available in this browser.'}
        </p>
      </section>

      <section className="card pad settings-section">
        <div className="row-between">
          <h2>Categories and weekly goals</h2>
          <span className="muted">Total {fmtHours(totalGoal)} a week</span>
        </div>
        <div className="cat-editor">
          {data.categories.map((c) => (
            <div key={c.id} className={`cat-edit${c.archived ? ' archived' : ''}`}>
              <input type="color" value={c.color} onChange={(e) => setCat(c.id, { color: e.target.value })} aria-label={`Colour for ${c.name}`} />
              <input className="name" value={c.name} onChange={(e) => setCat(c.id, { name: e.target.value })} aria-label="Name" />
              <label className="hours">
                <input
                  type="number"
                  min={0}
                  max={80}
                  step={0.5}
                  value={c.weeklyTargetMin / 60}
                  onChange={(e) => setCat(c.id, { weeklyTargetMin: Math.max(0, Math.round((Number(e.target.value) || 0) * 60)) })}
                  aria-label={`Weekly goal for ${c.name} in hours`}
                  disabled={c.archived}
                />
                h / week
              </label>
              {used.has(c.id) ? (
                <button className="btn small" onClick={() => setCat(c.id, { archived: !c.archived })} title="Archived categories keep their history but have no goal">
                  {c.archived ? 'Restore' : 'Archive'}
                </button>
              ) : (
                <button
                  className="btn small danger-text"
                  onClick={() => update((d) => ({ ...d, categories: d.categories.filter((x) => x.id !== c.id) }))}
                >
                  Delete
                </button>
              )}
            </div>
          ))}
        </div>
        <button
          className="btn"
          onClick={() =>
            update((d) => ({
              ...d,
              categories: [...d.categories, { id: uid(), name: 'New category', color: PALETTE[d.categories.length % PALETTE.length], weeklyTargetMin: 120 }],
            }))
          }
        >
          + Add category
        </button>
      </section>

      <section className="card pad settings-section two-col">
        <div>
          <h2>Week</h2>
          <label className="field">
            <span className="field-label">Weeks start on</span>
            <div className="seg">
              <button className={data.settings.weekStartsOn === 1 ? 'on' : ''} onClick={() => setSettings({ weekStartsOn: 1 })}>
                Monday
              </button>
              <button className={data.settings.weekStartsOn === 0 ? 'on' : ''} onClick={() => setSettings({ weekStartsOn: 0 })}>
                Sunday
              </button>
            </div>
          </label>
          <label className="field">
            <span className="field-label">Applications to send per week</span>
            <input
              type="number"
              min={0}
              max={100}
              value={data.settings.applicationsPerWeek}
              onChange={(e) => setSettings({ applicationsPerWeek: Math.max(0, Math.round(Number(e.target.value) || 0)) })}
            />
          </label>
        </div>
        <div>
          <h2>Appearance</h2>
          <label className="field">
            <span className="field-label">Theme</span>
            <div className="seg">
              {(['system', 'light', 'dark'] as const).map((t) => (
                <button key={t} className={data.settings.theme === t ? 'on' : ''} onClick={() => setSettings({ theme: t })}>
                  {t[0].toUpperCase() + t.slice(1)}
                </button>
              ))}
            </div>
          </label>
        </div>
      </section>

      <section className="card pad settings-section">
        <h2>Start over</h2>
        <p className="muted small-text">Deletes every session, application and note in this browser. A linked backup file is overwritten too, so download a copy first if you might want it.</p>
        <button
          className="btn danger"
          onClick={() => {
            if (window.prompt('Type DELETE to remove all your data.') === 'DELETE') {
              update(() => emptyData());
              toast('All data removed.');
            }
          }}
        >
          Delete all data
        </button>
      </section>
    </div>
  );
}
