'use strict';

const { parseServiceAccount, googlePost } = require('../google');

const PLUGIN = 'plugin::page-performance';
const GSC_LABEL = 'Google Search Console';

// Like the Search Console screen, include fresh (not yet final) data and end the period on
// the last complete day Google reports. DATA_LAG_DAYS is only a fallback if that lookup fails.
const DATA_STATE = 'all';
const DATA_LAG_DAYS = 3;
const MAX_DAYS = 480; // GSC keeps 16 months; for long ranges the previous period is partly empty

/* ---- Search Console report options (mirrors the GSC Performance screen) */
const SEARCH_TYPES = ['web', 'image', 'video', 'news', 'discover', 'googleNews'];
const TABLE_DIMENSIONS = ['query', 'page', 'country', 'device', 'searchAppearance', 'date'];
const FILTER_DIMENSIONS = ['query', 'page', 'country', 'device', 'searchAppearance'];
const FILTER_OPERATORS = ['contains', 'equals', 'notContains', 'notEquals', 'includingRegex', 'excludingRegex'];

const DEVICES = ['DESKTOP', 'MOBILE', 'TABLET'];

/**
 * GSC only combines filters with AND, so "any of these" needs one filter: a regex for
 * countries; for devices (GSC rejects the regex) "not the one left out". Null = all ticked.
 */
function toGscFilter(f) {
  if (!['country', 'device'].includes(f.dimension) || f.operator !== 'equals' || !f.expression.includes(',')) return f;
  const values = f.expression.split(',').filter((v) => /^[A-Za-z]+$/.test(v));
  if (f.dimension === 'country') return { ...f, operator: 'includingRegex', expression: `(?i)^(${values.join('|')})$` };
  const left = DEVICES.filter((d) => !values.includes(d));
  return left.length ? { ...f, operator: 'notEquals', expression: left[0] } : null;
}

/** Validates ?type=&filters=[...] from the admin UI into a GSC request fragment. */
function parseReportQuery({ type, filters } = {}) {
  const searchType = SEARCH_TYPES.includes(type) ? type : 'web';
  let list = [];
  if (filters) {
    try {
      list = typeof filters === 'string' ? JSON.parse(filters) : filters;
    } catch (e) {
      list = [];
    }
  }
  const clean = (Array.isArray(list) ? list : [])
    .filter(
      (f) =>
        f &&
        FILTER_DIMENSIONS.includes(f.dimension) &&
        FILTER_OPERATORS.includes(f.operator) &&
        typeof f.expression === 'string' &&
        f.expression.trim() !== ''
    )
    .slice(0, 10)
    // 2000 leaves room for every country ticked at once.
    .map((f) => ({ dimension: f.dimension, operator: f.operator, expression: f.expression.trim().slice(0, 2000) }));
  const gscFilters = clean.map(toGscFilter).filter(Boolean);
  return {
    searchType,
    filters: clean,
    body: {
      type: searchType,
      ...(gscFilters.length ? { dimensionFilterGroups: [{ groupType: 'and', filters: gscFilters }] } : {}),
    },
  };
}

const metricsOf = (r = {}) => ({
  clicks: r.clicks || 0,
  impressions: r.impressions || 0,
  ctr: Number((((r.ctr || 0) * 100)).toFixed(2)),
  position: r.position ? Number(r.position.toFixed(1)) : null,
});

/* ---- "24 hours" range: GSC hourly data (dataState HOURLY_ALL, grouped by hour, Pacific time keys) */
const HOUR_MS = 60 * 60 * 1000;
const isHourly = (days) => String(days) === '24h';
// Google adds hours all day, so hourly results are kept only briefly to stay close to its screen.
const HOURLY_CACHE_MS = 5 * 60 * 1000;
// The GSC screen runs a few hours past the last hour the API sends (it omits empty hours), and
// usually ends about this far behind the current time. An estimate: the API doesn't say.
const GSC_SCREEN_LAG_MS = 3 * HOUR_MS;

/** Sums GSC rows: clicks/impressions added, CTR recomputed, position weighted by impressions. */
function aggregate(rows) {
  let c = 0;
  let i = 0;
  let pw = 0;
  for (const r of rows) {
    c += r.clicks || 0;
    i += r.impressions || 0;
    pw += (r.position || 0) * (r.impressions || 0);
  }
  return {
    clicks: c,
    impressions: i,
    ctr: i > 0 ? Number(((c / i) * 100).toFixed(2)) : 0,
    position: i > 0 ? Number((pw / i).toFixed(1)) : null,
  };
}

/**
 * The 24-hour window, like the GSC screen: it ends GSC_SCREEN_LAG_MS before now, or at the
 * latest hour the API reports (`reportedEnd`) if that is later. Hours from the first
 * incomplete one on are partial.
 */
function hourWindow(rows, metadata) {
  const incomplete = metadata?.firstIncompleteHour ? Date.parse(metadata.firstIncompleteHour) : null;
  const times = rows.map((r) => Date.parse(r.keys[0])).filter((t) => !Number.isNaN(t));
  const screenEnd = Math.floor((Date.now() - GSC_SCREEN_LAG_MS) / HOUR_MS) * HOUR_MS;
  const reportedEnd = Math.max(-Infinity, ...times, incomplete ?? -Infinity);
  const end = Math.max(reportedEnd, screenEnd);
  const start = end - 23 * HOUR_MS;
  return { start, end, reportedEnd, prevStart: start - 24 * HOUR_MS, incomplete };
}

function hourlyDateRange(w) {
  const day = (t) => new Date(t).toISOString().slice(0, 10);
  return {
    days: 1,
    hourly: true,
    startDate: day(w.start),
    endDate: day(w.end),
    prevStartDate: day(w.prevStart),
    prevEndDate: day(w.start - HOUR_MS),
    startHour: new Date(w.start).toISOString(),
    endHour: new Date(w.end).toISOString(),
  };
}

/* ------------------------------------------------------------------ helpers */

const cache = new Map();

async function cached(key, ttlMs, load) {
  const hit = cache.get(key);
  if (hit && hit.expiresAt > Date.now()) return hit.value;
  const value = await load();
  if (cache.size > 300) cache.clear();
  cache.set(key, { value, expiresAt: Date.now() + ttlMs });
  return value;
}

const pad = (n) => String(n).padStart(2, '0');
const isoDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addDays = (d, n) => {
  const copy = new Date(d);
  copy.setDate(copy.getDate() + n);
  return copy;
};

const parseDate = (iso) => new Date(`${iso}T00:00:00`);

/** `endDate` (YYYY-MM-DD) is the last day of the current period. */
function dateRanges(days, endDate) {
  const end = endDate ? parseDate(endDate) : addDays(new Date(), -DATA_LAG_DAYS);
  const start = addDays(end, -(days - 1));
  const prevEnd = addDays(start, -1);
  const prevStart = addDays(prevEnd, -(days - 1));
  return {
    days,
    startDate: isoDate(start),
    endDate: isoDate(end),
    prevStartDate: isoDate(prevStart),
    prevEndDate: isoDate(prevEnd),
  };
}

function clampDays(value) {
  const n = Math.round(Number(value)) || 28;
  return Math.min(Math.max(n, 1), MAX_DAYS);
}

/** "YYYY-MM-DD..YYYY-MM-DD" (the date range dialog's custom period) → length and last day. */
function parseCustomRange(value) {
  const match = /^(\d{4}-\d{2}-\d{2})\.\.(\d{4}-\d{2}-\d{2})$/.exec(String(value));
  if (!match) return null;
  const length = Math.round((parseDate(match[2]) - parseDate(match[1])) / (24 * HOUR_MS)) + 1;
  return length >= 1 ? { numDays: clampDays(length), endDate: match[2] } : null;
}

/** "/Blog/My-Post/?utm=x" and "https://www.site.com/blog/my-post" both become "/blog/my-post". */
function normalizePath(input) {
  let p = String(input || '').trim();
  if (/^https?:\/\//i.test(p)) {
    try {
      p = new URL(p).pathname;
    } catch (e) {
      /* keep as is */
    }
  }
  p = p.split(/[?#]/)[0];
  try {
    p = decodeURI(p);
  } catch (e) {
    /* keep encoded */
  }
  if (!p.startsWith('/')) p = `/${p}`;
  p = p.replace(/\/{2,}/g, '/');
  if (p.length > 1) p = p.replace(/\/+$/, '');
  return p.toLowerCase();
}

/** "/blog/{slug}" + entry → "/blog/my-post". "{url|slug}" uses the first non-empty field. */
function buildPath(pattern, entry) {
  let missing = false;
  const out = pattern.replace(/\{([^}]+)\}/g, (_, expr) => {
    const value = expr
      .split('|')
      .map((field) => entry[field.trim()])
      .find((v) => v != null && String(v).trim() !== '');
    if (value == null) {
      missing = true;
      return '';
    }
    return String(value).trim();
  });
  return missing ? null : normalizePath(out);
}

function placeholders(pattern) {
  return [...pattern.matchAll(/\{([^}]+)\}/g)].flatMap((m) => m[1].split('|').map((f) => f.trim()));
}

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const pctChange = (now, before) =>
  before > 0 ? Number((((now - before) / before) * 100).toFixed(1)) : null;

const round = (n, digits = 1) => (n == null ? null : Number(n.toFixed(digits)));

function titleFromPath(path) {
  if (path === '/') return 'Home';
  const last = path.split('/').filter(Boolean).pop() || path;
  return last.replace(/[-_]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

/* ------------------------------------------------------------------ service */

module.exports = ({ strapi }) => ({
  getConfig() {
    const cfg = strapi.config.get(PLUGIN) || {};
    const account = parseServiceAccount({
      keyJson: cfg.serviceAccountJson,
      clientEmail: cfg.clientEmail,
      privateKey: cfg.privateKey,
    });

    let siteUrl = (cfg.siteUrl || '').trim();
    if (/^https?:\/\//i.test(siteUrl) && !siteUrl.endsWith('/')) siteUrl += '/';

    let websiteUrl = (cfg.websiteUrl || '').trim().replace(/\/+$/, '');
    if (!websiteUrl && /^https?:\/\//i.test(siteUrl)) websiteUrl = siteUrl.replace(/\/+$/, '');

    return {
      account,
      siteUrl,
      websiteUrl,
      cacheMs: Math.max(Number(cfg.cacheMinutes) || 60, 1) * 60 * 1000,
      contentTypes: Array.isArray(cfg.contentTypes) ? cfg.contentTypes : [],
    };
  },

  status() {
    const cfg = this.getConfig();
    return {
      gsc: Boolean(cfg.account && cfg.siteUrl),
      serviceAccountEmail: cfg.account?.clientEmail || null,
      siteUrl: cfg.siteUrl || null,
      websiteUrl: cfg.websiteUrl || null,
    };
  },

  clearCache() {
    cache.clear();
  },

  /* ---------------------------------------------------------- Google calls */

  /** Search Analytics query, paging past the 25k-row limit when needed. */
  async gsc(body, maxRows = 25000) {
    const { account, siteUrl } = this.getConfig();
    const url = `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(
      siteUrl
    )}/searchAnalytics/query`;

    const rows = [];
    let startRow = 0;
    // eslint-disable-next-line no-constant-condition
    while (true) {
      const rowLimit = Math.min(25000, maxRows - rows.length);
      const data = await googlePost(account, url, { dataState: DATA_STATE, ...body, rowLimit, startRow }, GSC_LABEL);
      const batch = data.rows || [];
      rows.push(...batch);
      if (batch.length < rowLimit || rows.length >= maxRows) break;
      startRow += batch.length;
    }
    return rows;
  },

  /** Hourly Search Analytics rows (last ~4 days) plus Google's metadata (firstIncompleteHour). */
  async gscHourly(body, extraDimension) {
    const { account, siteUrl } = this.getConfig();
    const url = `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(siteUrl)}/searchAnalytics/query`;
    const today = new Date();
    const data = await googlePost(
      account,
      url,
      {
        ...body,
        startDate: isoDate(addDays(today, -4)),
        endDate: isoDate(addDays(today, 1)),
        dimensions: extraDimension ? ['hour', extraDimension] : ['hour'],
        dataState: 'hourly_all',
        rowLimit: 25000,
      },
      GSC_LABEL
    );
    return { rows: data.rows || [], metadata: data.metadata || {} };
  },

  /**
   * Last complete day of Search Console data, as the GSC screen uses it: the day before
   * Google's `firstIncompleteDate`. Falls back to a fixed lag if Google can't be reached.
   */
  async lastCompleteDate() {
    const { account, siteUrl, cacheMs } = this.getConfig();
    const fallback = isoDate(addDays(new Date(), -DATA_LAG_DAYS));
    if (!account || !siteUrl) return fallback;
    return cached('lastCompleteDate', Math.min(cacheMs, 15 * 60 * 1000), async () => {
      const url = `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(siteUrl)}/searchAnalytics/query`;
      const today = new Date();
      const data = await googlePost(
        account,
        url,
        { startDate: isoDate(addDays(today, -10)), endDate: isoDate(today), dimensions: ['date'], dataState: DATA_STATE, rowLimit: 1 },
        GSC_LABEL
      );
      const firstIncomplete = data.metadata?.firstIncompleteDate;
      return firstIncomplete ? isoDate(addDays(parseDate(firstIncomplete), -1)) : isoDate(addDays(today, -1));
    }).catch(() => fallback);
  },

  /** Length and last day of the requested period: a custom range, or the latest N days. */
  async period(days) {
    return parseCustomRange(days) || { numDays: clampDays(days), endDate: await this.lastCompleteDate() };
  },

  async inspectUrl(inspectionUrl) {
    const { account, siteUrl } = this.getConfig();
    const data = await googlePost(
      account,
      'https://searchconsole.googleapis.com/v1/urlInspection/index:inspect',
      { inspectionUrl, siteUrl },
      GSC_LABEL
    );
    const r = data.inspectionResult || {};
    const idx = r.indexStatusResult || {};
    return {
      verdict: idx.verdict || null, // PASS | NEUTRAL | FAIL
      coverageState: idx.coverageState || null, // e.g. "Submitted and indexed"
      indexingState: idx.indexingState || null,
      robotsTxtState: idx.robotsTxtState || null,
      pageFetchState: idx.pageFetchState || null,
      lastCrawlTime: idx.lastCrawlTime || null,
      crawledAs: idx.crawledAs || null,
      googleCanonical: idx.googleCanonical || null,
      userCanonical: idx.userCanonical || null,
      sitemaps: idx.sitemap || [],
      richResults: (r.richResultsResult?.detectedItems || []).map((i) => i.richResultType),
      richResultsVerdict: r.richResultsResult?.verdict || null,
      inspectionLink: r.inspectionResultLink || null,
    };
  },

  /* ---------------------------------------------------------- Strapi entries */

  async loadEntries() {
    const { contentTypes } = this.getConfig();
    const entries = [];

    for (const ct of contentTypes) {
      const model = strapi.contentTypes[ct.uid];
      if (!model) {
        strapi.log.warn(`[page-performance] Unknown content type "${ct.uid}" in plugin config — skipped.`);
        continue;
      }
      const label = ct.label || model.info?.displayName || ct.uid;
      const fields = [...new Set([...placeholders(ct.path), ct.titleField].filter((f) => f && model.attributes[f]))];

      const docs = [];
      if (model.kind === 'singleType') {
        const doc = await strapi.documents(ct.uid).findFirst({ status: 'published', fields });
        if (doc) docs.push(doc);
      } else {
        const pageSize = 500;
        for (let start = 0; ; start += pageSize) {
          const batch = await strapi.documents(ct.uid).findMany({ status: 'published', fields, start, limit: pageSize });
          docs.push(...batch);
          if (batch.length < pageSize) break;
        }
      }

      for (const doc of docs) {
        const path = buildPath(ct.path, doc);
        if (!path) continue;
        entries.push({
          path,
          title: (ct.titleField && doc[ct.titleField]) || null,
          contentType: ct.uid,
          contentTypeLabel: label,
          documentId: doc.documentId,
          editPath:
            model.kind === 'singleType'
              ? `/content-manager/single-types/${ct.uid}`
              : `/content-manager/collection-types/${ct.uid}/${doc.documentId}`,
        });
      }
    }
    return entries;
  },

  /* ---------------------------------------------------------- overview */

  async getOverview({ days, refresh } = {}) {
    const numDays = clampDays(days);
    if (refresh) this.clearCache();
    const { cacheMs } = this.getConfig();
    const endDate = await this.lastCompleteDate();
    return cached(`overview:${numDays}:${endDate}`, cacheMs, () => this.buildOverview(numDays, endDate));
  },

  async buildOverview(numDays, endDate) {
    const status = this.status();
    const cfg = this.getConfig();
    const range = dateRanges(numDays, endDate);
    const errors = {};

    const current = { startDate: range.startDate, endDate: range.endDate };
    const previous = { startDate: range.prevStartDate, endDate: range.prevEndDate };

    const gscPromise = status.gsc
      ? Promise.all([
          this.gsc({ ...current, dimensions: ['page'] }, 50000),
          this.gsc({ ...previous, dimensions: ['page'] }, 50000),
          this.gsc({ startDate: range.prevStartDate, endDate: range.endDate, dimensions: ['date'] }),
        ]).catch((err) => {
          errors.gsc = err.message;
          return null;
        })
      : Promise.resolve(null);

    const [entries, gscData] = await Promise.all([
      this.loadEntries().catch((err) => {
        errors.strapi = err.message;
        return [];
      }),
      gscPromise,
    ]);

    /* ---- merge everything per normalised path */
    const pages = new Map();
    const row = (path) => {
      if (!pages.has(path)) {
        pages.set(path, {
          path,
          title: null,
          contentType: null,
          contentTypeLabel: 'Not in Strapi',
          documentId: null,
          editPath: null,
          gscUrl: null,
          _gscUrlImpr: -1,
          clicks: 0,
          impressions: 0,
          _posW: 0,
          prevClicks: 0,
          prevImpressions: 0,
          _prevPosW: 0,
        });
      }
      return pages.get(path);
    };

    for (const e of entries) {
      const r = row(e.path);
      if (r.documentId) continue; // first entry wins if two map to the same URL
      Object.assign(r, e);
    }

    if (gscData) {
      const [curRows, prevRows] = gscData;
      for (const g of curRows) {
        const r = row(normalizePath(g.keys[0]));
        r.clicks += g.clicks || 0;
        r.impressions += g.impressions || 0;
        r._posW += (g.position || 0) * (g.impressions || 0);
        if ((g.impressions || 0) > r._gscUrlImpr) {
          r._gscUrlImpr = g.impressions || 0;
          r.gscUrl = g.keys[0];
        }
      }
      for (const g of prevRows) {
        const path = normalizePath(g.keys[0]);
        if (!pages.has(path)) continue; // only needed for comparison
        const r = pages.get(path);
        r.prevClicks += g.clicks || 0;
        r.prevImpressions += g.impressions || 0;
        r._prevPosW += (g.position || 0) * (g.impressions || 0);
      }
    }

    const pageList = [];
    for (const r of pages.values()) {
      const hasData = r.impressions > 0 || r.prevImpressions > 0;
      if (!r.documentId && !hasData) continue;

      const position = r.impressions > 0 ? r._posW / r.impressions : null;
      const prevPosition = r.prevImpressions > 0 ? r._prevPosW / r.prevImpressions : null;

      pageList.push({
        path: r.path,
        // Prefer the exact URL Google knows (keeps the site's trailing-slash style), minus tracking params
        url: r.gscUrl
          ? r.gscUrl.split(/[?#]/)[0]
          : cfg.websiteUrl
            ? `${cfg.websiteUrl}${r.path === '/' ? '/' : r.path}`
            : r.path,
        title: r.title || titleFromPath(r.path),
        contentType: r.contentType,
        contentTypeLabel: r.contentTypeLabel,
        documentId: r.documentId,
        editPath: r.editPath,
        inStrapi: Boolean(r.documentId),
        // Search Console
        clicks: r.clicks,
        impressions: r.impressions,
        ctr: r.impressions > 0 ? round((r.clicks / r.impressions) * 100, 2) : 0,
        position: round(position),
        clicksChange: pctChange(r.clicks, r.prevClicks),
        impressionsChange: pctChange(r.impressions, r.prevImpressions),
        positionChange: position != null && prevPosition != null ? round(position - prevPosition) : null,
      });
    }
    pageList.sort((a, b) => b.clicks - a.clicks || b.impressions - a.impressions);

    /* ---- site totals + daily trend */
    const summary = {};
    const trendMap = new Map();
    const trendRow = (date) => {
      if (!trendMap.has(date)) trendMap.set(date, { date });
      return trendMap.get(date);
    };

    if (gscData) {
      const dateRows = gscData[2];
      const sum = { cur: { c: 0, i: 0, p: 0 }, prev: { c: 0, i: 0, p: 0 } };
      for (const d of dateRows) {
        const date = d.keys[0];
        const bucket = date >= range.startDate ? sum.cur : sum.prev;
        bucket.c += d.clicks || 0;
        bucket.i += d.impressions || 0;
        bucket.p += (d.position || 0) * (d.impressions || 0);
        if (date >= range.startDate) {
          Object.assign(trendRow(date), {
            clicks: d.clicks || 0,
            impressions: d.impressions || 0,
            ctr: round((d.ctr || 0) * 100, 2),
            position: d.position ? round(d.position) : null,
          });
        }
      }
      const ctr = sum.cur.i > 0 ? (sum.cur.c / sum.cur.i) * 100 : 0;
      const prevCtr = sum.prev.i > 0 ? (sum.prev.c / sum.prev.i) * 100 : null;
      const pos = sum.cur.i > 0 ? sum.cur.p / sum.cur.i : null;
      const prevPos = sum.prev.i > 0 ? sum.prev.p / sum.prev.i : null;
      Object.assign(summary, {
        clicks: sum.cur.c,
        impressions: sum.cur.i,
        ctr: round(ctr, 2),
        position: round(pos),
        clicksChange: pctChange(sum.cur.c, sum.prev.c),
        impressionsChange: pctChange(sum.cur.i, sum.prev.i),
        ctrChange: prevCtr != null ? round(ctr - prevCtr, 2) : null, // percentage points
        positionChange: pos != null && prevPos != null ? round(pos - prevPos) : null,
      });
    }

    const trend = [...trendMap.values()].sort((a, b) => a.date.localeCompare(b.date));

    const contentTypes = [];
    const seen = new Set();
    for (const p of pageList) {
      if (p.contentType && !seen.has(p.contentType)) {
        seen.add(p.contentType);
        contentTypes.push({ uid: p.contentType, label: p.contentTypeLabel });
      }
    }

    return {
      status,
      errors,
      dateRange: range,
      summary,
      trend,
      contentTypes,
      pages: pageList,
      generatedAt: new Date().toISOString(),
    };
  },

  /** Small payload for the Home page widget (reuses the cached overview). */
  async getSummary({ days } = {}) {
    const overview = await this.getOverview({ days });
    const { startDate, endDate } = overview.dateRange;
    const errors = { ...overview.errors };

    let topQueries = [];
    if (overview.status.gsc && !errors.gsc) {
      const { cacheMs } = this.getConfig();
      topQueries = await cached(`topQueries:${startDate}:${endDate}`, cacheMs, async () => {
        const rows = await this.gsc({ startDate, endDate, dimensions: ['query'] }, 5);
        return rows.map((r) => ({
          query: r.keys[0],
          clicks: r.clicks || 0,
          impressions: r.impressions || 0,
          position: round(r.position),
        }));
      }).catch((err) => {
        errors.queries = err.message;
        return [];
      });
    }

    return {
      status: overview.status,
      errors,
      dateRange: overview.dateRange,
      summary: overview.summary,
      topPages: overview.pages
        .filter((p) => p.clicks > 0 || p.impressions > 0)
        .slice(0, 5)
        .map(({ path, title, clicks, impressions, position }) => ({ path, title, clicks, impressions, position })),
      topQueries,
      generatedAt: overview.generatedAt,
    };
  },

  /* ---------------------------------------------------------- GSC-style report */

  /** Published Strapi entries by path, cached (used to label rows in the Pages tab). */
  async entriesByPath() {
    const { cacheMs } = this.getConfig();
    return cached('entriesByPath', cacheMs, async () => {
      const map = new Map();
      for (const e of await this.loadEntries()) if (!map.has(e.path)) map.set(e.path, e);
      return map;
    });
  },

  /**
   * How fresh Google's data is ("Last update" on the GSC screen): the end of the latest hour
   * Search Console has reported, counting hours without impressions. Null when it can't be read.
   */
  async lastDataUpdate() {
    if (!this.status().gsc) return null;
    const { cacheMs } = this.getConfig();
    return cached('lastDataUpdate', Math.min(cacheMs, HOURLY_CACHE_MS), async () => {
      const { rows, metadata } = await this.gscHourly({ type: 'web' });
      if (!rows.length) return null;
      return new Date(Math.min(hourWindow(rows, metadata).reportedEnd + HOUR_MS, Date.now())).toISOString();
    }).catch(() => null);
  },

  async getReport(query = {}) {
    const report = await this.buildReport(query); // first: a refresh clears the cache
    return { ...report, dataUpdatedAt: await this.lastDataUpdate() };
  },

  /** Totals (current + previous period) and the daily trend, for the selected type and filters. */
  async buildReport({ days, type, filters, refresh } = {}) {
    if (isHourly(days)) return this.getHourlyReport({ type, filters, refresh });
    if (refresh) this.clearCache();
    const { cacheMs } = this.getConfig();
    const status = this.status();
    const q = parseReportQuery({ type, filters });
    const { numDays, endDate } = await this.period(days);
    const range = dateRanges(numDays, endDate);
    const base = { status, dateRange: range, searchType: q.searchType, filters: q.filters };
    if (!status.gsc) return { ...base, errors: {}, summary: {}, trend: [], generatedAt: new Date().toISOString() };

    const key = `report:${numDays}:${endDate}:${JSON.stringify(q.body)}`;
    return cached(key, cacheMs, async () => {
      const errors = {};
      const current = { startDate: range.startDate, endDate: range.endDate };
      const previous = { startDate: range.prevStartDate, endDate: range.prevEndDate };
      let summary = {};
      let trend = [];
      try {
        const [tot, prevTot, dates] = await Promise.all([
          this.gsc({ ...q.body, ...current }, 1),
          this.gsc({ ...q.body, ...previous }, 1),
          this.gsc({ ...q.body, ...current, dimensions: ['date'] }, 1000),
        ]);
        const t = metricsOf(tot[0]);
        const p = metricsOf(prevTot[0]);
        summary = {
          ...t,
          clicksChange: pctChange(t.clicks, p.clicks),
          impressionsChange: pctChange(t.impressions, p.impressions),
          ctrChange: p.impressions > 0 ? round(t.ctr - p.ctr, 2) : null,
          positionChange: t.position != null && p.position != null ? round(t.position - p.position) : null,
        };
        trend = dates.map((d) => ({ date: d.keys[0], ...metricsOf(d) })).sort((a, b) => a.date.localeCompare(b.date));
      } catch (err) {
        errors.gsc = err.message;
      }
      return { ...base, errors, summary, trend, generatedAt: new Date().toISOString() };
    });
  },

  /** "24 hours": hourly trend, totals vs the 24 hours before, partial hours flagged. */
  async getHourlyReport({ type, filters, refresh } = {}) {
    if (refresh) this.clearCache();
    const status = this.status();
    const q = parseReportQuery({ type, filters });
    const base = { status, searchType: q.searchType, filters: q.filters };
    if (!status.gsc) {
      return { ...base, dateRange: { days: 1, hourly: true }, errors: {}, summary: {}, trend: [], generatedAt: new Date().toISOString() };
    }
    const { cacheMs } = this.getConfig();
    return cached(`hourly:${JSON.stringify(q.body)}`, Math.min(cacheMs, HOURLY_CACHE_MS), async () => {
      try {
        const { rows, metadata } = await this.gscHourly(q.body);
        const w = hourWindow(rows, metadata);
        const at = (r) => Date.parse(r.keys[0]);
        const cur = rows.filter((r) => at(r) >= w.start && at(r) <= w.end);
        const prev = rows.filter((r) => at(r) >= w.prevStart && at(r) < w.start);
        const byHour = new Map(cur.map((r) => [at(r), r]));

        const trend = [];
        for (let t = w.start; t <= w.end; t += HOUR_MS) {
          const r = byHour.get(t);
          trend.push({ date: new Date(t).toISOString(), ...(r ? metricsOf(r) : aggregate([])), partial: w.incomplete != null && t >= w.incomplete });
        }

        const t = aggregate(cur);
        const p = aggregate(prev);
        const summary = {
          ...t,
          clicksChange: pctChange(t.clicks, p.clicks),
          impressionsChange: pctChange(t.impressions, p.impressions),
          ctrChange: p.impressions > 0 ? round(t.ctr - p.ctr, 2) : null,
          positionChange: t.position != null && p.position != null ? round(t.position - p.position) : null,
        };
        return { ...base, dateRange: hourlyDateRange(w), errors: {}, summary, trend, generatedAt: new Date().toISOString() };
      } catch (err) {
        return { ...base, dateRange: { days: 1, hourly: true }, errors: { gsc: err.message }, summary: {}, trend: [], generatedAt: new Date().toISOString() };
      }
    });
  },

  /** One tab of the report: rows grouped by query, page, country, device, search appearance or date. */
  async getReportTable({ days, type, filters, dimension } = {}) {
    const dim = TABLE_DIMENSIONS.includes(dimension) ? dimension : 'query';
    if (isHourly(days)) return this.getHourlyTable({ type, filters, dimension: dim });
    const { cacheMs } = this.getConfig();
    const q = parseReportQuery({ type, filters });
    const { numDays, endDate } = await this.period(days);
    const range = dateRanges(numDays, endDate);
    if (!this.status().gsc) return { dimension: dim, rows: [], errors: {} };

    const key = `table:${dim}:${numDays}:${endDate}:${JSON.stringify(q.body)}`;
    return cached(key, cacheMs, async () => {
      const errors = {};
      let rows = [];
      try {
        const res = await this.gsc(
          { ...q.body, startDate: range.startDate, endDate: range.endDate, dimensions: [dim] },
          dim === 'query' || dim === 'page' ? 1000 : 500
        );
        rows = await this.decorateRows(
          dim,
          res.map((r) => ({ key: r.keys[0], ...metricsOf(r) }))
        );
      } catch (err) {
        errors.gsc = err.message;
      }
      return { dimension: dim, rows, errors };
    });
  },

  /** Table for the "24 hours" range: hourly rows grouped by the tab's dimension, summed over the window. */
  async getHourlyTable({ type, filters, dimension: dim }) {
    if (!this.status().gsc) return { dimension: dim, rows: [], errors: {} };
    const q = parseReportQuery({ type, filters });
    const { cacheMs } = this.getConfig();
    return cached(`hourlyTable:${dim}:${JSON.stringify(q.body)}`, Math.min(cacheMs, HOURLY_CACHE_MS), async () => {
      const errors = {};
      let rows = [];
      try {
        if (dim === 'searchAppearance') {
          return { dimension: dim, rows: await this.hourlySearchAppearance(q.body), errors };
        }
        // Days are derived from the hour keys (GSC's own Pacific-time dates).
        const { rows: raw, metadata } = await this.gscHourly(q.body, dim === 'date' ? undefined : dim);
        const w = hourWindow(raw, metadata);
        const groups = new Map();
        for (const r of raw) {
          const t = Date.parse(r.keys[0]);
          if (t < w.start || t > w.end) continue;
          const key = dim === 'date' ? r.keys[0].slice(0, 10) : r.keys[1];
          if (!groups.has(key)) groups.set(key, []);
          groups.get(key).push(r);
        }
        rows = [...groups.entries()].map(([key, list]) => ({ key, ...aggregate(list) }));
        rows.sort((a, b) => b.clicks - a.clicks || b.impressions - a.impressions);
        rows = await this.decorateRows(dim, rows);
      } catch (err) {
        errors.gsc = err.message;
      }
      return { dimension: dim, rows, errors };
    });
  },

  /**
   * Search appearance over 24 hours. GSC can't group it together with hours, so: list the
   * appearances on their own, then total each one's hours inside the window.
   */
  async hourlySearchAppearance(body) {
    const all = await this.gscHourly(body);
    const w = hourWindow(all.rows, all.metadata);
    // Hour keys carry GSC's Pacific-time offset, so their date part is the date GSC expects.
    const dates = all.rows
      .filter((r) => Date.parse(r.keys[0]) >= w.start && Date.parse(r.keys[0]) <= w.end)
      .map((r) => r.keys[0].slice(0, 10))
      .sort();
    if (!dates.length) return [];

    const appearances = await this.gsc(
      { ...body, startDate: dates[0], endDate: dates[dates.length - 1], dimensions: ['searchAppearance'] },
      500
    );

    const rows = [];
    for (const { keys } of appearances) {
      const only = { dimension: 'searchAppearance', operator: 'equals', expression: keys[0] };
      const filters = [...(body.dimensionFilterGroups?.[0].filters || []), only];
      const hours = await this.gscHourly({ ...body, dimensionFilterGroups: [{ groupType: 'and', filters }] });
      const inWindow = hours.rows.filter((r) => Date.parse(r.keys[0]) >= w.start && Date.parse(r.keys[0]) <= w.end);
      if (inWindow.length) rows.push({ key: keys[0], ...aggregate(inWindow) });
    }
    return rows.sort((a, b) => b.clicks - a.clicks || b.impressions - a.impressions);
  },

  /** Sorts the Days tab and labels Pages-tab rows with their Strapi entry. */
  async decorateRows(dim, input) {
    let rows = input;
    if (dim === 'date') rows = [...rows].sort((a, b) => b.key.localeCompare(a.key));
    if (dim === 'page') {
      const entries = await this.entriesByPath().catch(() => new Map());
      rows = rows.map((r) => {
        const path = normalizePath(r.key);
        const e = entries.get(path);
        return {
          ...r,
          path,
          title: e?.title || titleFromPath(path),
          contentTypeLabel: e?.contentTypeLabel || 'Not in Strapi',
          inStrapi: Boolean(e),
          editPath: e?.editPath || null,
        };
      });
    }
    return rows;
  },

  /* ---------------------------------------------------------- one page */

  async getPageDetail({ path, url, days } = {}) {
    const cleanPath = normalizePath(path || url);
    const { cacheMs, websiteUrl } = this.getConfig();
    const inspectionUrl = url && /^https?:\/\//i.test(url) ? url : websiteUrl ? `${websiteUrl}${cleanPath}` : null;

    const { numDays, endDate } = await this.period(days);
    return cached(`page:${numDays}:${endDate}:${cleanPath}`, cacheMs, () =>
      this.buildPageDetail(numDays, cleanPath, inspectionUrl, endDate)
    );
  },

  async buildPageDetail(numDays, path, inspectionUrl, endDate) {
    const status = this.status();
    const range = dateRanges(numDays, endDate);
    const current = { startDate: range.startDate, endDate: range.endDate };
    const previous = { startDate: range.prevStartDate, endDate: range.prevEndDate };
    const errors = {};
    const result = { status, path, url: inspectionUrl, dateRange: range, errors };

    const pathRe = path === '/' ? '' : escapeRegex(path);

    const jobs = [];

    if (status.gsc) {
      const pageFilter = [
        {
          filters: [
            { dimension: 'page', operator: 'includingRegex', expression: `(?i)^https?://[^/]+${pathRe}/?([?#].*)?$` },
          ],
        },
      ];
      const q = (dates, dimensions, maxRows = 1000) =>
        this.gsc({ ...dates, dimensions, dimensionFilterGroups: pageFilter }, maxRows);

      jobs.push(
        Promise.all([
          q(current, []),
          q(previous, []),
          q(current, ['date']),
          q(current, ['query'], 200),
          q(current, ['device']),
          q(current, ['country'], 20),
          q(current, ['searchAppearance']),
        ])
          .then(([tot, prevTot, dates, queries, devices, countries, appearance]) => {
            const t = tot[0] || {};
            const p = prevTot[0] || {};
            const metrics = (r) => ({
              clicks: r.clicks || 0,
              impressions: r.impressions || 0,
              ctr: round((r.ctr || 0) * 100, 2),
              position: r.position ? round(r.position) : null,
            });
            result.search = {
              ...metrics(t),
              clicksChange: pctChange(t.clicks || 0, p.clicks || 0),
              impressionsChange: pctChange(t.impressions || 0, p.impressions || 0),
              positionChange: t.position && p.position ? round(t.position - p.position) : null,
              trend: dates.map((d) => ({ date: d.keys[0], ...metrics(d) })),
              queries: queries.map((d) => ({ query: d.keys[0], ...metrics(d) })),
              devices: devices.map((d) => ({ device: d.keys[0], ...metrics(d) })),
              countries: countries.map((d) => ({ country: d.keys[0], ...metrics(d) })),
              searchAppearance: appearance.map((d) => ({ type: d.keys[0], ...metrics(d) })),
            };
          })
          .catch((err) => {
            errors.gsc = err.message;
          })
      );

      if (inspectionUrl) {
        jobs.push(
          cached(`inspect:${inspectionUrl}`, 12 * 60 * 60 * 1000, () => this.inspectUrl(inspectionUrl))
            .then((indexStatus) => {
              result.indexStatus = indexStatus;
            })
            .catch((err) => {
              errors.inspection = err.message;
            })
        );
      }
    }

    await Promise.all(jobs);

    result.trend = [...(result.search?.trend || [])].sort((a, b) => a.date.localeCompare(b.date));

    return result;
  },
});

module.exports.normalizePath = normalizePath;
module.exports.buildPath = buildPath;
