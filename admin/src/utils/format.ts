export const PLUGIN_ID = 'page-performance';
export const PLUGIN_PATH = `/plugins/${PLUGIN_ID}`;

/* ---------------------------------------------------------------- API types */

export interface Status {
  gsc: boolean;
  serviceAccountEmail: string | null;
  siteUrl: string | null;
  websiteUrl: string | null;
}

export interface DateRange {
  days: number;
  /** "24 hours" range: hourly data between startHour and endHour (ISO timestamps). */
  hourly?: boolean;
  startHour?: string;
  endHour?: string;
  startDate: string;
  endDate: string;
  prevStartDate: string;
  prevEndDate: string;
}

export interface Summary {
  clicks?: number;
  impressions?: number;
  ctr?: number;
  position?: number | null;
  clicksChange?: number | null;
  impressionsChange?: number | null;
  ctrChange?: number | null;
  positionChange?: number | null;
}

export interface TrendPoint {
  date: string;
  clicks?: number;
  impressions?: number;
  ctr?: number;
  position?: number | null;
  /** Hourly data that Google is still updating (drawn dotted). */
  partial?: boolean;
}

export interface PageRow {
  path: string;
  url: string;
  title: string;
  contentType: string | null;
  contentTypeLabel: string;
  documentId: string | null;
  editPath: string | null;
  inStrapi: boolean;
  clicks: number;
  impressions: number;
  ctr: number;
  position: number | null;
  clicksChange: number | null;
  impressionsChange: number | null;
  positionChange: number | null;
}

export interface Errors {
  gsc?: string;
  strapi?: string;
  inspection?: string;
  queries?: string;
}

export interface Overview {
  status: Status;
  errors: Errors;
  dateRange: DateRange;
  summary: Summary;
  trend: TrendPoint[];
  contentTypes: { uid: string; label: string }[];
  pages: PageRow[];
  generatedAt: string;
}

/* ---------------------------------------------------------------- formatting */

export const formatNumber = (n: number | null | undefined): string => {
  if (n == null) return '—';
  if (Math.abs(n) >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (Math.abs(n) >= 10_000) return `${(n / 1_000).toFixed(1)}k`;
  return Math.round(n).toLocaleString();
};

export const formatPercent = (n: number | null | undefined, digits = 1): string =>
  n == null ? '—' : `${n.toFixed(digits)}%`;

export const formatPosition = (n: number | null | undefined): string => (n == null ? '—' : n.toFixed(1));

export const formatDay = (iso?: string, withYear = false): string => {
  if (!iso) return '';
  return new Date(`${iso}T00:00:00`).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    ...(withYear ? { year: 'numeric' } : {}),
  });
};

export const DATE_OPTIONS = [
  { value: '7', label: 'Last 7 days' },
  { value: '28', label: 'Last 28 days' },
  { value: '90', label: 'Last 3 months' },
  { value: '180', label: 'Last 6 months' },
];
