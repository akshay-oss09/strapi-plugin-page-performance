/**
 * Page Performance — laid out like the Google Search Console "Performance" report:
 * date range + search type + filters, toggleable metric tiles over a chart,
 * and Queries / Pages / Countries / Devices / Search appearance / Days tabs.
 */
import {
  forwardRef,
  useEffect,
  useMemo,
  useState,
  type ButtonHTMLAttributes,
  type ChangeEvent,
  type ReactNode,
} from 'react';
import {
  Alert,
  Badge,
  Box,
  Button,
  Flex,
  IconButton,
  Loader,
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
  Eye,
  Plus,
  Search,
} from '@strapi/icons';
import { Layouts, Page, useFetchClient } from '@strapi/admin/strapi-admin';
import { Change } from '../components/Change';
import { MetricCard } from '../components/MetricCard';
import { AddFilterModal } from '../components/AddFilterModal';
import { PageDetailModal } from '../components/PageDetailModal';
import { TrendChart, type Series } from '../components/TrendChart';
import { PLUGIN_ID, formatDay, formatNumber, formatPercent, formatPosition, type PageRow } from '../utils/format';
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
  titleCase,
  type Dimension,
  type FilterDimension,
  type Granularity,
  type MetricKey,
  type Report,
  type ReportFilter,
  type ReportTable,
  type SearchTypeOption,
  type TableRow,
} from '../utils/report';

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

/* ------------------------------------------------------------------ small pieces */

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

/** Segment button that opens a small option list (date "More", search type). */
const MenuSegment = ({
  label,
  plain = false,
  selected,
  first,
  last,
  options,
  value,
  onSelect,
}: {
  label: ReactNode;
  /** Hide the ▾ caret and the check column (plain action menu, like "+ Add filter"). */
  plain?: boolean;
  selected: boolean;
  first?: boolean;
  last?: boolean;
  options: { value: string; label: string }[];
  value: string;
  onSelect: (value: string) => void;
}) => {
  const [open, setOpen] = useState(false);
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger>
        <Segment selected={selected} first={first} last={last}>
          {label} {!plain && <CaretDown width="10px" height="10px" />}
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
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                padding: '8px 12px',
                background: o.value === value ? 'rgba(11,87,208,0.08)' : 'none',
                border: 0,
                borderRadius: 4,
                cursor: 'pointer',
                textAlign: 'left',
                fontSize: 14,
                color: 'inherit',
              }}
            >
              {!plain && (
                <span style={{ width: 12, display: 'inline-flex' }}>
                  {o.value === value && <Check width="12px" height="12px" />}
                </span>
              )}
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
  const [searchType, setSearchType] = useState('web');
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

  // Search types that have data, as reported by Search Console for the period.
  const [searchTypes, setSearchTypes] = useState<SearchTypeOption[]>([]);

  // Dimension picked from the "+ Add filter" menu; the value dialog is open while it is set.
  const [filterDimension, setFilterDimension] = useState<FilterDimension | null>(null);
  const [selectedPage, setSelectedPage] = useState<PageRow | null>(null);

  const filtersParam = encodeURIComponent(JSON.stringify(filters));
  const query = `days=${days}&type=${searchType}&filters=${filtersParam}`;

  const loadReport = async (refresh = false) => {
    try {
      refresh ? setRefreshing(true) : setLoading(true);
      setLoadError(null);
      const res = await get(`/${PLUGIN_ID}/report?${query}${refresh ? '&refresh=true' : ''}`);
      setReport(res.data.data);
      return true;
    } catch (err: any) {
      setLoadError(err?.message || 'Failed to load page performance');
      return false;
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  const loadTable = async () => {
    try {
      setTableLoading(true);
      const res = await get(`/${PLUGIN_ID}/report/table?${query}&dimension=${tab}`);
      setTable(res.data.data);
    } catch (err: any) {
      setTable({
        dimension: tab,
        rows: [],
        errors: { gsc: err?.message || 'Failed to load table' },
      });
    } finally {
      setTableLoading(false);
    }
  };

  useEffect(() => {
    loadReport();
  }, [query]);

  useEffect(() => {
    loadTable();
  }, [query, tab]);

  useEffect(() => {
    get(`/${PLUGIN_ID}/report/search-types?days=${days}`)
      .then((res: any) => setSearchTypes(res.data.data.types || []))
      .catch(() => setSearchTypes([]));
  }, [days]);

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
    if (q) list = list.filter((r) => `${r.key} ${rowLabel(tab, r.key)} ${r.title ?? ''}`.toLowerCase().includes(q));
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

  const openPage = (r: TableRow) =>
    setSelectedPage({
      path: r.path || r.key,
      url: r.key.split(/[?#]/)[0],
      title: r.title || r.key,
      contentType: null,
      contentTypeLabel: r.contentTypeLabel || 'Not in Strapi',
      documentId: null,
      editPath: r.editPath ?? null,
      inStrapi: Boolean(r.inStrapi),
      clicks: r.clicks,
      impressions: r.impressions,
      ctr: r.ctr,
      position: r.position,
      clicksChange: null,
      impressionsChange: null,
      positionChange: null,
    });

  const exportCsv = () => {
    const header = [
      tabInfo.column,
      ...(tab === 'page' ? ['Title', 'Type'] : []),
      'Clicks',
      'Impressions',
      'CTR',
      'Position',
    ];
    const lines = rows.map((r) =>
      [
        tab === 'date' ? r.key : rowLabel(tab, r.key),
        ...(tab === 'page' ? [r.title ?? '', r.contentTypeLabel ?? ''] : []),
        r.clicks,
        r.impressions,
        r.ctr,
        r.position ?? '',
      ]
        .map((v) => `"${String(v).replace(/"/g, '""')}"`)
        .join(','),
    );
    const blob = new Blob([[header.join(','), ...lines].join('\n')], {
      type: 'text/csv;charset=utf-8',
    });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `performance-${tab}-${report?.dateRange.startDate}-to-${report?.dateRange.endDate}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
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
        <Typography variant="sigma" textColor={sort.key === k ? 'neutral800' : 'neutral600'}>
          {label}
        </Typography>
        {sort.key === k && (sort.desc ? <CaretDown width="10px" /> : <CaretUp width="10px" />)}
      </button>
    </th>
  );

  if (loading && !report) return <Page.Loading />;

  const moreLabel = RANGE_MORE.find((r) => r.value === days)?.label;
  const typeLabel = titleCase(searchType);
  const searchTypeOptions = [
    ...searchTypes.map((t) => ({
      value: t.type,
      label: `${titleCase(t.type)} · ${formatNumber(t.impressions)} impr.`,
    })),
    // keep the selected type listed even if GSC reports no data for it in this period
    ...(searchTypes.some((t) => t.type === searchType) ? [] : [{ value: searchType, label: titleCase(searchType) }]),
  ];

  return (
    <Page.Main>
      <Page.Title>Performance</Page.Title>
      <Layouts.Header
        title="Performance"
        subtitle={
          !report
            ? 'Google Search Console'
            : hourly && report.dateRange.startHour && report.dateRange.endHour
              ? `${fmtHour(report.dateRange.startHour)} – ${fmtHour(report.dateRange.endHour)} · Google Search Console`
              : `${formatDay(report.dateRange.startDate)} – ${formatDay(report.dateRange.endDate, true)} · Google Search Console`
        }
        primaryAction={
          <Flex gap={2}>
            <Button variant="tertiary" startIcon={<Download />} onClick={exportCsv} disabled={!rows.length}>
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
            <Alert variant="danger" title="Could not load data" closeLabel="Close">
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
                      <MenuSegment
                        last
                        label={moreLabel ?? 'More'}
                        selected={Boolean(moreLabel)}
                        options={RANGE_MORE}
                        value={days}
                        onSelect={setDays}
                      />
                    </Flex>

                    <span style={{ width: 1, height: 28, background: '#dcdce4' }} />

                    <MenuSegment
                      first
                      last
                      label={`Search type: ${typeLabel}`}
                      selected={false}
                      options={searchTypeOptions}
                      value={searchType}
                      onSelect={setSearchType}
                    />

                    {filters.map((f, i) => (
                      <FilterChip
                        key={`${f.dimension}-${f.operator}-${i}`}
                        label={filterLabel(f)}
                        onRemove={() => setFilters((l) => l.filter((_, j) => j !== i))}
                      />
                    ))}

                    <MenuSegment
                      first
                      last
                      plain
                      selected={false}
                      label={
                        <>
                          <Plus width="12px" height="12px" /> Add filter
                        </>
                      }
                      options={FILTER_MENU}
                      value=""
                      onSelect={(d) => setFilterDimension(d as FilterDimension)}
                    />

                    {(filters.length > 0 || searchType !== 'web' || days !== '28') && (
                      <button
                        type="button"
                        onClick={() => {
                          setFilters([]);
                          setSearchType('web');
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
                    {(loading || refreshing) && <Loader small>Loading…</Loader>}
                  </Flex>
                  <Typography variant="omega" textColor="neutral600">
                    Last update: {timeAgo(report.generatedAt)}
                  </Typography>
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
                        value={formatNumber(s.clicks)}
                        color={METRIC_COLORS.clicks}
                        active={active.clicks}
                        onToggle={() => setActive((a) => ({ ...a, clicks: !a.clicks }))}
                        change={(on) => <Change value={s.clicksChange} color={on ? '#fff' : undefined} />}
                      />
                      <MetricCard
                        label="Total impressions"
                        value={formatNumber(s.impressions)}
                        color={METRIC_COLORS.impressions}
                        active={active.impressions}
                        onToggle={() =>
                          setActive((a) => ({
                            ...a,
                            impressions: !a.impressions,
                          }))
                        }
                        change={(on) => <Change value={s.impressionsChange} color={on ? '#fff' : undefined} />}
                      />
                      <MetricCard
                        label="Average CTR"
                        value={formatPercent(s.ctr, 1)}
                        color={METRIC_COLORS.ctr}
                        active={active.ctr}
                        onToggle={() => setActive((a) => ({ ...a, ctr: !a.ctr }))}
                        change={(on) => <Change value={s.ctrChange} suffix=" pts" color={on ? '#fff' : undefined} />}
                      />
                      <MetricCard
                        label="Average position"
                        value={formatPosition(s.position)}
                        color={METRIC_COLORS.position}
                        active={active.position}
                        onToggle={() => setActive((a) => ({ ...a, position: !a.position }))}
                        change={(on) => (
                          <Change value={s.positionChange} invert suffix="" color={on ? '#fff' : undefined} />
                        )}
                      />
                    </Box>
                    {/* 24 hours is already hourly; Daily/Weekly/Monthly only applies to longer ranges */}
                    {!hourly && (
                      <Box padding={4} minWidth="140px">
                        <SingleSelect
                          aria-label="Chart granularity"
                          value={granularity}
                          onChange={(v: string | number) => setGranularity(v as Granularity)}
                          size="S"
                        >
                          <SingleSelectOption value="daily">Daily</SingleSelectOption>
                          <SingleSelectOption value="weekly">Weekly</SingleSelectOption>
                          <SingleSelectOption value="monthly">Monthly</SingleSelectOption>
                        </SingleSelect>
                      </Box>
                    )}
                  </Flex>
                  <Box padding={4} paddingTop={6}>
                    <TrendChart data={chartData} series={activeSeries} height={300} />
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
                          onClick={() => setTab(t.value)}
                          style={{
                            flex: '1 0 auto',
                            padding: '16px 20px',
                            background: 'none',
                            border: 0,
                            borderBottom: `3px solid ${on ? '#0b57d0' : 'transparent'}`,
                            cursor: 'pointer',
                            fontSize: 13,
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
                        size="S"
                      />
                    </Box>
                    {tableLoading && <Loader small>Loading…</Loader>}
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
                            {tab === 'page' && <th style={{ width: 48 }} />}
                          </tr>
                        </thead>
                        <tbody>
                          {visible.map((r) => (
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
                                {tab === 'page' ? (
                                  <Flex direction="column" alignItems="flex-start" gap={1}>
                                    <Flex gap={2} alignItems="center" style={{ maxWidth: 500 }}>
                                      <Typography fontWeight="semiBold" textColor="neutral800" ellipsis title={r.title}>
                                        {r.title}
                                      </Typography>
                                      <Badge variant={r.inStrapi ? 'primary' : 'secondary'}>{r.contentTypeLabel}</Badge>
                                    </Flex>
                                    <Typography
                                      variant="pi"
                                      textColor="neutral600"
                                      ellipsis
                                      style={{ maxWidth: 500 }}
                                      title={r.key}
                                    >
                                      {r.key}
                                    </Typography>
                                  </Flex>
                                ) : (
                                  <Typography
                                    textColor="neutral800"
                                    ellipsis
                                    style={{ maxWidth: 500, display: 'block' }}
                                    title={r.key}
                                  >
                                    {rowLabel(tab, r.key)}
                                  </Typography>
                                )}
                              </td>
                              {metricColumns.map((c) => (
                                <td
                                  key={c.key}
                                  style={{
                                    padding: '12px 16px',
                                    textAlign: 'right',
                                  }}
                                >
                                  <Typography textColor="neutral800">{METRIC_FORMAT[c.key](r[c.key])}</Typography>
                                </td>
                              ))}
                              {tab === 'page' && (
                                <td style={{ padding: '4px 8px' }} onClick={(e) => e.stopPropagation()}>
                                  <IconButton label="Page details" variant="ghost" onClick={() => openPage(r)}>
                                    <Eye />
                                  </IconButton>
                                </td>
                              )}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                      {!metricColumns.length && (
                        <Box padding={4}>
                          <Typography variant="pi" textColor="neutral500">
                            Select a metric tile above to show its column.
                          </Typography>
                        </Box>
                      )}
                      {!visible.length && !tableLoading && (
                        <Box padding={6}>
                          <Typography textColor="neutral600">No data for this period and these filters.</Typography>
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
        searchType={searchType}
      />
      <PageDetailModal page={selectedPage} days={days} onClose={() => setSelectedPage(null)} />
    </Page.Main>
  );
};

export { PagePerformancePage };
export default PagePerformancePage;
