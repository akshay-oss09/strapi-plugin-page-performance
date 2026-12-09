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
}

const PAD = { top: 16, right: 16, bottom: 28, left: 16 };

/**
 * Multi-series line chart. Every series gets its own vertical scale (like
 * Search Console), so clicks and impressions are both readable on one chart.
 */
export const TrendChart = ({ data, series, height = 260 }: TrendChartProps) => {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(800);
  const [hover, setHover] = useState<number | null>(null);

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
    ? 'No data for this period yet.'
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
    new Date(iso).toLocaleDateString('en-US', { month: 'numeric', day: 'numeric', year: '2-digit' });
  const tooltipTitle = (p: TrendPoint) =>
    `${hourly ? `${formatDay(p.date.slice(0, 10), true)}, ${timeOf(p.date)}` : formatDay(p.date, true)}${
      p.partial ? ' (partial)' : ''
    }`;

  const chartW = width - PAD.left - PAD.right;
  const chartH = height - PAD.top - padBottom;
  const x = (i: number) => PAD.left + (data.length === 1 ? chartW / 2 : (i / (data.length - 1)) * chartW);

  const lines = series.map((s) => {
    const values = data.map((d) => (d[s.key] as number | null | undefined) ?? null);
    const nums = values.filter((v): v is number => v != null);
    const max = nums.length ? Math.max(...nums) : 0;
    const min = s.invert && nums.length ? Math.min(...nums) : 0;
    const span = max - min || 1;
    const y = (v: number) => {
      const ratio = (v - min) / span;
      // Inverted series (average position) use the top 80% of the chart, so its worst value
      // never lands on the bottom edge where the 0-lines of clicks/impressions/CTR run.
      if (s.invert) return PAD.top + chartH * 0.06 + ratio * chartH * 0.74;
      return PAD.top + (1 - ratio) * chartH * 0.92 + chartH * 0.04;
    };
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
    const sparse = nums.length < values.length;
    return { s, values, y, d, dashed, sparse };
  });

  // Evenly spaced axis labels: as many as fit (about one per 80px), up to 12
  const labelCount = Math.min(12, Math.max(2, Math.floor(chartW / (hourly ? 80 : 90))));
  const labelEvery = Math.max(1, Math.ceil(data.length / labelCount));

  const onMove = (e: MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - rect.left - PAD.left;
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
        {[0, 0.25, 0.5, 0.75, 1].map((r) => (
          <line
            key={r}
            x1={PAD.left}
            x2={width - PAD.right}
            y1={PAD.top + r * chartH}
            y2={PAD.top + r * chartH}
            stroke="currentColor"
            strokeOpacity={0.1}
          />
        ))}

        {data.map((d, i) =>
          // skip a label that would collide with the always-shown last one
          (i % labelEvery === 0 && data.length - 1 - i >= labelEvery / 2) || i === data.length - 1 ? (
            <text
              key={d.date}
              x={x(i)}
              y={hourly ? height - 24 : height - 8}
              fontSize={11}
              textAnchor={i === 0 ? 'start' : i === data.length - 1 ? 'end' : 'middle'}
              fill="currentColor"
              opacity={0.6}
            >
              {hourly ? timeOf(d.date) : formatDay(d.date)}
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
            <line x1={hoverX} x2={hoverX} y1={PAD.top} y2={PAD.top + chartH} stroke="currentColor" strokeDasharray="2 2" strokeOpacity={0.4} />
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
