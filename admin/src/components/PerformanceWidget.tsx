/**
 * "Page Performance" card on the Strapi Home page.
 * Clicking anywhere on it opens the full Page Performance screen.
 */
import { useEffect, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Box, Button, Flex, Loader, Typography } from '@strapi/design-system';
import { ArrowClockwise, ArrowRight, ChartCircle, WarningCircle } from '@strapi/icons';
import { useFetchClient } from '@strapi/admin/strapi-admin';
import { useNavigate } from 'react-router-dom';
import { Change } from './Change';
import {
  PLUGIN_ID,
  PLUGIN_PATH,
  formatDay,
  formatNumber,
  formatPercent,
  formatPosition,
  type DateRange,
  type Errors,
  type Status,
  type Summary,
} from '../utils/format';

interface WidgetData {
  status: Status;
  errors: Errors;
  dateRange: DateRange;
  summary: Summary;
  topPages: {
    path: string;
    title: string;
    clicks: number;
    impressions: number;
    position: number | null;
  }[];
  topQueries: {
    query: string;
    clicks: number;
    impressions: number;
    position: number | null;
  }[];
}

// Search Console's own metric colours, so the card reads like the GSC report.
const COLORS = {
  clicks: '#4285f4',
  impressions: '#5e35b1',
  ctr: '#00897b',
  position: '#e8710a',
};

const Panel = ({ title, children }: { title: string; children: ReactNode }) => (
  <Flex direction="column" alignItems="stretch" gap={1} style={{ minWidth: 0 }}>
    <Typography variant="sigma" textColor="neutral600">
      {title}
    </Typography>
    {children}
  </Flex>
);

interface RankRow {
  key: string;
  label: string;
  value: string;
  color: string;
}

const RankList = ({ rows, empty }: { rows: RankRow[]; empty: string }) =>
  rows.length ? (
    <Flex direction="column" alignItems="stretch" gap={0}>
      {rows.map((r, i) => (
        <Flex
          key={r.key}
          justifyContent="space-between"
          alignItems="center"
          gap={3}
          style={{
            minWidth: 0,
            padding: '5px 0',
            borderTop: i ? '1px solid rgba(128,128,128,0.15)' : undefined,
          }}
        >
          <Flex gap={2} alignItems="center" style={{ minWidth: 0 }}>
            <Typography variant="pi" fontWeight="bold" textColor="neutral500" style={{ width: 14, flexShrink: 0 }}>
              {i + 1}
            </Typography>
            <Typography variant="pi" textColor="neutral800" ellipsis title={r.label} style={{ minWidth: 0 }}>
              {r.label}
            </Typography>
          </Flex>
          <span
            style={{
              flexShrink: 0,
              whiteSpace: 'nowrap',
              fontSize: 12,
              fontWeight: 600,
              padding: '2px 8px',
              borderRadius: 10,
              color: r.color,
              background: `${r.color}1f`,
            }}
          >
            {r.value}
          </span>
        </Flex>
      ))}
    </Flex>
  ) : (
    <Typography variant="pi" textColor="neutral500">
      {empty}
    </Typography>
  );

const Metric = ({
  label,
  value,
  change,
  color,
}: {
  label: string;
  value: string;
  change?: ReactNode;
  color: string;
}) => (
  <Box
    hasRadius
    paddingTop={2}
    paddingBottom={2}
    paddingLeft={3}
    paddingRight={3}
    style={{
      lineHeight: 1.2,
      // Light tint of the metric colour, outlined, with a solid accent along the bottom
      background: `${color}14`,
      border: `1px solid ${color}59`,
      borderTop: `3px solid ${color}`,
    }}
  >
    <Flex direction="column" alignItems="flex-start" gap={0}>
      <Typography variant="sigma" style={{ color }}>
        {label}
      </Typography>
      <Typography variant="beta" fontWeight="bold" textColor="neutral800">
        {value}
      </Typography>
      {change ?? <Typography variant="pi">&nbsp;</Typography>}
    </Flex>
  </Box>
);

export const PerformanceWidget = ({ columnWidth = 12 }: { columnWidth?: number }) => {
  const { get } = useFetchClient();
  const navigate = useNavigate();
  const [data, setData] = useState<WidgetData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await get(`/${PLUGIN_ID}/summary?days=28`);
      setData(res.data.data);
    } catch (err: any) {
      setError(err?.message || 'Failed to load page performance');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  if (loading) {
    return (
      <Flex height="100%" justifyContent="center" alignItems="center">
        <Loader small>Loading page performance…</Loader>
      </Flex>
    );
  }

  if (error) {
    return (
      <Flex direction="column" height="100%" justifyContent="center" alignItems="center" gap={2}>
        <WarningCircle fill="#d02b20" width="24px" height="24px" />
        <Typography variant="pi" textColor="neutral600">
          {error}
        </Typography>
        <Button variant="tertiary" size="S" startIcon={<ArrowClockwise />} onClick={load}>
          Retry
        </Button>
      </Flex>
    );
  }

  const status = data?.status;
  const hasGsc = Boolean(status?.gsc && !data?.errors.gsc);

  if (!hasGsc) {
    const message = data?.errors.gsc || 'Connect Google Search Console to see clicks and rankings here.';
    return (
      <Flex direction="column" height="100%" justifyContent="center" alignItems="center" gap={3} padding={3}>
        <ChartCircle fill="#4945ff" width="32px" height="32px" />
        <Typography variant="pi" textColor="neutral600" textAlign="center">
          {message}
        </Typography>
        <Button variant="secondary" size="S" endIcon={<ArrowRight />} onClick={() => navigate(PLUGIN_PATH)}>
          Set up
        </Button>
      </Flex>
    );
  }

  const s = data!.summary;
  const metrics = [
    <Metric
      key="c"
      label="Clicks"
      color={COLORS.clicks}
      value={formatNumber(s.clicks)}
      change={<Change value={s.clicksChange} />}
    />,
    <Metric
      key="i"
      label="Impressions"
      color={COLORS.impressions}
      value={formatNumber(s.impressions)}
      change={<Change value={s.impressionsChange} />}
    />,
    <Metric
      key="ctr"
      label="CTR"
      color={COLORS.ctr}
      value={formatPercent(s.ctr, 2)}
      change={<Change value={s.ctrChange} suffix=" pts" />}
    />,
    <Metric
      key="p"
      label="Avg position"
      color={COLORS.position}
      value={formatPosition(s.position)}
      change={<Change value={s.positionChange} invert suffix="" />}
    />,
  ];

  const wide = columnWidth >= 8;
  // The widget body is a fixed 261px (set by Strapi); narrow cards get less so nothing scrolls.
  const pages = data!.topPages.slice(0, wide ? 3 : 2);
  const queries = data!.topQueries.slice(0, 3);
  // Show clicks when there are any, otherwise impressions; the badge colour says which.
  const badge = (r: { clicks: number; impressions: number }) =>
    r.clicks > 0
      ? { value: `${formatNumber(r.clicks)} clicks`, color: COLORS.clicks }
      : {
          value: `${formatNumber(r.impressions)} impr.`,
          color: COLORS.impressions,
        };

  const pagesPanel = (
    <Panel title="Top pages">
      <RankList
        empty="No pages with impressions yet."
        rows={pages.map((p) => ({ key: p.path, label: p.path, ...badge(p) }))}
      />
    </Panel>
  );
  const queriesPanel = (
    <Panel title="Top search queries">
      <RankList
        empty={data!.errors.queries || 'No queries with impressions yet.'}
        rows={queries.map((q) => ({
          key: q.query,
          label: q.query,
          ...badge(q),
        }))}
      />
    </Panel>
  );

  return (
    <Flex
      direction="column"
      alignItems="stretch"
      justifyContent="space-between"
      gap={2}
      height="100%"
      role="link"
      tabIndex={0}
      aria-label="Open Page Performance"
      style={{ cursor: 'pointer', overflow: 'hidden', boxSizing: 'border-box' }}
      onClick={() => navigate(PLUGIN_PATH)}
      onKeyDown={(e: KeyboardEvent) => {
        if (e.key === 'Enter' || e.key === ' ') navigate(PLUGIN_PATH);
      }}
    >
      <Box
        style={{
          display: 'grid',
          gridTemplateColumns: `repeat(${wide ? 4 : 2}, minmax(0, 1fr))`,
          gap: 8,
        }}
      >
        {metrics}
      </Box>

      <Box
        style={{
          display: 'grid',
          gridTemplateColumns: wide ? 'repeat(2, minmax(0, 1fr))' : 'minmax(0, 1fr)',
          gap: 32,
          marginTop: 4,
        }}
      >
        {pagesPanel}
        {wide && queriesPanel}
      </Box>

      {wide && (
        <Typography variant="pi" textColor="neutral500">
          Last {data!.dateRange.days} days · until {formatDay(data!.dateRange.endDate)} · vs previous period
        </Typography>
      )}
    </Flex>
  );
};

export default PerformanceWidget;
