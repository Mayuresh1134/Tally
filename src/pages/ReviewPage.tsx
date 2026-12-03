import { useMemo } from 'react';
import { useStore } from '../store';
import { addDays, fmtDate, fmtHours, fmtMinutes, fmtWeekRange, isoWeekNumber, startOfWeek, today, weekdayShort } from '../lib/dates';
import { onTrackStreak, paceSoFar, paceVerdict, verdict, weekSummary } from '../lib/stats';
import { DayBars, Progress, Ring, TrendBars } from '../components/Charts';

export function ReviewPage({ week, onWeek }: { week: string; onWeek: (w: string) => void }) {
  const { data, update } = useStore();
  const ws = data.settings.weekStartsOn;
  const weekStart = startOfWeek(week, ws);
  const s = useMemo(() => weekSummary(data, weekStart), [data, weekStart]);
  const prev = useMemo(() => weekSummary(data, addDays(weekStart, -7)), [data, weekStart]);
  const trend = useMemo(
    () =>
      Array.from({ length: 6 }, (_, i) => {
        const w = addDays(weekStart, -7 * (5 - i));
        const x = weekSummary(data, w);
        return { label: `W${isoWeekNumber(w)}`, value: x.hitRate, sub: fmtHours(x.totalMin), current: i === 5 };
      }),
    [data, weekStart],
  );
  const streak = useMemo(() => onTrackStreak(data, today(), (d) => startOfWeek(d, ws)), [data, ws]);
  const thisWeek = startOfWeek(today(), ws);
  const inProgress = weekStart === thisWeek;
  const now = new Date();
  const pace = paceSoFar(s, today(), now.getHours() * 60 + now.getMinutes());
  const v = inProgress && s.targetMin > 0 ? paceVerdict(pace.ratio) : verdict(s.hitRate, s.targetMin);
  const todayIdx = s.days.findIndex((d) => d.date === today());
  const prevSoFar = inProgress ? prev.days.slice(0, todayIdx + 1).reduce((a, d) => a + d.totalMin, 0) : prev.totalMin;
  const future = weekStart > thisWeek;
  const dailyGoal = s.workDays ? s.targetMin / s.workDays : 0;

  const withTarget = s.categories.filter((c) => c.targetMin > 0);
  const gaps = withTarget.filter((c) => !c.met).sort((a, b) => b.targetMin - b.actualMin - (a.targetMin - a.actualMin));
  const best = [...withTarget].sort((a, b) => b.ratio - a.ratio)[0];
  const bestDay = [...s.days].sort((a, b) => b.totalMin - a.totalMin)[0];
  const delta = s.totalMin - prevSoFar;

  const notes: string[] = [];
  if (s.totalMin === 0) notes.push(future ? 'This week has not started yet.' : 'No time logged this week yet.');
  else {
    if (gaps[0]) notes.push(`Biggest gap: ${gaps[0].category.name}, ${fmtMinutes(gaps[0].targetMin - gaps[0].actualMin)} short of its goal.`);
    if (best && best.ratio > 0) notes.push(`Strongest: ${best.category.name} at ${Math.round(best.ratio * 100)}% of its goal.`);
    if (bestDay.totalMin > 0) notes.push(`Best day: ${fmtDate(bestDay.date, { weekday: 'long' })} with ${fmtMinutes(bestDay.totalMin)}.`);
    if (prevSoFar > 0)
      notes.push(
        `${delta >= 0 ? 'Up' : 'Down'} ${fmtMinutes(Math.abs(delta))} on the week before${inProgress ? ` at the same point (${fmtDate(addDays(prev.weekStart, todayIdx), { weekday: 'long' })})` : ''}.`,
      );
    const over = s.categories.filter((c) => c.targetMin > 0 && c.actualMin > c.targetMin * 1.25);
    if (over.length) notes.push(`Well over goal in ${over.map((c) => c.category.name).join(', ')}. Extra time there does not make up for gaps elsewhere.`);
  }

  return (
    <div className="page review-page">
      <div className="page-head">
        <div className="nav-group">
          <button className="icon-btn big" onClick={() => onWeek(addDays(weekStart, -7))} aria-label="Previous week">
            ‹
          </button>
          <button className="btn small" onClick={() => onWeek(today())}>
            This week
          </button>
          <button className="icon-btn big" onClick={() => onWeek(addDays(weekStart, 7))} aria-label="Next week">
            ›
          </button>
          <h1>
            <span className="eyebrow">Week {isoWeekNumber(weekStart)} review</span>
            {fmtWeekRange(weekStart)}
          </h1>
        </div>
      </div>

      <section className="card pad hero">
        <Ring value={s.hitRate} label={`Goal hit rate ${Math.round(s.hitRate * 100)}%`} />
        <div className="hero-text">
          <span className={`verdict t-${v.tone}`}>
            {v.label}
            {inProgress && <em> · week in progress</em>}
          </span>
          <p className="hero-line">
            <b>{fmtHours(s.totalMin)}</b> logged against a goal of <b>{fmtHours(s.targetMin)}</b>
            {s.workDays < 7 && (
              <>
                {' '}
                (lowered for {7 - s.workDays} day{7 - s.workDays > 1 ? 's' : ''} off)
              </>
            )}
            .
          </p>
          {inProgress && s.targetMin > 0 && (
            <p className="small-text">
              To be on pace by now you would have about <b>{fmtHours(pace.expectedMin)}</b> counted toward your goals; you have{' '}
              <b>{fmtHours(s.hitRate * s.targetMin)}</b>.
            </p>
          )}
          <p className="muted small-text">
            The hit rate counts each category only up to its own goal, so extra hours in one area can't cover a gap in another.
          </p>
        </div>
        <dl className="kpis">
          <div>
            <dt>Goals met</dt>
            <dd>
              {s.categoriesMet}
              <small>/{s.categoriesWithTarget}</small>
            </dd>
          </div>
          <div>
            <dt>Days worked</dt>
            <dd>
              {s.daysWorked}
              <small>/{s.workDays}</small>
            </dd>
          </div>
          <div>
            <dt>On-track days</dt>
            <dd title={`Days that reached the daily share of the goal (${fmtMinutes(dailyGoal)})`}>
              {s.onTrackDays}
              <small>/{s.workDays}</small>
            </dd>
          </div>
          <div>
            <dt>Current streak</dt>
            <dd title="On-track days in a row up to today. Days off are skipped, not broken.">
              {streak}
              <small> day{streak === 1 ? '' : 's'}</small>
            </dd>
          </div>
          <div>
            <dt>Avg session</dt>
            <dd>{s.sessionCount ? fmtMinutes(s.avgSessionMin) : '—'}</dd>
          </div>
          <div>
            <dt>Longest block</dt>
            <dd>{s.longestSessionMin ? fmtMinutes(s.longestSessionMin) : '—'}</dd>
          </div>
          <div>
            <dt>Avg focus</dt>
            <dd>
              {s.avgFocus ? s.avgFocus.toFixed(1) : '—'}
              {s.avgFocus && <small>/5</small>}
            </dd>
          </div>
          <div>
            <dt>Applications</dt>
            <dd>
              {s.applicationsSent}
              <small>/{s.applicationsGoal}</small>
            </dd>
          </div>
        </dl>
      </section>

      <div className="review-grid">
        <section className="card pad">
          <h3>By category</h3>
          <table className="cat-table">
            <thead>
              <tr>
                <th>Category</th>
                <th className="num">Goal</th>
                <th className="num">Done</th>
                <th className="num">Gap</th>
                <th className="bar-col" aria-label="Progress" />
              </tr>
            </thead>
            <tbody>
              {s.categories.map((c) => {
                const gap = c.actualMin - c.targetMin;
                return (
                  <tr key={c.category.id}>
                    <td>
                      <span className="cat-name">
                        <i style={{ background: c.category.color }} />
                        {c.category.name}
                      </span>
                    </td>
                    <td className="num">{fmtHours(c.targetMin)}</td>
                    <td className="num">{fmtHours(c.actualMin)}</td>
                    <td className={`num ${gap >= 0 ? 'pos' : 'neg'}`}>
                      {c.targetMin === 0 ? '—' : gap >= 0 ? `+${fmtMinutes(gap)}` : `−${fmtMinutes(-gap)}`}
                    </td>
                    <td className="bar-col">
                      <Progress value={c.ratio} color={c.category.color} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>

        <section className="card pad">
          <h3>Day by day</h3>
          <DayBars days={s.days} categories={data.categories} dailyGoal={dailyGoal} />
        </section>

        <section className="card pad">
          <h3>Takeaways</h3>
          <ul className="takeaways">
            {notes.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
          <h3 className="mt">Last six weeks</h3>
          <TrendBars items={trend} />
        </section>

        <section className="card pad">
          <h3>Your notes on the week</h3>
          <p className="muted small-text">What got in the way? What would you change next week? Saved as you type.</p>
          <textarea
            className="review-note"
            rows={8}
            value={data.reviews[weekStart] ?? ''}
            onChange={(e) => {
              const text = e.target.value;
              update((d) => {
                const reviews = { ...d.reviews };
                if (text.trim()) reviews[weekStart] = text;
                else delete reviews[weekStart];
                return { ...d, reviews };
              });
            }}
            placeholder={`e.g. Seminar slides took longer than planned on ${weekdayShort(addDays(weekStart, 2))}; move German to mornings.`}
          />
        </section>
      </div>
    </div>
  );
}
