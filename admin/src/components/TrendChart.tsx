import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { Box, Flex, Typography } from '@strapi/design-system';
import { formatDay, type TrendPoint } from '../utils/format';

export interface Series {
  key: keyof TrendPoint;
  label: string;
  color: string;
  format: (n: number | null | undefined) => string;
  /** Draw lower values higher (average position). */
  invert?: boolean;
}

interface TrendChartProps {
  data: TrendPoint[];
  series: Series[];
  height?: number;
  /** One point per month: label points "Dec 2026" instead of a date. */
  monthly?: boolean;
}

const PAD = { top: 16, right: 16, bottom: 28, left: 16 };
// Room for a value axis: its labels at the side and the metric name above them.
const AXIS_WIDTH = 44;
const AXIS_TITLE_HEIGHT = 34;

// The value axis is split into three equal steps, as in Search Console (0, 40, 80, 120).
const STEPS = 3;

/** Smallest round step so that STEPS of them cover `max`. Counts only get whole-number steps. */
const niceStep = (max: number, whole: boolean) => {
  if (max <= 0) return 1;
  const raw = max / STEPS;
  const power = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].map((n) => n * power).find((n) => n >= raw * 0.999999 && (!whole || Number.isInteger(n)));
  return step ?? Math.ceil(raw);
};

/** "Tue, Dec 29, 12:30–1:30 AM" for an hourly point, in the viewer's time zone (as GSC shows it). */
const hourTitle = (iso: string) => {
  const from = new Date(iso);
  const to = new Date(from.getTime() + 60 * 60 * 1000);
  const day = from.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  const time = (d: Date) => d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  const [start, end] = [time(from), time(to)];
  // "7:30–8:30 AM"; both AM/PM are kept when they differ ("11:30 AM–12:30 PM").
  return `${day}, ${start.slice(-2) === end.slice(-2) ? start.slice(0, -3) : start}–${end}`;
};

/** "UTC+05:30": the viewer's offset at that moment. */
const utcOffset = (iso: string) => {
  const minutes = -new Date(iso).getTimezoneOffset();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `UTC${minutes < 0 ? '-' : '+'}${pad(Math.floor(Math.abs(minutes) / 60))}:${pad(Math.abs(minutes) % 60)}`;
};

/**
 * Multi-series line chart. Every series gets its own vertical scale (like
 * Search Console), so clicks and impressions are both readable on one chart.
 */
export const TrendChart = ({ data, series, height = 260, monthly = false }: TrendChartProps) => {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(800);
  const [hoverIndex, setHover] = useState<number | null>(null);
  // The data can shrink under a still pointer (new date range), leaving the index past the end.
  const hover = hoverIndex != null && hoverIndex < data.length ? hoverIndex : null;

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return undefined;
    const ro = new ResizeObserver(([entry]) => {
      // Ignore 0-width readings (element hidden/not laid out yet) instead of locking in a tiny chart.
      if (entry.contentRect.width > 0) setWidth(Math.max(entry.contentRect.width, 200));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // The wrapper (with the size observer) is always rendered, so the chart keeps the full
  // width even when it first mounted empty (no data yet / no metric selected).
  const message = !data.length
    ? 'No data'
    : !series.length
      ? 'Select a metric above to show it on the chart.'
      : null;
  if (message) {
    return (
      <Box ref={wrapRef} width="100%">
        <Flex height={`${height}px`} justifyContent="center" alignItems="center">
          <Typography textColor="neutral600">{message}</Typography>
        </Flex>
      </Box>
    );
  }

  // Hourly points ("24 hours" range) have full timestamps; days are plain YYYY-MM-DD.
  const hourly = data.some((d) => d.date.includes('T'));
  const padBottom = hourly ? 40 : PAD.bottom;
  const timeOf = (iso: string) => new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  const shortDate = (iso: string) =>
    // A plain date is read as local midnight, so it never shifts to the day before.
    new Date(iso.includes('T') ? iso : `${iso}T00:00:00`).toLocaleDateString('en-US', {
      month: 'numeric',
      day: 'numeric',
      year: '2-digit',
    });
  const monthName = (iso: string) =>
    new Date(`${iso}T00:00:00`).toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
  const tooltipTitle = (p: TrendPoint) =>
    `${hourly ? hourTitle(p.date) : monthly ? monthName(p.date) : formatDay(p.date, true)}${p.partial ? ' (partial)' : ''}`;

  // Like Search Console: one metric has a left axis, two have left and right, three or more have none.
  const showAxes = series.length <= 2;
  const padTop = showAxes ? AXIS_TITLE_HEIGHT : PAD.top;
  const padLeft = showAxes ? AXIS_WIDTH : PAD.left;
  const padRight = series.length === 2 ? AXIS_WIDTH : PAD.right;

  const chartW = width - padLeft - padRight;
  const chartH = height - padTop - padBottom;
  const x = (i: number) => padLeft + (data.length === 1 ? chartW / 2 : (i / (data.length - 1)) * chartW);

  const lines = series.map((s) => {
    const values = data.map((d) => (d[s.key] as number | null | undefined) ?? null);
    const nums = values.filter((v): v is number => v != null);
    const max = nums.length ? Math.max(...nums) : 0;
    const step = niceStep(max, s.key === 'clicks' || s.key === 'impressions');
    const top = step * STEPS;
    // Inverted series (average position) count downwards: 0 sits at the top of the chart.
    const y = (v: number) => padTop + (s.invert ? v / top : 1 - v / top) * chartH;
    // Solid line for complete data; segments ending in a partial (still-updating) point are dotted, like GSC.
    // Points with no value (e.g. position in an hour without impressions) are skipped and the
    // line joins the neighbouring points across the gap, like Search Console.
    let d = '';
    let dashed = '';
    let last = -1; // index of the previous point that has a value
    values.forEach((v, i) => {
      if (v == null) return;
      const pt = `${x(i).toFixed(1)},${y(v).toFixed(1)}`;
      if (last < 0) {
        if (!data[i].partial) d += `M${pt}`;
      } else if (data[i].partial) {
        dashed += `M${x(last).toFixed(1)},${y(values[last] as number).toFixed(1)}L${pt}`;
      } else {
        d += `${d === '' ? 'M' : 'L'}${pt}`;
      }
      last = i;
    });
    // Mark the real data points when the series has gaps, so single points stay visible.
    // A single point has no line to draw, so it needs a marker too.
    const sparse = nums.length < values.length || values.length === 1;
    return { s, values, y, d, dashed, sparse, step };
  });

  // Evenly spaced axis labels: as many as fit (about one per 80px), up to 12
  const labelCount = Math.min(12, Math.max(2, Math.floor(chartW / (hourly ? 80 : 90))));
  // Like Search Console, label every hour of the 24 when there is room for them all.
  const everyHour = hourly && chartW / (data.length - 1) >= 58;
  const labelEvery = everyHour ? 1 : Math.max(1, Math.ceil(data.length / labelCount));

  const onMove = (e: MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - rect.left - padLeft;
    const i = Math.round((px / chartW) * (data.length - 1));
    setHover(Math.min(Math.max(i, 0), data.length - 1));
  };

  const hoverX = hover != null ? x(hover) : 0;
  const tooltipLeft = hover != null && hoverX > width - 200 ? hoverX - 190 : hoverX + 12;

  return (
    <Box ref={wrapRef} position="relative" width="100%">
      <svg
        width={width}
        height={height}
        role="img"
        aria-label={`Daily ${series.map((s) => s.label).join(', ')}`}
        onMouseMove={onMove}
        onMouseLeave={() => setHover(null)}
        style={{ display: 'block' }}
      >
        {Array.from({ length: STEPS + 1 }, (_, i) => (
          <line
            key={i}
            x1={padLeft}
            x2={width - padRight}
            y1={padTop + (i / STEPS) * chartH}
            y2={padTop + (i / STEPS) * chartH}
            stroke="currentColor"
            strokeOpacity={0.1}
          />
        ))}

        {showAxes &&
          lines.map(({ s, step, y }, side) => {
            const axisX = side === 0 ? 0 : width;
            const anchor = side === 0 ? 'start' : 'end';
            return (
              <g key={`axis-${s.key}`} fill="currentColor" opacity={0.7} fontSize={12} textAnchor={anchor}>
                <text x={axisX} y={12}>
                  {s.label}
                </text>
                {Array.from({ length: STEPS + 1 }, (_, i) => {
                  const value = Number((step * i).toFixed(2));
                  return (
                    <text key={i} x={side === 0 ? padLeft - 8 : width - padRight + 8} y={y(value) + 4} textAnchor={side === 0 ? 'end' : 'start'}>
                      {value.toLocaleString('en-US')}
                      {s.key === 'ctr' ? '%' : ''}
                    </text>
                  );
                })}
              </g>
            );
          })}

        {data.map((d, i) =>
          // Skip a label that would collide with the always-shown last one. Measured in pixels:
          // the last label is right-aligned, so it takes up its whole width to the left.
          everyHour || (i % labelEvery === 0 && x(data.length - 1) - x(i) >= 90) || i === data.length - 1 ? (
            <text
              key={d.date}
              x={x(i)}
              y={hourly ? height - 24 : height - 8}
              fontSize={11}
              // All centred when every hour is shown, so the end labels don't crowd their neighbours.
              textAnchor={everyHour ? 'middle' : i === 0 ? 'start' : i === data.length - 1 ? 'end' : 'middle'}
              fill="currentColor"
              opacity={0.6}
            >
              {hourly ? timeOf(d.date) : monthly ? monthName(d.date) : shortDate(d.date)}
              {hourly && i === 0 && (
                <tspan x={x(i)} dy={14}>
                  {shortDate(d.date)}
                </tspan>
              )}
            </text>
          ) : null
        )}

        {lines.map(({ s, d, dashed, sparse, values, y }) => (
          <g key={s.key}>
            <path d={d} fill="none" stroke={s.color} strokeWidth={s.invert ? 2.5 : 2} strokeLinejoin="round" />
            {dashed && <path d={dashed} fill="none" stroke={s.color} strokeWidth={2} strokeDasharray="2 4" />}
            {sparse &&
              values.map((v, i) =>
                v != null ? (
                  <circle key={i} cx={x(i)} cy={y(v)} r={4} fill={s.color} stroke="#fff" strokeWidth={1.5} />
                ) : null
              )}
          </g>
        ))}

        {hover != null && (
          <g>
            <line x1={hoverX} x2={hoverX} y1={padTop} y2={padTop + chartH} stroke="currentColor" strokeDasharray="2 2" strokeOpacity={0.4} />
            {lines.map(({ s, values, y }) =>
              values[hover] != null ? (
                <circle key={s.key} cx={hoverX} cy={y(values[hover] as number)} r={4} fill={s.color} />
              ) : null
            )}
          </g>
        )}
      </svg>

      {hover != null && (
        <Box
          position="absolute"
          top="8px"
          left={`${tooltipLeft}px`}
          background="neutral0"
          shadow="popupShadow"
          hasRadius
          padding={3}
          style={{ pointerEvents: 'none', minWidth: 170, zIndex: 1 }}
        >
          <Typography variant="pi" fontWeight="bold" textColor="neutral800" tag="p">
            {tooltipTitle(data[hover])}
          </Typography>
          {hourly && (
            <Typography variant="pi" textColor="neutral600" tag="p">
              {utcOffset(data[hover].date)}
            </Typography>
          )}
          {lines.map(({ s, values }) => (
            <Flex key={s.key} justifyContent="space-between" gap={4} paddingTop={1}>
              <Flex gap={2} alignItems="center">
                <span style={{ width: 8, height: 8, borderRadius: 4, background: s.color, display: 'inline-block' }} />
                <Typography variant="pi" textColor="neutral600">
                  {s.label}
                </Typography>
              </Flex>
              <Typography variant="pi" fontWeight="semiBold" textColor="neutral800">
                {s.format(values[hover])}
              </Typography>
            </Flex>
          ))}
        </Box>
      )}
    </Box>
  );
};
