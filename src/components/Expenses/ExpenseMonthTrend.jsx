import { useState } from "react";

const SERIES_STYLE = {
  third: { stroke: "#EAB308", soft: "rgba(234, 179, 8, 0.16)", label: "Two months ago" },
  previous: { stroke: "#2563EB", soft: "rgba(37, 99, 235, 0.14)", label: "Last month" },
  current: { stroke: "#DC2626", soft: "rgba(220, 38, 38, 0.14)", label: "This month" },
};

const CHART_WIDTH = 760;
const CHART_HEIGHT = 280;
const PLOT = { left: 52, top: 18, right: 18, bottom: 36 };
const DAY_COUNT = 31;

const formatRupees = (value) => `Rs. ${Number(value || 0).toLocaleString("en-US")}`;

const formatAxisAmount = (value) => {
  const amount = Number(value) || 0;
  if (amount >= 10000000) return `${(amount / 10000000).toFixed(1)}Cr`;
  if (amount >= 100000) {
    const lakhs = amount / 100000;
    return `${lakhs % 1 === 0 ? lakhs.toFixed(0) : lakhs.toFixed(1)}L`;
  }
  if (amount >= 1000) return `${Math.round(amount / 1000)}k`;
  return String(Math.round(amount));
};

const niceMax = (value) => {
  const amount = Math.max(Number(value) || 0, 1);
  const magnitude = 10 ** Math.floor(Math.log10(amount));
  const normalized = amount / magnitude;
  const nice = normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 5 ? 5 : 10;
  return nice * magnitude;
};

const plotWidth = CHART_WIDTH - PLOT.left - PLOT.right;
const plotHeight = CHART_HEIGHT - PLOT.top - PLOT.bottom;

const xForDay = (day) => PLOT.left + ((day - 1) / (DAY_COUNT - 1)) * plotWidth;

const yForAmount = (amount, maxY) => PLOT.top + plotHeight - (amount / maxY) * plotHeight;

const toSmoothPath = (points) => {
  if (points.length === 0) return "";
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  let path = `M ${points[0].x} ${points[0].y}`;
  for (let index = 1; index < points.length; index += 1) {
    const previous = points[index - 1];
    const current = points[index];
    const controlX = (previous.x + current.x) / 2;
    path += ` C ${controlX} ${previous.y}, ${controlX} ${current.y}, ${current.x} ${current.y}`;
  }
  return path;
};

const toAreaPath = (points) => {
  const line = toSmoothPath(points);
  if (!line || points.length === 0) return "";
  const baseline = PLOT.top + plotHeight;
  return `${line} L ${points[points.length - 1].x} ${baseline} L ${points[0].x} ${baseline} Z`;
};

function ExpenseMonthTrend({ trend, isLoading }) {
  const [hoveredDay, setHoveredDay] = useState(null);
  if (!trend) {
    if (!isLoading) return null;
    return <section className="mb-6 h-80 animate-pulse rounded-xl border border-slate-200 bg-white dark:border-gray-700 dark:bg-gray-900" />;
  }
  const series = (trend?.series || []).filter((item) => Array.isArray(item.points));
  const peak = series.reduce((highest, item) => {
    const local = item.points.reduce((best, point) => Math.max(best, Number(point.amount) || 0), 0);
    return Math.max(highest, local);
  }, 0);
  const empty = series.length === 0 || peak === 0;
  const maxY = niceMax(peak || 1000);
  const tickCount = 4;
  const yTicks = Array.from({ length: tickCount + 1 }, (_, index) => (maxY / tickCount) * (tickCount - index));
  const dayLabels = [1, 5, 10, 15, 20, 25, 31];

  const drawn = series.map((item) => {
    const points = item.points.map((point) => ({
      day: point.day,
      amount: Number(point.amount) || 0,
      x: xForDay(point.day),
      y: yForAmount(Number(point.amount) || 0, maxY),
    }));
    return { ...item, style: SERIES_STYLE[item.key] || SERIES_STYLE.current, drawnPoints: points };
  });

  const hovered = hoveredDay == null
    ? null
    : {
      day: hoveredDay,
      x: xForDay(hoveredDay),
      values: drawn.map((item) => {
        const point = item.drawnPoints.find((entry) => entry.day === hoveredDay);
        return { key: item.key, label: item.label, style: item.style, amount: point ? point.amount : null, y: point ? point.y : null };
      }),
    };
  const tooltipLeft = hovered
    ? Math.min(Math.max((hovered.x / CHART_WIDTH) * 100, 18), 82)
    : 0;

  return (
    <section className="mb-6 rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-gray-700 dark:bg-gray-900 sm:p-5">
      <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-gray-100">Three-month expense trend</h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-gray-400">
            Daily spend, lined up by day of the month
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {drawn.map((item) => (
            <div
              key={item.key}
              className="flex items-center gap-2 rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 dark:border-gray-700 dark:bg-gray-800"
            >
              <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: item.style.stroke }} />
              <span className="text-xs font-semibold text-slate-700 dark:text-gray-200">
                {item.label}
                <span className="ml-1 font-medium text-slate-400 dark:text-gray-500">{item.style.label}</span>
              </span>
              <span className="text-xs font-bold" style={{ color: item.style.stroke }}>{formatRupees(item.total)}</span>
            </div>
          ))}
        </div>
      </div>

      {empty ? (
        <div className="flex h-64 items-center justify-center text-sm text-slate-400 dark:text-gray-500">
          No expenses in the last three months.
        </div>
      ) : (
        <div className="relative w-full overflow-x-auto" onMouseLeave={() => setHoveredDay(null)}>
          <svg
            viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
            className="h-72 w-full min-w-[640px]"
            role="img"
            aria-label="Expense trend for the last three months"
          >
            {yTicks.map((tick) => {
              const y = yForAmount(tick, maxY);
              return (
                <g key={tick}>
                  <line
                    x1={PLOT.left}
                    y1={y}
                    x2={CHART_WIDTH - PLOT.right}
                    y2={y}
                    className="text-slate-200 dark:text-gray-700"
                    stroke="currentColor"
                    strokeWidth="1"
                  />
                  <text x={PLOT.left - 8} y={y + 4} textAnchor="end" className="fill-slate-400 dark:fill-gray-500" fontSize="11">
                    {formatAxisAmount(tick)}
                  </text>
                </g>
              );
            })}

            {dayLabels.map((day) => (
              <text
                key={day}
                x={xForDay(day)}
                y={CHART_HEIGHT - 10}
                textAnchor="middle"
                className="fill-slate-400 dark:fill-gray-500"
                fontSize="11"
              >
                {day}
              </text>
            ))}

            {drawn.map((item) => (
              <path key={`${item.key}-area`} d={toAreaPath(item.drawnPoints)} fill={item.style.soft} />
            ))}
            {drawn.map((item) => (
              <path
                key={`${item.key}-glow`}
                d={toSmoothPath(item.drawnPoints)}
                fill="none"
                stroke={item.style.stroke}
                strokeWidth="7"
                strokeLinecap="round"
                opacity="0.12"
              />
            ))}
            {drawn.map((item) => (
              <path
                key={item.key}
                d={toSmoothPath(item.drawnPoints)}
                fill="none"
                stroke={item.style.stroke}
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            ))}

            {hovered && (
              <line
                x1={hovered.x}
                y1={PLOT.top}
                x2={hovered.x}
                y2={PLOT.top + plotHeight}
                stroke="#94A3B8"
                strokeWidth="1"
                strokeDasharray="4 4"
              />
            )}
            {hovered?.values.map((value) => (
              value.y == null ? null : (
                <circle
                  key={value.key}
                  cx={hovered.x}
                  cy={value.y}
                  r="4.5"
                  fill={value.style.stroke}
                  stroke="#fff"
                  strokeWidth="2"
                />
              )
            ))}

            {Array.from({ length: DAY_COUNT }, (_, index) => {
              const day = index + 1;
              const x = xForDay(day);
              const previous = index === 0 ? PLOT.left : (xForDay(day - 1) + x) / 2;
              const next = index === DAY_COUNT - 1 ? CHART_WIDTH - PLOT.right : (x + xForDay(day + 1)) / 2;
              return (
                <rect
                  key={day}
                  x={previous}
                  y={PLOT.top}
                  width={Math.max(next - previous, 8)}
                  height={plotHeight}
                  fill="transparent"
                  className="cursor-pointer"
                  onMouseEnter={() => setHoveredDay(day)}
                />
              );
            })}
          </svg>

          {hovered && (
            <div
              className="pointer-events-none absolute z-10 w-52 -translate-x-1/2 rounded-xl border border-slate-200 bg-white px-3 py-2.5 shadow-lg dark:border-gray-700 dark:bg-gray-900"
              style={{ left: `${tooltipLeft}%`, top: 8 }}
            >
              <p className="mb-2 text-xs font-semibold text-slate-800 dark:text-gray-100">Day {hovered.day}</p>
              <div className="space-y-1.5">
                {hovered.values.map((value) => (
                  <div key={value.key} className="flex items-center justify-between gap-3 text-xs">
                    <span className="flex items-center gap-1.5 text-slate-500 dark:text-gray-400">
                      <span className="h-2 w-2 rounded-full" style={{ backgroundColor: value.style.stroke }} />
                      {value.label}
                    </span>
                    <span className="font-semibold" style={{ color: value.style.stroke }}>
                      {value.amount == null ? "—" : formatRupees(value.amount)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

export default ExpenseMonthTrend;
