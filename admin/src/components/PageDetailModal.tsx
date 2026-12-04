import { useEffect, useState, type ReactNode } from 'react';
import {
  Alert,
  Badge,
  Box,
  Button,
  Flex,
  Grid,
  Link,
  Loader,
  Modal,
  Table,
  Tabs,
  Tbody,
  Td,
  Th,
  Thead,
  Tr,
  Typography,
} from '@strapi/design-system';
import { ExternalLink, Pencil } from '@strapi/icons';
import { useFetchClient } from '@strapi/admin/strapi-admin';
import { useNavigate } from 'react-router-dom';
import { Change } from './Change';
import { TrendChart, type Series } from './TrendChart';
import {
  PLUGIN_ID,
  formatNumber,
  formatPercent,
  formatPosition,
  type Errors,
  type PageRow,
  type Status,
  type TrendPoint,
} from '../utils/format';

interface SearchRow {
  clicks: number;
  impressions: number;
  ctr: number;
  position: number | null;
  [key: string]: string | number | null;
}

interface PageDetail {
  status: Status;
  errors: Errors;
  path: string;
  url: string | null;
  trend: TrendPoint[];
  search?: SearchRow & {
    clicksChange: number | null;
    impressionsChange: number | null;
    positionChange: number | null;
    queries: SearchRow[];
    devices: SearchRow[];
    countries: SearchRow[];
    searchAppearance: SearchRow[];
  };
  indexStatus?: {
    verdict: string | null;
    coverageState: string | null;
    indexingState: string | null;
    robotsTxtState: string | null;
    pageFetchState: string | null;
    lastCrawlTime: string | null;
    crawledAs: string | null;
    googleCanonical: string | null;
    userCanonical: string | null;
    richResults: string[];
    inspectionLink: string | null;
  };
}

const SERIES: Series[] = [
  { key: 'clicks', label: 'Clicks', color: '#4285f4', format: formatNumber },
  { key: 'impressions', label: 'Impressions', color: '#7b1fa2', format: formatNumber },
];

const Stat = ({ label, value, change }: { label: string; value: string; change?: ReactNode }) => (
  <Box background="neutral100" hasRadius padding={3}>
    <Typography variant="sigma" textColor="neutral600" tag="p">
      {label}
    </Typography>
    <Typography variant="beta" textColor="neutral800" tag="p">
      {value}
    </Typography>
    {change}
  </Box>
);

const SearchTable = ({ rows, keyName, keyLabel }: { rows: SearchRow[]; keyName: string; keyLabel: string }) =>
  rows.length ? (
    <Table colCount={5} rowCount={rows.length + 1}>
      <Thead>
        <Tr>
          <Th><Typography variant="sigma">{keyLabel}</Typography></Th>
          <Th><Typography variant="sigma">Clicks</Typography></Th>
          <Th><Typography variant="sigma">Impressions</Typography></Th>
          <Th><Typography variant="sigma">CTR</Typography></Th>
          <Th><Typography variant="sigma">Position</Typography></Th>
        </Tr>
      </Thead>
      <Tbody>
        {rows.map((r) => (
          <Tr key={String(r[keyName])}>
            <Td style={{ maxWidth: 360 }}>
              <Typography ellipsis textColor="neutral800">
                {keyName === 'country' ? String(r[keyName]).toUpperCase() : String(r[keyName])}
              </Typography>
            </Td>
            <Td><Typography>{formatNumber(r.clicks)}</Typography></Td>
            <Td><Typography>{formatNumber(r.impressions)}</Typography></Td>
            <Td><Typography>{formatPercent(r.ctr, 2)}</Typography></Td>
            <Td><Typography>{formatPosition(r.position)}</Typography></Td>
          </Tr>
        ))}
      </Tbody>
    </Table>
  ) : (
    <Typography textColor="neutral600">No Search Console data for this page in this period.</Typography>
  );

const IndexStatus = ({ data }: { data: NonNullable<PageDetail['indexStatus']> }) => {
  const variant = data.verdict === 'PASS' ? 'success' : data.verdict === 'FAIL' ? 'danger' : 'secondary';
  const label = data.verdict === 'PASS' ? 'Indexed' : data.verdict === 'FAIL' ? 'Not indexed' : 'Unknown';
  const rows: [string, string | null][] = [
    ['Coverage', data.coverageState],
    ['Last crawl', data.lastCrawlTime ? new Date(data.lastCrawlTime).toLocaleString() : null],
    ['Crawled as', data.crawledAs],
    ['Fetch', data.pageFetchState],
    ['robots.txt', data.robotsTxtState],
    ['Google canonical', data.googleCanonical],
    ['Your canonical', data.userCanonical],
    ['Rich results', data.richResults.length ? data.richResults.join(', ') : null],
  ];
  return (
    <Box background="neutral100" hasRadius padding={4}>
      <Flex justifyContent="space-between" paddingBottom={3}>
        <Flex gap={2}>
          <Typography variant="delta">Google index status</Typography>
          <Badge variant={variant}>{label}</Badge>
        </Flex>
        {data.inspectionLink && (
          <Link href={data.inspectionLink} isExternal endIcon={<ExternalLink />}>
            Open in Search Console
          </Link>
        )}
      </Flex>
      <Grid.Root gap={2}>
        {rows
          .filter(([, v]) => v)
          .map(([k, v]) => (
            <Grid.Item key={k} col={6} s={12} direction="column" alignItems="flex-start">
              <Typography variant="pi" textColor="neutral600">{k}</Typography>
              <Typography variant="omega" textColor="neutral800" style={{ wordBreak: 'break-all' }}>{v}</Typography>
            </Grid.Item>
          ))}
      </Grid.Root>
    </Box>
  );
};

interface PageDetailModalProps {
  page: PageRow | null;
  days: string;
  onClose: () => void;
}

export const PageDetailModal = ({ page, days, onClose }: PageDetailModalProps) => {
  const { get } = useFetchClient();
  const navigate = useNavigate();
  const [detail, setDetail] = useState<PageDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!page) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    setDetail(null);
    const params = new URLSearchParams({ path: page.path, days });
    if (/^https?:\/\//.test(page.url)) params.set('url', page.url);
    get(`/${PLUGIN_ID}/page?${params.toString()}`)
      .then((res) => !cancelled && setDetail(res.data.data))
      .catch((err) => !cancelled && setError(err?.message || 'Failed to load page details'))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [page?.path, days]);

  const s = detail?.search;
  const series = s ? SERIES : [];
  const errors = Object.entries(detail?.errors || {});

  return (
    <Modal.Root open={Boolean(page)} onOpenChange={(open: boolean) => !open && onClose()}>
      <Modal.Content style={{ width: 'min(1100px, 95vw)', maxWidth: 'none' }}>
        <Modal.Header>
          <Flex direction="column" alignItems="flex-start" gap={1}>
            <Modal.Title>{page?.title}</Modal.Title>
            <Typography variant="pi" textColor="neutral600">
              {page?.path} · {page?.contentTypeLabel}
            </Typography>
          </Flex>
        </Modal.Header>

        <Modal.Body>
          {loading && (
            <Flex justifyContent="center" padding={10}>
              <Loader>Loading page performance…</Loader>
            </Flex>
          )}
          {error && <Alert variant="danger" title="Error" closeLabel="Close">{error}</Alert>}

          {detail && (
            <Flex direction="column" alignItems="stretch" gap={5}>
              {errors.map(([k, msg]) => (
                <Alert key={k} variant="warning" title={k === 'inspection' ? 'URL Inspection' : 'Search Console'} closeLabel="Close">
                  {msg}
                </Alert>
              ))}

              <Grid.Root gap={3}>
                {s && (
                  <>
                    <Grid.Item col={3} s={6}><Stat label="Clicks" value={formatNumber(s.clicks)} change={<Change value={s.clicksChange} />} /></Grid.Item>
                    <Grid.Item col={3} s={6}><Stat label="Impressions" value={formatNumber(s.impressions)} change={<Change value={s.impressionsChange} />} /></Grid.Item>
                    <Grid.Item col={3} s={6}><Stat label="CTR" value={formatPercent(s.ctr, 2)} /></Grid.Item>
                    <Grid.Item col={3} s={6}><Stat label="Avg position" value={formatPosition(s.position)} change={<Change value={s.positionChange} invert suffix="" />} /></Grid.Item>
                  </>
                )}
              </Grid.Root>

              <Box background="neutral0" hasRadius borderColor="neutral150" padding={4}>
                <Flex gap={4} paddingBottom={2}>
                  {series.map((x) => (
                    <Flex key={x.key} gap={2} alignItems="center">
                      <span style={{ width: 10, height: 3, background: x.color, display: 'inline-block' }} />
                      <Typography variant="pi" textColor="neutral600">{x.label}</Typography>
                    </Flex>
                  ))}
                </Flex>
                <TrendChart data={detail.trend} series={series} height={220} />
              </Box>

              {detail.indexStatus && <IndexStatus data={detail.indexStatus} />}

              {s && (
              <Tabs.Root defaultValue="queries">
                <Tabs.List aria-label="Page breakdowns">
                  <Tabs.Trigger value="queries">Search queries ({s.queries.length})</Tabs.Trigger>
                  <Tabs.Trigger value="devices">Devices</Tabs.Trigger>
                  <Tabs.Trigger value="countries">Countries</Tabs.Trigger>
                  {s.searchAppearance.length > 0 && <Tabs.Trigger value="appearance">Search appearance</Tabs.Trigger>}
                </Tabs.List>
                <Tabs.Content value="queries">
                  <Box paddingTop={4}><SearchTable rows={s.queries} keyName="query" keyLabel="Query" /></Box>
                </Tabs.Content>
                <Tabs.Content value="devices">
                  <Box paddingTop={4}><SearchTable rows={s.devices} keyName="device" keyLabel="Device" /></Box>
                </Tabs.Content>
                <Tabs.Content value="countries">
                  <Box paddingTop={4}><SearchTable rows={s.countries} keyName="country" keyLabel="Country" /></Box>
                </Tabs.Content>
                <Tabs.Content value="appearance">
                  <Box paddingTop={4}><SearchTable rows={s.searchAppearance} keyName="type" keyLabel="Appearance" /></Box>
                </Tabs.Content>
              </Tabs.Root>
              )}
            </Flex>
          )}
        </Modal.Body>

        <Modal.Footer>
          <Flex gap={2}>
            {page?.url && /^https?:\/\//.test(page.url) && (
              <Link href={page.url} isExternal endIcon={<ExternalLink />}>
                View live page
              </Link>
            )}
          </Flex>
          <Flex gap={2}>
            {page?.editPath && (
              <Button variant="secondary" startIcon={<Pencil />} onClick={() => navigate(page.editPath as string)}>
                Edit in Strapi
              </Button>
            )}
            <Button onClick={onClose}>Close</Button>
          </Flex>
        </Modal.Footer>
      </Modal.Content>
    </Modal.Root>
  );
};

export default PageDetailModal;
