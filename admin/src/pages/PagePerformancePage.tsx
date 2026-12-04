import { useEffect, useMemo, useState, type ChangeEvent, type ReactNode } from 'react';
import {
  Alert,
  Badge,
  Box,
  Button,
  Flex,
  Grid,
  IconButton,
  Loader,
  SingleSelect,
  SingleSelectOption,
  Table,
  Tbody,
  Td,
  TextInput,
  Th,
  Thead,
  Tr,
  Typography,
} from '@strapi/design-system';
import { ArrowClockwise, CaretDown, CaretUp, ChevronLeft, ChevronRight, Download, Search } from '@strapi/icons';
import { Layouts, Page, useFetchClient } from '@strapi/admin/strapi-admin';
import { Change } from '../components/Change';
import { MetricCard } from '../components/MetricCard';
import { PageDetailModal } from '../components/PageDetailModal';
import { TrendChart, type Series } from '../components/TrendChart';
import {
  DATE_OPTIONS,
  PLUGIN_ID,
  formatDay,
  formatNumber,
  formatPercent,
  formatPosition,
  type Overview,
  type PageRow,
} from '../utils/format';

const PAGE_SIZE = 20;

type SortKey = keyof Pick<PageRow, 'title' | 'clicks' | 'impressions' | 'ctr' | 'position'>;

interface Column {
  key: SortKey;
  label: string;
  render: (p: PageRow) => ReactNode;
}

const COLUMNS: Column[] = [
  {
    key: 'clicks',
    label: 'Clicks',
    render: (p) => (
      <Flex direction="column" alignItems="flex-start">
        <Typography textColor="neutral800">{formatNumber(p.clicks)}</Typography>
        <Change value={p.clicksChange} />
      </Flex>
    ),
  },
  { key: 'impressions', label: 'Impressions', render: (p) => <Typography>{formatNumber(p.impressions)}</Typography> },
  { key: 'ctr', label: 'CTR', render: (p) => <Typography>{formatPercent(p.ctr, 2)}</Typography> },
  {
    key: 'position',
    label: 'Position',
    render: (p) => (
      <Flex direction="column" alignItems="flex-start">
        <Typography>{formatPosition(p.position)}</Typography>
        <Change value={p.positionChange} invert suffix="" />
      </Flex>
    ),
  },
];

const SERIES: Series[] = [
  { key: 'clicks', label: 'Clicks', color: '#4285f4', format: formatNumber },
  { key: 'impressions', label: 'Impressions', color: '#7b1fa2', format: formatNumber },
  { key: 'ctr', label: 'CTR', color: '#00897b', format: (n) => formatPercent(n, 2) },
  { key: 'position', label: 'Avg position', color: '#e8710a', format: formatPosition, invert: true },
];

const SetupHelp = ({ email }: { email: string | null }) => (
  <Box background="neutral0" hasRadius shadow="tableShadow" padding={6}>
    <Typography variant="beta" tag="h2">Connect Google Search Console</Typography>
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
        Then give the service account {email ? <b>{email}</b> : 'email'} access: in Search Console add it under
        Settings → Users and permissions (Restricted is enough).
      </Typography>
    </Box>
  </Box>
);

const PagePerformancePage = () => {
  const { get } = useFetchClient();
  const [data, setData] = useState<Overview | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [days, setDays] = useState('28');
  const [typeFilter, setTypeFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({ key: 'clicks', desc: true });
  const [pageIndex, setPageIndex] = useState(0);
  const [active, setActive] = useState<Record<string, boolean>>({ clicks: true, impressions: true });
  const [selected, setSelected] = useState<PageRow | null>(null);

  const load = async (refresh = false) => {
    try {
      refresh ? setRefreshing(true) : setLoading(true);
      setLoadError(null);
      const res = await get(`/${PLUGIN_ID}/overview?days=${days}${refresh ? '&refresh=true' : ''}`);
      setData(res.data.data);
    } catch (err: any) {
      setLoadError(err?.message || 'Failed to load page performance');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    load();
  }, [days]);

  useEffect(() => setPageIndex(0), [days, typeFilter, search, sort]);

  const status = data?.status;
  const hasGsc = Boolean(status?.gsc && !data?.errors.gsc);
  const columns = hasGsc ? COLUMNS : [];
  const activeSeries = hasGsc ? SERIES.filter((s) => active[s.key]) : [];

  const rows = useMemo(() => {
    let list = data?.pages || [];
    if (typeFilter === 'strapi') list = list.filter((p) => p.inStrapi);
    else if (typeFilter === 'none') list = list.filter((p) => !p.inStrapi);
    else if (typeFilter !== 'all') list = list.filter((p) => p.contentType === typeFilter);

    const q = search.trim().toLowerCase();
    if (q) list = list.filter((p) => p.title.toLowerCase().includes(q) || p.path.includes(q));

    const dir = sort.desc ? -1 : 1;
    return [...list].sort((a, b) => {
      const av = a[sort.key];
      const bv = b[sort.key];
      if (av == null && bv == null) return 0;
      if (av == null) return 1; // empty values always last
      if (bv == null) return -1;
      if (typeof av === 'string') return av.localeCompare(bv as string) * dir;
      return ((av as number) - (bv as number)) * dir;
    });
  }, [data, typeFilter, search, sort]);

  const pageCount = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const visible = rows.slice(pageIndex * PAGE_SIZE, (pageIndex + 1) * PAGE_SIZE);

  const exportCsv = () => {
    const header = ['Title', 'Path', 'URL', 'Type', ...columns.map((c) => c.label)];
    const lines = rows.map((p) =>
      [p.title, p.path, p.url, p.contentTypeLabel, ...columns.map((c) => p[c.key] ?? '')]
        .map((v) => `"${String(v).replace(/"/g, '""')}"`)
        .join(',')
    );
    const blob = new Blob([[header.join(','), ...lines].join('\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `page-performance-${data?.dateRange.startDate}-to-${data?.dateRange.endDate}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const sortBy = (key: SortKey) =>
    setSort((s) => (s.key === key ? { key, desc: !s.desc } : { key, desc: key !== 'title' && key !== 'position' }));

  const SortHeader = ({ k, label }: { k: SortKey; label: string }) => (
    <Th>
      <Flex
        tag="button"
        type="button"
        gap={1}
        onClick={() => sortBy(k)}
        style={{ background: 'none', border: 0, padding: 0, cursor: 'pointer' }}
      >
        <Typography variant="sigma" textColor={sort.key === k ? 'primary600' : 'neutral600'}>
          {label}
        </Typography>
        {sort.key === k && (sort.desc ? <CaretDown width="10px" /> : <CaretUp width="10px" />)}
      </Flex>
    </Th>
  );

  if (loading && !data) return <Page.Loading />;

  const subtitle = data
    ? `${formatDay(data.dateRange.startDate)} – ${formatDay(data.dateRange.endDate, true)} · compared with the previous ${data.dateRange.days} days`
    : 'Google Search Console, per page';
  const notConfigured = status && !status.gsc;
  const s = data?.summary || {};

  return (
    <Page.Main>
      <Page.Title>Page Performance</Page.Title>
      <Layouts.Header
        title="Page Performance"
        subtitle={subtitle}
        primaryAction={
          <Flex gap={2}>
            <Button variant="tertiary" startIcon={<Download />} onClick={exportCsv} disabled={!rows.length}>
              Export CSV
            </Button>
            <Button startIcon={<ArrowClockwise />} onClick={() => load(true)} loading={refreshing}>
              Refresh
            </Button>
          </Flex>
        }
      />
      <Layouts.Content>
        <Flex direction="column" alignItems="stretch" gap={5}>
          {loadError && (
            <Alert variant="danger" title="Could not load data" closeLabel="Close">
              {loadError}
            </Alert>
          )}
          {data?.errors.gsc && (
            <Alert variant="danger" title="Search Console" closeLabel="Close">
              {data.errors.gsc}
            </Alert>
          )}

          {notConfigured ? (
            <SetupHelp email={status?.serviceAccountEmail ?? null} />
          ) : (
            data && (
              <>
                <Flex gap={3} wrap="wrap">
                  <Box minWidth="180px">
                    <SingleSelect
                      aria-label="Date range"
                      value={days}
                      onChange={(v: string | number) => setDays(String(v))}
                    >
                      {DATE_OPTIONS.map((o) => (
                        <SingleSelectOption key={o.value} value={o.value}>
                          {o.label}
                        </SingleSelectOption>
                      ))}
                    </SingleSelect>
                  </Box>
                  {loading && <Loader small>Loading…</Loader>}
                </Flex>

                <Grid.Root gap={3}>
                  {hasGsc && (
                    <>
                      <Grid.Item col={3} s={6} xs={12}>
                        <MetricCard
                          label="Total clicks"
                          source="Search"
                          value={formatNumber(s.clicks)}
                          color="#4285f4"
                          active={active.clicks}
                          onToggle={() => setActive((a) => ({ ...a, clicks: !a.clicks }))}
                          change={(on) => <Change value={s.clicksChange} color={on ? '#fff' : undefined} />}
                        />
                      </Grid.Item>
                      <Grid.Item col={3} s={6} xs={12}>
                        <MetricCard
                          label="Total impressions"
                          source="Search"
                          value={formatNumber(s.impressions)}
                          color="#7b1fa2"
                          active={active.impressions}
                          onToggle={() => setActive((a) => ({ ...a, impressions: !a.impressions }))}
                          change={(on) => <Change value={s.impressionsChange} color={on ? '#fff' : undefined} />}
                        />
                      </Grid.Item>
                      <Grid.Item col={3} s={6} xs={12}>
                        <MetricCard
                          label="Average CTR"
                          source="Search"
                          value={formatPercent(s.ctr, 2)}
                          color="#00897b"
                          active={active.ctr}
                          onToggle={() => setActive((a) => ({ ...a, ctr: !a.ctr }))}
                          change={(on) => <Change value={s.ctrChange} suffix=" pts" color={on ? '#fff' : undefined} />}
                        />
                      </Grid.Item>
                      <Grid.Item col={3} s={6} xs={12}>
                        <MetricCard
                          label="Average position"
                          source="Search"
                          value={formatPosition(s.position)}
                          color="#e8710a"
                          active={active.position}
                          onToggle={() => setActive((a) => ({ ...a, position: !a.position }))}
                          change={(on) => <Change value={s.positionChange} invert suffix="" color={on ? '#fff' : undefined} />}
                        />
                      </Grid.Item>
                    </>
                  )}
                </Grid.Root>

                <Box background="neutral0" hasRadius shadow="tableShadow" padding={4}>
                  <TrendChart data={data.trend} series={activeSeries} />
                </Box>

                <Box background="neutral0" hasRadius shadow="tableShadow" padding={4}>
                  <Flex justifyContent="space-between" gap={3} paddingBottom={4} wrap="wrap">
                    <Typography variant="delta" tag="h2">
                      Pages ({rows.length})
                    </Typography>
                    <Flex gap={3} wrap="wrap">
                      <Box minWidth="200px">
                        <SingleSelect
                          aria-label="Content type"
                          value={typeFilter}
                          onChange={(v: string | number) => setTypeFilter(String(v))}
                        >
                          <SingleSelectOption value="all">All pages</SingleSelectOption>
                          <SingleSelectOption value="strapi">All Strapi content</SingleSelectOption>
                          {data.contentTypes.map((ct) => (
                            <SingleSelectOption key={ct.uid} value={ct.uid}>
                              {ct.label}
                            </SingleSelectOption>
                          ))}
                          <SingleSelectOption value="none">Not in Strapi</SingleSelectOption>
                        </SingleSelect>
                      </Box>
                      <Box minWidth="260px">
                        <TextInput
                          aria-label="Search pages"
                          placeholder="Search title or URL"
                          startAction={<Search />}
                          value={search}
                          onChange={(e: ChangeEvent<HTMLInputElement>) => setSearch(e.target.value)}
                        />
                      </Box>
                    </Flex>
                  </Flex>

                  <Table colCount={columns.length + 2} rowCount={visible.length + 1}>
                    <Thead>
                      <Tr>
                        <SortHeader k="title" label="Page" />
                        <Th>
                          <Typography variant="sigma" textColor="neutral600">Type</Typography>
                        </Th>
                        {columns.map((c) => (
                          <SortHeader key={c.key} k={c.key} label={c.label} />
                        ))}
                      </Tr>
                    </Thead>
                    <Tbody>
                      {visible.map((p) => (
                        <Tr key={p.path} onClick={() => setSelected(p)} style={{ cursor: 'pointer' }}>
                          <Td style={{ maxWidth: 380 }}>
                            <Flex direction="column" alignItems="flex-start">
                              <Typography fontWeight="semiBold" textColor="neutral800" ellipsis style={{ maxWidth: 360 }}>
                                {p.title}
                              </Typography>
                              <Typography variant="pi" textColor="neutral600" ellipsis style={{ maxWidth: 360 }}>
                                {p.path}
                              </Typography>
                            </Flex>
                          </Td>
                          <Td>
                            <Badge variant={p.inStrapi ? 'primary' : 'secondary'}>{p.contentTypeLabel}</Badge>
                          </Td>
                          {columns.map((c) => (
                            <Td key={c.key}>{c.render(p)}</Td>
                          ))}
                        </Tr>
                      ))}
                    </Tbody>
                  </Table>

                  {!visible.length && (
                    <Box padding={6}>
                      <Typography textColor="neutral600">No pages match these filters.</Typography>
                    </Box>
                  )}

                  {pageCount > 1 && (
                    <Flex justifyContent="flex-end" gap={2} paddingTop={4}>
                      <Typography variant="pi" textColor="neutral600">
                        {pageIndex * PAGE_SIZE + 1}–{Math.min((pageIndex + 1) * PAGE_SIZE, rows.length)} of {rows.length}
                      </Typography>
                      <IconButton label="Previous page" disabled={pageIndex === 0} onClick={() => setPageIndex((i) => i - 1)}>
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
                  )}
                </Box>

                <Typography variant="pi" textColor="neutral500">
                  Like Search Console, this includes fresh data, so the latest days can still change. The period ends on
                  the last complete day, {formatDay(data.dateRange.endDate, true)}. Data is cached for up to an hour — use
                  Refresh to fetch it again. Updated{' '}
                  {new Date(data.generatedAt).toLocaleTimeString()}.
                </Typography>
              </>
            )
          )}
        </Flex>
      </Layouts.Content>

      <PageDetailModal page={selected} days={days} onClose={() => setSelected(null)} />
    </Page.Main>
  );
};

export { PagePerformancePage };
export default PagePerformancePage;
