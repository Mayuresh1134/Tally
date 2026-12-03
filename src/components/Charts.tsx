import type { CSSProperties } from 'react';
import type { Category } from '../types';
import type { DayResult } from '../lib/stats';
import { fmtHours, fmtMinutes, weekdayShort } from '../lib/dates';

export function Progress({ value, color }: { value: number; color: string }) {
  const over = value > 1;
  return (
    <span className={`progress${over ? ' over' : ''}`} style={{ '--c': color } as CSSProperties}>
      <i style={{ width: `${Math.min(1, value) * 100}%` }} />
    </span>
  );
}

export function Ring({ value, size = 132, label }: { value: number; size?: number; label: string }) {
  const r = size / 2 - 9;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(1, value));
  return (
    <svg className="ring" width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label}>
      <circle cx={size / 2} cy={size / 2} r={r} className="ring-track" />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        className="ring-value"
        strokeDasharray={`${c * v} ${c}`}
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
      />
      <text x="50%" y="50%" dominantBaseline="central" textAnchor="middle" className="ring-text">
        {Math.round(value * 100)}%
      </text>
    </svg>
  );
}

/** Hours per day, stacked by category, with the daily share of the goal as a dashed line. */
export function DayBars({ days, categories, dailyGoal }: { days: DayResult[]; categories: Category[]; dailyGoal: number }) {
  const max = Math.max(dailyGoal * 1.25, ...days.map((d) => d.totalMin), 60);
  const H = 150;
  return (
    <div className="daybars" role="img" aria-label="Hours per day">
      <div className="daybars-plot" style={{ height: H }}>
        {dailyGoal > 0 && (
          <span className="goal-line" style={{ bottom: (dailyGoal / max) * H }}>
            <em>daily goal {fmtMinutes(dailyGoal)}</em>
          </span>
        )}
        {days.map((d) => (
          <div key={d.date} className={`daybar${d.off ? ' off' : ''}`} title={`${weekdayShort(d.date)}: ${fmtMinutes(d.totalMin)}`}>
            {d.totalMin > 0 && <span className="daybar-total">{fmtHours(d.totalMin)}</span>}
            <div className="daybar-stack" style={{ height: (d.totalMin / max) * H }}>
              {categories
                .filter((c) => d.byCategory[c.id])
                .map((c) => (
                  <i key={c.id} style={{ flexGrow: d.byCategory[c.id], background: c.color }} />
                ))}
            </div>
          </div>
        ))}
      </div>
      <div className="daybars-labels">
        {days.map((d) => (
          <span key={d.date}>
            {weekdayShort(d.date)}
            {d.off && <em> off</em>}
          </span>
        ))}
      </div>
    </div>
  );
}

export function TrendBars({ items }: { items: { label: string; value: number; sub: string; current?: boolean }[] }) {
  return (
    <div className="trend">
      {items.map((it) => (
        <div key={it.label} className={`trend-item${it.current ? ' current' : ''}`}>
          <div className="trend-bar">
            <i style={{ height: `${Math.min(1, it.value) * 100}%` }} />
          </div>
          <b>{Math.round(it.value * 100)}%</b>
          <span>{it.label}</span>
          <span className="muted">{it.sub}</span>
        </div>
      ))}
    </div>
  );
}
