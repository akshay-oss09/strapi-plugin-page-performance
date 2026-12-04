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
  topPages: { path: string; title: string; clicks: number; impressions: number }[];
}

const Metric = ({ label, value, change }: { label: string; value: string; change?: ReactNode }) => (
  <Box background="neutral100" hasRadius padding={3}>
    <Flex direction="column" alignItems="flex-start" gap={1}>
      <Typography variant="sigma" textColor="neutral600">
        {label}
      </Typography>
      <Typography variant="beta" fontWeight="bold" textColor="neutral800">
        {value}
      </Typography>
      {change ?? <Typography variant="pi">&nbsp;</Typography>}
    </Flex>
  </Box>
);

export const PerformanceWidget = () => {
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
    <Metric key="c" label="Clicks" value={formatNumber(s.clicks)} change={<Change value={s.clicksChange} />} />,
    <Metric key="i" label="Impressions" value={formatNumber(s.impressions)} change={<Change value={s.impressionsChange} />} />,
    <Metric key="ctr" label="CTR" value={formatPercent(s.ctr, 2)} change={<Change value={s.ctrChange} suffix=" pts" />} />,
    <Metric key="p" label="Avg position" value={formatPosition(s.position)} change={<Change value={s.positionChange} invert suffix="" />} />,
  ];

  const top = data!.topPages[0];

  return (
    <Flex
      direction="column"
      alignItems="stretch"
      justifyContent="space-between"
      height="100%"
      gap={3}
      role="link"
      tabIndex={0}
      aria-label="Open Page Performance"
      style={{ cursor: 'pointer' }}
      onClick={() => navigate(PLUGIN_PATH)}
      onKeyDown={(e: KeyboardEvent) => {
        if (e.key === 'Enter' || e.key === ' ') navigate(PLUGIN_PATH);
      }}
    >
      <Box style={{ display: 'grid', gridTemplateColumns: `repeat(${metrics.length}, minmax(0, 1fr))`, gap: 8 }}>
        {metrics}
      </Box>

      {top && (
        <Flex justifyContent="space-between" gap={2}>
          <Typography variant="pi" textColor="neutral600" ellipsis>
            Top page:{' '}
            <Typography variant="pi" fontWeight="semiBold" textColor="neutral800">
              {top.path}
            </Typography>
          </Typography>
          <Typography variant="pi" textColor="neutral600" style={{ whiteSpace: 'nowrap' }}>
            {top.clicks > 0 ? `${formatNumber(top.clicks)} clicks` : `${formatNumber(top.impressions)} impressions`}
          </Typography>
        </Flex>
      )}

      <Typography variant="pi" textColor="neutral500">
        Last {data!.dateRange.days} days · until {formatDay(data!.dateRange.endDate)} · vs previous period
      </Typography>
    </Flex>
  );
};

export default PerformanceWidget;
