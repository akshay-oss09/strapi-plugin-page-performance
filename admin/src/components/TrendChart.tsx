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
    const ro = new ResizeObserver(([entry]) => setWidth(Math.max(entry.contentRect.width, 200)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  if (!data.length) {
    return (
      <Flex height={`${height}px`} justifyContent="center" alignItems="center">
        <Typography textColor="neutral600">No data for this period yet.</Typography>
      </Flex>
    );
  }
  if (!series.length) {
    return (
      <Flex height={`${height}px`} justifyContent="center" alignItems="center">
        <Typography textColor="neutral600">Select a metric above to show it on the chart.</Typography>
      </Flex>
    );
  }

  const chartW = width - PAD.left - PAD.right;
  const chartH = height - PAD.top - PAD.bottom;
  const x = (i: number) => PAD.left + (data.length === 1 ? chartW / 2 : (i / (data.length - 1)) * chartW);

  const lines = series.map((s) => {
    const values = data.map((d) => (d[s.key] as number | null | undefined) ?? null);
    const nums = values.filter((v): v is number => v != null);
    const max = nums.length ? Math.max(...nums) : 0;
    const min = s.invert && nums.length ? Math.min(...nums) : 0;
    const span = max - min || 1;
    const y = (v: number) => {
      const ratio = (v - min) / span;
      return PAD.top + (s.invert ? ratio : 1 - ratio) * chartH * 0.92 + chartH * 0.04;
    };
    let d = '';
    values.forEach((v, i) => {
      if (v == null) return;
      d += `${d === '' || values[i - 1] == null ? 'M' : 'L'}${x(i).toFixed(1)},${y(v).toFixed(1)}`;
    });
    return { s, values, y, d };
  });

  // ~6 evenly spaced date labels
  const labelEvery = Math.max(1, Math.ceil(data.length / 6));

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
          i % labelEvery === 0 || i === data.length - 1 ? (
            <text
              key={d.date}
              x={x(i)}
              y={height - 8}
              fontSize={11}
              textAnchor={i === 0 ? 'start' : i === data.length - 1 ? 'end' : 'middle'}
              fill="currentColor"
              opacity={0.6}
            >
              {formatDay(d.date)}
            </text>
          ) : null
        )}

        {lines.map(({ s, d }) => (
          <path key={s.key} d={d} fill="none" stroke={s.color} strokeWidth={2} strokeLinejoin="round" />
        ))}

        {hover != null && (
          <g>
            <line x1={hoverX} x2={hoverX} y1={PAD.top} y2={PAD.top + chartH} stroke="currentColor" strokeOpacity={0.3} />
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
            {formatDay(data[hover].date, true)}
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
