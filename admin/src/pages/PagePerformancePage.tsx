/**
 * Page Performance — laid out like the Google Search Console "Performance" report:
 * date range + search type + filters, toggleable metric tiles over a chart,
 * and Queries / Pages / Countries / Devices / Search appearance / Days tabs.
 */
import {
  forwardRef,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type ChangeEvent,
  type ReactNode,
} from 'react';
import {
  Alert,
  Box,
  Button,
  Flex,
  IconButton,
  Popover,
  SingleSelect,
  SingleSelectOption,
  TextInput,
  Typography,
} from '@strapi/design-system';
import {
  ArrowClockwise,
  CaretDown,
  CaretUp,
  Check,
  ChevronLeft,
  ChevronRight,
  Cross,
  Download,
  Plus,
  Search,
} from '@strapi/icons';
import { Layouts, Page, useFetchClient } from '@strapi/admin/strapi-admin';
import { Change } from '../components/Change';
import { GscLoader } from '../components/GscLoader';
import { MetricCard } from '../components/MetricCard';
import { AddFilterModal } from '../components/AddFilterModal';
import { DateRangeModal } from '../components/DateRangeModal';
import { TrendChart, type Series } from '../components/TrendChart';
import { PLUGIN_ID, formatDay, formatNumber, formatPercent, formatPosition } from '../utils/format';
import {
  FILTER_DIMENSIONS,
  METRIC_COLORS,
  RANGE_BUTTONS,
  RANGE_MORE,
  TABS,
  filterLabel,
  groupTrend,
  rowLabel,
  timeAgo,
  parseCustomRange,
  type Dimension,
  type FilterDimension,
  type Granularity,
  type MetricKey,
  type Report,
  type ReportFilter,
  type ReportTable,
  type TableRow,
} from '../utils/report';
import { EXPORT_DIMENSIONS, buildSheets } from '../utils/exportReport';
import { downloadWorkbook } from '../utils/xlsx';

const SERIES: (Series & { key: MetricKey })[] = [
  {
    key: 'clicks',
    label: 'Clicks',
    color: METRIC_COLORS.clicks,
    format: formatNumber,
  },
  {
    key: 'impressions',
    label: 'Impressions',
    color: METRIC_COLORS.impressions,
    format: formatNumber,
  },
  {
    key: 'ctr',
    label: 'CTR',
    color: METRIC_COLORS.ctr,
    format: (n) => formatPercent(n, 2),
  },
  {
    key: 'position',
    label: 'Position',
    color: METRIC_COLORS.position,
    format: formatPosition,
    invert: true,
  },
];

const METRIC_FORMAT: Record<MetricKey, (n: number | null) => string> = {
  clicks: formatNumber,
  impressions: formatNumber,
  ctr: (n) => formatPercent(n, 2),
  position: formatPosition,
};

// "+ Add filter" menu, as in Search Console
const FILTER_MENU = FILTER_DIMENSIONS.filter((d) => d.value !== 'searchAppearance');

const fmtHour = (iso: string) =>
  new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

const ROWS_PER_PAGE = [10, 25, 50, 100];

// How often the open screen asks the server for newer data.
const AUTO_REFRESH_MS = 5 * 60 * 1000;

// Number colours of the metric columns, as in Search Console.
const CELL_COLORS: Partial<Record<MetricKey, string>> = {
  clicks: '#1a73e8',
  impressions: '#7b1fa2',
  ctr: METRIC_COLORS.ctr,
  position: METRIC_COLORS.position,
};

/* ------------------------------------------------------------------ small pieces */

/** "Last update: 4.5 hours ago", recounted every minute; hovering shows the exact time. */
const LastUpdate = ({ at }: { at: string }) => {
  const [, setTick] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => setTick((n) => n + 1), 60 * 1000);
    return () => window.clearInterval(id);
  }, []);
  return (
    <Typography variant="omega" textColor="neutral600" title={`Search Console has data up to ${fmtHour(at)}`}>
      Last update: {timeAgo(at)}
    </Typography>
  );
};

const SetupHelp = ({ email }: { email: string | null }) => (
  <Box background="neutral0" hasRadius shadow="tableShadow" padding={6}>
    <Typography variant="beta" tag="h2">
      Connect Google Search Console
    </Typography>
    <Box paddingTop={3}>
      <Typography tag="p" textColor="neutral700">
        Add these to the Strapi <code>.env</code> file and restart Strapi:
      </Typography>
      <Box background="neutral100" hasRadius padding={4} marginTop={3}>
        <Typography tag="pre" variant="pi" style={{ whiteSpace: 'pre-wrap', fontFamily: 'monospace' }}>
          {`GSC_SITE_URL=https://www.your-site.com/      # or sc-domain:your-site.com
WEBSITE_URL=https://www.your-site.com
GOOGLE_SERVICE_ACCOUNT_JSON='{"type":"service_account",...}'`}
        </Typography>
      </Box>
      <Typography tag="p" textColor="neutral700" style={{ marginTop: 12 }}>
        Then give the service account {email ? <b>{email}</b> : 'email'} access: in Search Console add it under Settings
        → Users and permissions (Restricted is enough).
      </Typography>
    </Box>
  </Box>
);

interface SegmentProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  selected: boolean;
  first?: boolean;
  last?: boolean;
}

/** One button of the GSC-style segmented controls (forwards its ref so it can open a popover). */
const Segment = forwardRef<HTMLButtonElement, SegmentProps>(
  ({ selected, first, last, children, style, ...rest }, ref) => (
    <button
      ref={ref}
      type="button"
      aria-pressed={selected}
      {...rest}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 6,
        height: 36,
        padding: '0 14px',
        fontSize: 14,
        cursor: 'pointer',
        border: '1px solid #c0c0cf',
        borderLeftWidth: first ? 1 : 0,
        borderRadius: `${first ? 8 : 0}px ${last ? 8 : 0}px ${last ? 8 : 0}px ${first ? 8 : 0}px`,
        background: selected ? '#d3e3fd' : 'transparent',
        color: selected ? '#0b57d0' : 'inherit',
        fontWeight: selected ? 600 : 400,
        whiteSpace: 'nowrap',
        ...style,
      }}
    >
      {selected && <Check width="12px" height="12px" />}
      {children}
    </button>
  ),
);
Segment.displayName = 'Segment';

/** Button that opens a small action list ("+ Add filter"). */
const MenuSegment = ({
  label,
  options,
  onSelect,
}: {
  label: ReactNode;
  options: { value: string; label: string }[];
  onSelect: (value: string) => void;
}) => {
  const [open, setOpen] = useState(false);
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger>
        <Segment selected={false} first last>
          {label}
        </Segment>
      </Popover.Trigger>
      <Popover.Content>
        <Flex direction="column" alignItems="stretch" padding={1} style={{ minWidth: 180 }}>
          {options.map((o) => (
            <button
              key={o.value}
              type="button"
              onClick={() => {
                onSelect(o.value);
                setOpen(false);
              }}
              style={{
                padding: '8px 12px',
                background: 'none',
                border: 0,
                borderRadius: 4,
                cursor: 'pointer',
                textAlign: 'left',
                fontSize: 14,
                color: 'inherit',
              }}
            >
              {o.label}
            </button>
          ))}
        </Flex>
      </Popover.Content>
    </Popover.Root>
  );
};

const FilterChip = ({ label, onRemove }: { label: string; onRemove: () => void }) => (
  <Flex
    gap={2}
    alignItems="center"
    style={{
      height: 36,
      padding: '0 8px 0 14px',
      borderRadius: 8,
      background: '#d3e3fd',
      color: '#0b57d0',
      fontSize: 14,
      maxWidth: 360,
    }}
  >
    <Typography variant="omega" ellipsis style={{ color: '#0b57d0' }} title={label}>
      {label}
    </Typography>
    <button
      type="button"
      aria-label={`Remove filter ${label}`}
      onClick={onRemove}
      style={{
        background: 'none',
        border: 0,
        cursor: 'pointer',
        display: 'flex',
        color: '#0b57d0',
        padding: 2,
      }}
    >
      <Cross width="10px" height="10px" />
    </button>
  </Flex>
);

/* ------------------------------------------------------------------ page */

const PagePerformancePage = () => {
  const { get } = useFetchClient();

  // Report state
  const [days, setDays] = useState('28');
  const [rangeOpen, setRangeOpen] = useState(false);
  const [filters, setFilters] = useState<ReportFilter[]>([]);
  const [granularity, setGranularity] = useState<Granularity>('daily');
  const [active, setActive] = useState<Record<MetricKey, boolean>>({
    clicks: true,
    impressions: true,
    ctr: false,
    position: false,
  });

  const [report, setReport] = useState<Report | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Table state
  const [tab, setTab] = useState<Dimension>('query');
  const [table, setTable] = useState<ReportTable | null>(null);
  const [tableLoading, setTableLoading] = useState(false);
  const [tableSearch, setTableSearch] = useState('');
  const [sort, setSort] = useState<{ key: MetricKey | 'key'; desc: boolean }>({
    key: 'clicks',
    desc: true,
  });
  const [pageIndex, setPageIndex] = useState(0);
  const [pageSize, setPageSize] = useState(10);

  // Dimension picked from the "+ Add filter" menu; the value dialog is open while it is set.
  const [filterDimension, setFilterDimension] = useState<FilterDimension | null>(null);

  const filtersParam = encodeURIComponent(JSON.stringify(filters));
  const query = `days=${days}&filters=${filtersParam}`;

  // `silent` = background auto-refresh: no spinners, and what is on screen stays if it fails.
  const loadReport = async (refresh = false, silent = false) => {
    try {
      if (!silent) {
        refresh ? setRefreshing(true) : setLoading(true);
        setLoadError(null);
      }
      const res = await get(`/${PLUGIN_ID}/report?${query}${refresh ? '&refresh=true' : ''}`);
      setReport(res.data.data);
      return true;
    } catch (err: any) {
      if (!silent) setLoadError(err?.message || 'Failed to load page performance');
      return false;
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  // Only the latest table request may update the table (tabs can be switched mid-request).
  const tableRequest = useRef(0);

  const loadTable = async (silent = false) => {
    const request = ++tableRequest.current;
    try {
      if (!silent) setTableLoading(true);
      const res = await get(`/${PLUGIN_ID}/report/table?${query}&dimension=${tab}`);
      if (request === tableRequest.current) setTable(res.data.data);
    } catch (err: any) {
      if (silent || request !== tableRequest.current) return;
      setTable({
        dimension: tab,
        rows: [],
        errors: { gsc: err?.message || 'Failed to load table' },
      });
    } finally {
      if (request === tableRequest.current) setTableLoading(false);
    }
  };

  useEffect(() => {
    loadReport();
  }, [query]);

  useEffect(() => {
    loadTable();
  }, [query, tab]);

  useEffect(() => {
    const id = window.setInterval(async () => {
      if (await loadReport(false, true)) loadTable(true);
    }, AUTO_REFRESH_MS);
    return () => window.clearInterval(id);
  }, [query, tab]);

  useEffect(() => setPageIndex(0), [query, tab, tableSearch, sort, pageSize]);
  useEffect(() => {
    setSort(tab === 'date' ? { key: 'key', desc: true } : { key: 'clicks', desc: true });
    setTableSearch('');
  }, [tab]);

  const refresh = async () => {
    if (await loadReport(true)) loadTable();
  };

  const addFilter = (f: ReportFilter) =>
    setFilters((list) => [...list.filter((x) => !(x.dimension === f.dimension && x.operator === f.operator)), f]);

  // As in Search Console, the last selected metric stays on: the chart is never empty.
  const toggleMetric = (key: MetricKey) =>
    setActive((a) => {
      const next = { ...a, [key]: !a[key] };
      return Object.values(next).some(Boolean) ? next : a;
    });

  /* ---- derived */

  const status = report?.status;
  const notConfigured = status && !status.gsc;
  const s = report?.summary || {};
  const hourly = Boolean(report?.dateRange.hourly);
  const chartData = useMemo(
    () => (hourly ? report?.trend || [] : groupTrend(report?.trend || [], granularity)),
    [report, granularity, hourly],
  );
  const activeSeries = SERIES.filter((x) => active[x.key]);
  const metricColumns = SERIES.filter((x) => active[x.key]);
  const tabInfo = TABS.find((t) => t.value === tab)!;

  const rows = useMemo(() => {
    let list = table?.rows || [];
    const q = tableSearch.trim().toLowerCase();
    if (q) list = list.filter((r) => `${r.key} ${rowLabel(tab, r.key)}`.toLowerCase().includes(q));
    const dir = sort.desc ? -1 : 1;
    return [...list].sort((a, b) => {
      if (sort.key === 'key') return a.key.localeCompare(b.key) * dir;
      const av = a[sort.key];
      const bv = b[sort.key];
      if (av == null && bv == null) return 0;
      if (av == null) return 1;
      if (bv == null) return -1;
      return (av - bv) * dir;
    });
  }, [table, tableSearch, sort, tab]);

  const pageCount = Math.max(1, Math.ceil(rows.length / pageSize));
  const visible = rows.slice(pageIndex * pageSize, (pageIndex + 1) * pageSize);

  const onRowClick = (r: TableRow) => {
    if (tab === 'date') return;
    addFilter({ dimension: tab, operator: 'equals', expression: r.key });
  };

  // Every tab is fetched, so the file is complete whichever tab is open.
  const exportExcel = async () => {
    if (!report) return;
    try {
      setExporting(true);
      setLoadError(null);
      const tables = await Promise.all(
        EXPORT_DIMENSIONS.map(async (dimension) => {
          const res = await get(`/${PLUGIN_ID}/report/table?${query}&dimension=${dimension}`);
          const data: ReportTable = res.data.data;
          if (data.errors?.gsc) throw new Error(data.errors.gsc);
          return [dimension, data.rows] as const;
        }),
      );
      const site = (report.status.siteUrl || 'site').replace(/^(sc-domain:|https?:\/\/)/, '').replace(/\/+$/, '').replace(/\//g, '-');
      await downloadWorkbook(
        buildSheets(report, Object.fromEntries(tables), filters, days),
        `${site}-Performance-${report.dateRange.startDate}-to-${report.dateRange.endDate}.xlsx`,
      );
    } catch (err: any) {
      setLoadError(err?.message || 'Could not export the report');
    } finally {
      setExporting(false);
    }
  };

  const sortBy = (key: MetricKey | 'key') =>
    setSort((cur) => (cur.key === key ? { key, desc: !cur.desc } : { key, desc: key !== 'key' && key !== 'position' }));

  const HeaderCell = ({
    k,
    label,
    align = 'right',
  }: {
    k: MetricKey | 'key';
    label: string;
    align?: 'left' | 'right';
  }) => (
    <th
      style={{
        textAlign: align,
        padding: '12px 16px',
        fontWeight: 400,
        whiteSpace: 'nowrap',
      }}
    >
      <button
        type="button"
        onClick={() => sortBy(k)}
        style={{
          background: 'none',
          border: 0,
          padding: 0,
          cursor: 'pointer',
          display: 'inline-flex',
          alignItems: 'center',
          gap: 4,
          flexDirection: align === 'right' ? 'row-reverse' : 'row',
        }}
      >
        <Typography variant="sigma" textColor={sort.key === k ? 'neutral800' : 'neutral600'} style={{ fontSize: 13 }}>
          {label}
        </Typography>
        {sort.key === k && (sort.desc ? <CaretDown width="10px" /> : <CaretUp width="10px" />)}
      </button>
    </th>
  );

  if (loading && !report)
    return (
      <Flex justifyContent="center" alignItems="center" height="60vh">
        <GscLoader />
      </Flex>
    );

  const custom = parseCustomRange(days);
  const moreLabel = custom
    ? `${formatDay(custom.start)} – ${formatDay(custom.end, true)}`
    : RANGE_MORE.find((r) => r.value === days)?.label;

  return (
    <Page.Main>
      <Page.Title>Performance</Page.Title>
      <Layouts.Header
        title="Performance"
        primaryAction={
          <Flex gap={2}>
            <Button variant="tertiary" startIcon={<Download />} onClick={exportExcel} loading={exporting} disabled={!report || loading || Boolean(notConfigured)}>
              Export
            </Button>
            <Button variant="secondary" startIcon={<ArrowClockwise />} onClick={refresh} loading={refreshing}>
              Refresh
            </Button>
          </Flex>
        }
      />
      <Layouts.Content>
        {/* position: relative keeps screen-reader-only labels (absolutely positioned) inside this
            area; otherwise they extend the page and leave an empty band below the table. */}
        <Flex direction="column" alignItems="stretch" gap={5} position="relative">
          {loadError && (
            <Alert variant="danger" title="Something went wrong" closeLabel="Close">
              {loadError}
            </Alert>
          )}
          {report?.errors.gsc && (
            <Alert variant="danger" title="Search Console" closeLabel="Close">
              {report.errors.gsc}
            </Alert>
          )}

          {notConfigured ? (
            <SetupHelp email={status?.serviceAccountEmail ?? null} />
          ) : (
            report && (
              <>
                {/* ---- toolbar: date range · search type · filters */}
                <Flex justifyContent="space-between" alignItems="center" gap={3} wrap="wrap">
                  <Flex gap={3} alignItems="center" wrap="wrap">
                    <Flex>
                      {RANGE_BUTTONS.map((r, i) => (
                        <Segment
                          key={r.value}
                          first={i === 0}
                          selected={days === r.value}
                          onClick={() => setDays(r.value)}
                        >
                          {r.label}
                        </Segment>
                      ))}
                      <Segment last selected={Boolean(moreLabel)} onClick={() => setRangeOpen(true)}>
                        {moreLabel ?? 'More'} <CaretDown width="10px" height="10px" />
                      </Segment>
                    </Flex>

                    {filters.map((f, i) => (
                      <FilterChip
                        key={`${f.dimension}-${f.operator}-${i}`}
                        label={filterLabel(f)}
                        onRemove={() => setFilters((l) => l.filter((_, j) => j !== i))}
                      />
                    ))}

                    <MenuSegment
                      label={
                        <>
                          <Plus width="12px" height="12px" /> Add filter
                        </>
                      }
                      options={FILTER_MENU}
                      onSelect={(d) => setFilterDimension(d as FilterDimension)}
                    />

                    {(filters.length > 0 || days !== '28') && (
                      <button
                        type="button"
                        onClick={() => {
                          setFilters([]);
                          setDays('28');
                        }}
                        style={{
                          background: 'none',
                          border: 0,
                          cursor: 'pointer',
                          color: '#0b57d0',
                          fontSize: 14,
                          fontWeight: 600,
                        }}
                      >
                        Reset filters
                      </button>
                    )}
                    {(loading || refreshing) && <GscLoader size={20} />}
                  </Flex>
                  {report.dataUpdatedAt && <LastUpdate at={report.dataUpdatedAt} />}
                </Flex>

                {/* ---- metric tiles + chart */}
                <Box background="neutral0" hasRadius shadow="tableShadow" style={{ overflow: 'hidden' }}>
                  <Flex justifyContent="space-between" alignItems="flex-start" gap={3}>
                    <Box
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(4, minmax(150px, 190px))',
                      }}
                    >
                      <MetricCard
                        label="Total clicks"
                        help={{
                          term: 'Total clicks',
                          text: 'is how many times a user clicked through to your site. How this is counted depends on the search result type.',
                          link: 'https://support.google.com/webmasters/answer/7042828',
                        }}
                        value={formatNumber(s.clicks)}
                        color={METRIC_COLORS.clicks}
                        active={active.clicks}
                        onToggle={() => toggleMetric('clicks')}
                        change={(on) => <Change value={s.clicksChange} color={on ? '#fff' : undefined} />}
                      />
                      <MetricCard
                        label="Total impressions"
                        help={{
                          term: 'Total impressions',
                          text: 'is how many times a user saw a link to your site in search results. This is calculated differently for images and other search result types, depending on whether or not the result was scrolled into view.',
                          link: 'https://support.google.com/webmasters/answer/7042828',
                        }}
                        value={formatNumber(s.impressions)}
                        color={METRIC_COLORS.impressions}
                        active={active.impressions}
                        onToggle={() => toggleMetric('impressions')}
                        change={(on) => <Change value={s.impressionsChange} color={on ? '#fff' : undefined} />}
                      />
                      <MetricCard
                        label="Average CTR"
                        help={{
                          term: 'Average click-through rate (CTR)',
                          text: 'is the percentage of impressions that resulted in a click.',
                        }}
                        value={formatPercent(s.ctr, 1)}
                        color={METRIC_COLORS.ctr}
                        active={active.ctr}
                        onToggle={() => toggleMetric('ctr')}
                        change={(on) => <Change value={s.ctrChange} suffix=" pts" color={on ? '#fff' : undefined} />}
                      />
                      <MetricCard
                        label="Average position"
                        help={{
                          term: 'Average position',
                          text: 'is the average position of your site in search results, based on its highest position whenever it appeared in a search. Individual page position is available in the table below the chart. Position determination can be complicated by features such as carousels or Knowledge Panels.',
                          link: 'https://support.google.com/webmasters/answer/7042828',
                        }}
                        value={formatPosition(s.position)}
                        color={METRIC_COLORS.position}
                        active={active.position}
                        onToggle={() => toggleMetric('position')}
                        change={(on) => (
                          <Change value={s.positionChange} invert suffix="" color={on ? '#fff' : undefined} />
                        )}
                      />
                    </Box>
                    {/* As in GSC: "24 hours" is hourly only; longer ranges are daily, weekly or monthly */}
                    <Box padding={4} minWidth="140px">
                      <SingleSelect
                        aria-label="Chart granularity"
                        value={hourly ? 'hourly' : granularity}
                        onChange={(v: string | number) => setGranularity(v as Granularity)}
                        size="S"
                      >
                        <SingleSelectOption value="hourly" disabled={!hourly}>Hourly</SingleSelectOption>
                        <SingleSelectOption value="daily" disabled={hourly}>Daily</SingleSelectOption>
                        <SingleSelectOption value="weekly" disabled={hourly}>Weekly</SingleSelectOption>
                        <SingleSelectOption value="monthly" disabled={hourly}>Monthly</SingleSelectOption>
                      </SingleSelect>
                    </Box>
                  </Flex>
                  <Box padding={4} paddingTop={6}>
                    <TrendChart
                      data={chartData}
                      series={activeSeries}
                      height={300}
                      monthly={!hourly && granularity === 'monthly'}
                    />
                  </Box>
                  <Box paddingLeft={4} paddingRight={4} paddingBottom={4}>
                    <Typography variant="pi" textColor="neutral500">
                      {hourly
                        ? 'Compared with the previous 24 hours. Times are shown in your time zone; dotted lines are hours Google is still updating.'
                        : `Compared with the previous ${report.dateRange.days} days. Includes fresh data, so the latest days can still change.`}
                    </Typography>
                  </Box>
                </Box>

                {/* ---- tabs + table */}
                <Box background="neutral0" hasRadius shadow="tableShadow" style={{ overflow: 'hidden' }}>
                  <Flex
                    role="tablist"
                    style={{
                      borderBottom: '1px solid #eaeaef',
                      overflowX: 'auto',
                    }}
                  >
                    {TABS.map((t) => {
                      const on = t.value === tab;
                      return (
                        <button
                          key={t.value}
                          role="tab"
                          type="button"
                          aria-selected={on}
                          onClick={() => {
                            if (on) return;
                            // drop the old tab's rows right away so the loader shows instead of them
                            setTable(null);
                            setTableLoading(true);
                            setTab(t.value);
                          }}
                          style={{
                            flex: '1 0 auto',
                            padding: '16px 20px',
                            background: 'none',
                            border: 0,
                            borderBottom: `3px solid ${on ? '#0b57d0' : 'transparent'}`,
                            cursor: 'pointer',
                            fontSize: 15,
                            letterSpacing: '0.04em',
                            textTransform: 'uppercase',
                            fontWeight: on ? 700 : 500,
                            color: on ? '#0b57d0' : '#666687',
                          }}
                        >
                          {t.label}
                        </button>
                      );
                    })}
                  </Flex>

                  <Flex justifyContent="space-between" alignItems="center" gap={3} padding={4} wrap="wrap">
                    <Box minWidth="280px">
                      <TextInput
                        aria-label={`Search ${tabInfo.label.toLowerCase()}`}
                        placeholder={`Search ${tabInfo.label.toLowerCase()}`}
                        startAction={<Search />}
                        value={tableSearch}
                        onChange={(e: ChangeEvent<HTMLInputElement>) => setTableSearch(e.target.value)}
                        endAction={
                          tableSearch ? (
                            <button
                              type="button"
                              aria-label="Clear search"
                              onClick={() => setTableSearch('')}
                              style={{ display: 'flex', padding: 4, border: 0, background: 'none', cursor: 'pointer' }}
                            >
                              <Cross width="12px" height="12px" />
                            </button>
                          ) : undefined
                        }
                        size="S"
                      />
                    </Box>
                    {tab !== 'date' && (
                      <Typography variant="pi" textColor="neutral500">
                        Click a row to filter the whole report by it.
                      </Typography>
                    )}
                  </Flex>

                  {table?.errors.gsc ? (
                    <Box padding={6}>
                      <Typography textColor="danger600">{table.errors.gsc}</Typography>
                    </Box>
                  ) : (
                    <Box style={{ overflowX: 'auto' }}>
                      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                        <thead>
                          <tr style={{ borderBottom: '1px solid #eaeaef' }}>
                            <HeaderCell k="key" label={tabInfo.column} align="left" />
                            {metricColumns.map((c) => (
                              <HeaderCell key={c.key} k={c.key} label={c.label} />
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {!tableLoading && visible.map((r) => (
                            <tr
                              key={r.key}
                              onClick={() => onRowClick(r)}
                              style={{
                                borderBottom: '1px solid #f0f0f5',
                                cursor: tab === 'date' ? 'default' : 'pointer',
                              }}
                              onMouseEnter={(e) => (e.currentTarget.style.background = 'rgba(128,128,128,0.06)')}
                              onMouseLeave={(e) => (e.currentTarget.style.background = '')}
                            >
                              <td style={{ padding: '12px 16px', maxWidth: 520 }}>
                                <Typography
                                  textColor="neutral800"
                                  ellipsis
                                  style={{ maxWidth: 500, display: 'block', fontSize: 15 }}
                                  title={r.key}
                                >
                                  {tab === 'page' ? r.key : rowLabel(tab, r.key)}
                                </Typography>
                              </td>
                              {metricColumns.map((c) => (
                                <td
                                  key={c.key}
                                  style={{
                                    padding: '12px 16px',
                                    textAlign: 'right',
                                  }}
                                >
                                  <Typography textColor="neutral800" style={{ color: CELL_COLORS[c.key], fontSize: 15, fontWeight: 600 }}>
                                    {METRIC_FORMAT[c.key](r[c.key])}
                                  </Typography>
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                      {tableLoading && (
                        <Flex justifyContent="center" padding={8}>
                          <GscLoader />
                        </Flex>
                      )}
                      {!metricColumns.length && (
                        <Box padding={4}>
                          <Typography variant="pi" textColor="neutral500">
                            Select a metric tile above to show its column.
                          </Typography>
                        </Box>
                      )}
                      {!visible.length && !tableLoading && (
                        <Box padding={6}>
                          <Typography textColor="neutral600">No data</Typography>
                        </Box>
                      )}
                    </Box>
                  )}

                  <Flex justifyContent="flex-end" alignItems="center" gap={4} padding={4}>
                    <Flex gap={2} alignItems="center">
                      <Typography variant="pi" textColor="neutral600">
                        Rows per page
                      </Typography>
                      <Box minWidth="80px">
                        <SingleSelect
                          aria-label="Rows per page"
                          size="S"
                          value={String(pageSize)}
                          onChange={(v: string | number) => setPageSize(Number(v))}
                        >
                          {ROWS_PER_PAGE.map((n) => (
                            <SingleSelectOption key={n} value={String(n)}>
                              {n}
                            </SingleSelectOption>
                          ))}
                        </SingleSelect>
                      </Box>
                    </Flex>
                    <Typography variant="pi" textColor="neutral600">
                      {rows.length
                        ? `${pageIndex * pageSize + 1}–${Math.min((pageIndex + 1) * pageSize, rows.length)} of ${rows.length}`
                        : '0 of 0'}
                    </Typography>
                    <IconButton
                      label="Previous page"
                      disabled={pageIndex === 0}
                      onClick={() => setPageIndex((i) => i - 1)}
                    >
                      <ChevronLeft />
                    </IconButton>
                    <IconButton
                      label="Next page"
                      disabled={pageIndex >= pageCount - 1}
                      onClick={() => setPageIndex((i) => i + 1)}
                    >
                      <ChevronRight />
                    </IconButton>
                  </Flex>
                </Box>
              </>
            )
          )}
        </Flex>
      </Layouts.Content>

      <AddFilterModal
        dimension={filterDimension}
        onClose={() => setFilterDimension(null)}
        onAdd={addFilter}
        days={days}
      />
      <DateRangeModal
        open={rangeOpen}
        value={days}
        startDate={report?.dateRange.startDate ?? ''}
        endDate={report?.dateRange.endDate ?? ''}
        onClose={() => setRangeOpen(false)}
        onApply={setDays}
      />
    </Page.Main>
  );
};

export { PagePerformancePage };
export default PagePerformancePage;
