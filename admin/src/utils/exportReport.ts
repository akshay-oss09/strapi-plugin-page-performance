/**
 * The Excel export, laid out like Search Console's: Chart, Queries, Pages, Countries,
 * Devices, Search appearance and Filters sheets.
 */
import {
  RANGE_BUTTONS,
  RANGE_MORE,
  TABS,
  FILTER_DIMENSIONS,
  OPERATORS,
  parseCustomRange,
  rowLabel,
  type Dimension,
  type Report,
  type ReportFilter,
  type TableRow,
} from './report';
import type { Cell, Sheet } from './xlsx';

/** Table sheets, in order. The Days tab is the Chart sheet. */
export const EXPORT_DIMENSIONS: Dimension[] = ['query', 'page', 'country', 'device', 'searchAppearance'];

const METRIC_HEADERS = ['Clicks', 'Impressions', 'CTR', 'Position'];

const metricCells = (r: { clicks?: number | null; impressions?: number | null; ctr?: number | null; position?: number | null }): Cell[] => [
  r.clicks ?? 0,
  r.impressions ?? 0,
  { value: (r.ctr ?? 0) / 100, format: 'percent' },
  { value: r.position ?? null, format: 'decimal' },
];

const periodLabel = (days: string) => {
  const custom = parseCustomRange(days);
  if (custom) return `${custom.start} to ${custom.end}`;
  const button = RANGE_BUTTONS.find((r) => r.value === days);
  if (button) return `Last ${button.label}`;
  return RANGE_MORE.find((r) => r.value === days)?.label ?? days;
};

export const buildSheets = (
  report: Report,
  tables: Partial<Record<Dimension, TableRow[]>>,
  filters: ReportFilter[],
  days: string,
): Sheet[] => {
  const hourly = Boolean(report.dateRange.hourly);
  const chart: Sheet = {
    name: 'Chart',
    widths: [hourly ? 26 : 14, 10, 13, 10, 10],
    rows: [[hourly ? 'Time' : 'Date', ...METRIC_HEADERS], ...report.trend.map((p) => [p.date, ...metricCells(p)])],
  };

  const tableSheets = EXPORT_DIMENSIONS.map((dimension): Sheet => {
    const tab = TABS.find((t) => t.value === dimension)!;
    return {
      name: tab.label,
      widths: [dimension === 'page' ? 90 : dimension === 'query' ? 50 : 24, 10, 13, 10, 10],
      rows: [
        [tab.column, ...METRIC_HEADERS],
        ...(tables[dimension] ?? []).map((r) => [rowLabel(dimension, r.key), ...metricCells(r)]),
      ],
    };
  });

  const filterSheet: Sheet = {
    name: 'Filters',
    widths: [30, 50],
    rows: [
      ['Filter', 'Value'],
      ['Search type', 'Web'],
      ['Date', periodLabel(days)],
      ...filters.map((f) => {
        const name = FILTER_DIMENSIONS.find((d) => d.value === f.dimension)?.label ?? f.dimension;
        const operator = OPERATORS.find((o) => o.value === f.operator)?.label ?? f.operator;
        const value = f.dimension === 'country' || f.dimension === 'device' ? rowLabel(f.dimension, f.expression) : f.expression;
        return [`${name} (${operator.toLowerCase()})`, value];
      }),
    ],
  };

  return [chart, ...tableSheets, filterSheet];
};
