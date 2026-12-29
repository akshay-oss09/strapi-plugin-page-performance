/**
 * Types and helpers for the Search Console–style Performance report.
 */
import { countryName } from './countries';
import type { DateRange, Status, Summary, TrendPoint } from './format';

export type Dimension = 'query' | 'page' | 'country' | 'device' | 'searchAppearance' | 'date';
export type FilterDimension = Exclude<Dimension, 'date'>;
export type Operator = 'contains' | 'equals' | 'notContains' | 'notEquals' | 'includingRegex' | 'excludingRegex';
export type Granularity = 'daily' | 'weekly' | 'monthly';
export type MetricKey = 'clicks' | 'impressions' | 'ctr' | 'position';

export interface ReportFilter {
  dimension: FilterDimension;
  operator: Operator;
  expression: string;
}

export interface Report {
  status: Status;
  errors: { gsc?: string };
  dateRange: DateRange;
  searchType: string;
  filters: ReportFilter[];
  summary: Summary;
  trend: TrendPoint[];
  generatedAt: string;
  /** End of the latest hour Search Console has reported. */
  dataUpdatedAt: string | null;
}

export interface TableRow {
  key: string;
  clicks: number;
  impressions: number;
  ctr: number;
  position: number | null;
  // Pages tab only
  path?: string;
  title?: string;
  contentTypeLabel?: string;
  inStrapi?: boolean;
  editPath?: string | null;
}

export interface ReportTable {
  dimension: Dimension;
  rows: TableRow[];
  errors: { gsc?: string };
}

/* ------------------------------------------------------------------ options */

export const METRIC_COLORS: Record<MetricKey, string> = {
  clicks: '#4285f4',
  impressions: '#5e35b1',
  ctr: '#00897b',
  position: '#e8710a',
};

export const RANGE_BUTTONS = [
  { value: '24h', label: '24 hours' },
  { value: '7', label: '7 days' },
  { value: '28', label: '28 days' },
  { value: '90', label: '3 months' },
];

export const RANGE_MORE = [
  { value: '180', label: 'Last 6 months' },
  { value: '365', label: 'Last 12 months' },
  { value: '480', label: 'Last 16 months' },
];

/** A custom period is sent as the `days` parameter in the form "YYYY-MM-DD..YYYY-MM-DD". */
export const customRange = (start: string, end: string) => `${start}..${end}`;

export const parseCustomRange = (value: string) => {
  const [start, end] = value.split('..');
  return end ? { start, end } : null;
};

export const TABS: { value: Dimension; label: string; column: string }[] = [
  { value: 'query', label: 'Queries', column: 'Top queries' },
  { value: 'page', label: 'Pages', column: 'Top pages' },
  { value: 'country', label: 'Countries', column: 'Country' },
  { value: 'device', label: 'Devices', column: 'Device' },
  {
    value: 'searchAppearance',
    label: 'Search appearance',
    column: 'Search appearance',
  },
  { value: 'date', label: 'Days', column: 'Date' },
];

export const FILTER_DIMENSIONS: { value: FilterDimension; label: string }[] = [
  { value: 'query', label: 'Query' },
  { value: 'page', label: 'Page' },
  { value: 'country', label: 'Country' },
  { value: 'device', label: 'Device' },
  { value: 'searchAppearance', label: 'Search appearance' },
];

export const OPERATORS: { value: Operator; label: string }[] = [
  { value: 'contains', label: 'Containing' },
  { value: 'notContains', label: 'Not containing' },
  { value: 'equals', label: 'Exact' },
  { value: 'notEquals', label: 'Not exact' },
  { value: 'includingRegex', label: 'Custom (regex)' },
  { value: 'excludingRegex', label: 'Not matching regex' },
];

/* ------------------------------------------------------------------ labels */

/** Turns a raw GSC value into readable text: "MOBILE" → "Mobile", "googleNews" → "Google News". */
export const titleCase = (s: string) =>
  s
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/_/g, ' ')
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase());

/** How a row's key is shown in each tab. */
export const rowLabel = (dimension: Dimension, key: string): string => {
  if (dimension === 'country') return countryName(key);
  if (dimension === 'device' || dimension === 'searchAppearance') return titleCase(key);
  if (dimension === 'date')
    return new Date(`${key}T00:00:00`).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  return key;
};

export const filterLabel = (f: ReportFilter): string => {
  const dim = FILTER_DIMENSIONS.find((d) => d.value === f.dimension)?.label ?? f.dimension;
  const op = OPERATORS.find((o) => o.value === f.operator)?.label.toLowerCase() ?? f.operator;
  const value =
    f.dimension === 'country'
      ? f.expression.split(',').map(countryName).join(', ')
      : f.dimension === 'device'
        ? f.expression.toUpperCase().split(',').join(', ')
        : f.expression;
  return `${dim} ${op}: ${value}`;
};

export const timeAgo = (iso: string): string => {
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} minute${mins === 1 ? '' : 's'} ago`;
  const hours = Math.round(mins / 30) / 2; // to the half hour, like Search Console
  return `${hours} hour${hours === 1 ? '' : 's'} ago`;
};

/* ------------------------------------------------------------------ granularity */

const startOfWeek = (iso: string) => {
  const d = new Date(`${iso}T00:00:00`);
  d.setDate(d.getDate() - d.getDay()); // weeks start on Sunday, as in GSC
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/**
 * Groups daily points into weeks (Sunday first) or months, like the GSC Daily/Weekly/Monthly menu.
 * A week is labelled with its first day inside the selected range.
 */
export const groupTrend = (trend: TrendPoint[], granularity: Granularity): TrendPoint[] => {
  if (granularity === 'daily') return trend;
  const buckets = new Map<string, { date: string; c: number; i: number; pw: number }>();
  for (const p of trend) {
    const key = granularity === 'weekly' ? startOfWeek(p.date) : `${p.date.slice(0, 7)}-01`;
    const b = buckets.get(key) ?? { date: granularity === 'weekly' ? p.date : key, c: 0, i: 0, pw: 0 };
    b.c += p.clicks ?? 0;
    b.i += p.impressions ?? 0;
    b.pw += (p.position ?? 0) * (p.impressions ?? 0);
    buckets.set(key, b);
  }
  return [...buckets.values()]
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((b) => ({
      date: b.date,
      clicks: b.c,
      impressions: b.i,
      ctr: b.i > 0 ? Number(((b.c / b.i) * 100).toFixed(2)) : 0,
      position: b.i > 0 ? Number((b.pw / b.i).toFixed(1)) : null,
    }));
};
