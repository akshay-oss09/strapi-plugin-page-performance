'use strict';

const service = (strapi) => strapi.plugin('page-performance').service('performance');

module.exports = {
  performance: ({ strapi }) => ({
    /** GET /page-performance/status — which Google sources are configured (no secrets). */
    async status(ctx) {
      ctx.body = { data: service(strapi).status() };
    },

    /** GET /page-performance/overview?days=28&refresh=true — site totals, trend and all pages. */
    async overview(ctx) {
      const { days, refresh } = ctx.query;
      ctx.body = { data: await service(strapi).getOverview({ days, refresh: refresh === 'true' }) };
    },

    /** GET /page-performance/summary?days=28 — small payload for the Home page widget. */
    async summary(ctx) {
      ctx.body = { data: await service(strapi).getSummary({ days: ctx.query.days }) };
    },

    /** GET /page-performance/report?days=28&type=web&filters=[{dimension,operator,expression}]&refresh=true */
    async report(ctx) {
      const { days, type, filters, refresh } = ctx.query;
      ctx.body = { data: await service(strapi).getReport({ days, type, filters, refresh: refresh === 'true' }) };
    },

    /** GET /page-performance/report/search-types?days=28 — search types that have data in GSC. */
    async searchTypes(ctx) {
      ctx.body = { data: await service(strapi).getSearchTypes({ days: ctx.query.days }) };
    },

    /** GET /page-performance/report/table?dimension=query|page|country|device|searchAppearance|date&days=&type=&filters= */
    async reportTable(ctx) {
      const { days, type, filters, dimension } = ctx.query;
      ctx.body = { data: await service(strapi).getReportTable({ days, type, filters, dimension }) };
    },

    /** GET /page-performance/page?path=/blog/x&url=https://...&days=28 — one page in detail. */
    async page(ctx) {
      const { path, url, days } = ctx.query;
      if (!path && !url) return ctx.badRequest('path or url is required');
      ctx.body = { data: await service(strapi).getPageDetail({ path, url, days }) };
    },
  }),
};
