import { useState } from "react";

const WIDTH = 760;
const HEIGHT = 280;
const PLOT = { left: 64, top: 24, right: 16, bottom: 36 };

function niceMax(value) {
  const amount = Math.max(Number(value) || 0, 1);
  const magnitude = 10 ** Math.floor(Math.log10(amount));
  const normalized = amount / magnitude;
  const nice = normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 5 ? 5 : 10;
  return nice * magnitude;
}

function pointsFor(values, maxY) {
  const plotWidth = WIDTH - PLOT.left - PLOT.right;
  const plotHeight = HEIGHT - PLOT.top - PLOT.bottom;
  return values.map((value, index) => {
    if (value == null || Number.isNaN(value)) return null;
    const x = PLOT.left + (index / Math.max(values.length - 1, 1)) * plotWidth;
    const y = PLOT.top + plotHeight - (Math.max(value, 0) / maxY) * plotHeight;
    return { x, y, value };
  });
}

function pathFor(points) {
  let path = "";
  let open = false;
  for (const point of points) {
    if (!point) {
      open = false;
      continue;
    }
    path += `${open ? "L" : "M"} ${point.x} ${point.y} `;
    open = true;
  }
  return path.trim();
}

function SummaryChart({ title, subtitle, points, series, formatValue, emptyLabel }) {
  const [hidden, setHidden] = useState({});
  const [hover, setHover] = useState(null);
  const active = series.filter((item) => !hidden[item.key]);
  const values = points.flatMap((point) => active.map((item) => point[item.key])).filter((value) => value != null);
  const maxY = niceMax(Math.max(0, ...values, 0));
  const plotHeight = HEIGHT - PLOT.top - PLOT.bottom;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((share) => Math.round(maxY * share));
  const labelStep = Math.max(1, Math.ceil(points.length / 6));
  const drawn = active.map((item) => ({
    ...item,
    points: pointsFor(points.map((point) => point[item.key]), maxY),
  }));
  const empty = points.length === 0 || values.length === 0;

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-gray-700 dark:bg-gray-900">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-slate-800 dark:text-gray-100">{title}</h3>
          {subtitle ? <p className="mt-0.5 text-xs text-slate-400 dark:text-gray-500">{subtitle}</p> : null}
        </div>
        <div className="flex flex-wrap gap-2">
          {series.map((item) => {
            const off = hidden[item.key];
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setHidden((current) => ({ ...current, [item.key]: !current[item.key] }))}
                className={`flex items-center gap-2 rounded-full px-2.5 py-1 text-xs font-semibold ${
                  off ? "text-slate-400 dark:text-gray-500" : "text-slate-600 dark:text-gray-300"
                }`}
              >
                <span className="h-2.5 w-2.5 rounded-full" style={{ background: off ? "#cbd5e1" : item.color }} />
                {item.label}
              </button>
            );
          })}
        </div>
      </div>
      {empty ? (
        <p className="flex h-48 items-center justify-center text-sm text-slate-500 dark:text-gray-400">{emptyLabel}</p>
      ) : (
        <div className="relative">
          <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} className="h-auto w-full">
            {ticks.map((tick) => {
              const y = PLOT.top + plotHeight - (tick / maxY) * plotHeight;
              return (
                <g key={tick}>
                  <line x1={PLOT.left} x2={WIDTH - PLOT.right} y1={y} y2={y} stroke="currentColor" className="text-slate-100 dark:text-gray-800" />
                  <text x={PLOT.left - 8} y={y + 4} textAnchor="end" className="fill-slate-400 text-[11px] dark:fill-gray-500">
                    {formatValue(tick)}
                  </text>
                </g>
              );
            })}
            {drawn.map((item) => (
              <g key={item.key}>
                <path d={pathFor(item.points)} fill="none" stroke={item.color} strokeWidth="2.5" />
                {item.points.map((point, index) => point ? (
                  <circle key={`${item.key}-${points[index].key}`} cx={point.x} cy={point.y} r="3.5" fill={item.color} />
                ) : null)}
              </g>
            ))}
            {points.map((point, index) => {
              const show = index % labelStep === 0 || index === points.length - 1;
              if (!show) return null;
              const x = PLOT.left + (index / Math.max(points.length - 1, 1)) * (WIDTH - PLOT.left - PLOT.right);
              return (
                <text key={point.key} x={x} y={HEIGHT - 10} textAnchor="middle" className="fill-slate-400 text-[11px] dark:fill-gray-500">
                  {point.label}
                </text>
              );
            })}
            {points.map((point, index) => {
              const x = PLOT.left + (index / Math.max(points.length - 1, 1)) * (WIDTH - PLOT.left - PLOT.right);
              return (
                <rect
                  key={`hit-${point.key}`}
                  x={x - 12}
                  y={PLOT.top}
                  width="24"
                  height={plotHeight}
                  fill="transparent"
                  onMouseEnter={() => setHover(index)}
                  onMouseLeave={() => setHover(null)}
                />
              );
            })}
          </svg>
          {hover != null && points[hover] ? (
            <div className="pointer-events-none absolute left-16 top-2 rounded-xl bg-slate-900 px-3 py-2 text-xs text-white shadow-lg">
              <p className="font-semibold">{points[hover].label}</p>
              {active.map((item) => (
                <p key={item.key} className="mt-1">
                  {item.label}: {points[hover][item.key] == null ? "—" : formatValue(points[hover][item.key])}
                </p>
              ))}
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}

export default SummaryChart;
