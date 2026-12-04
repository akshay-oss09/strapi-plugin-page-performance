'use strict';

const controllers = require('./controllers');
const routes = require('./routes');
const performance = require('./services/performance');

module.exports = {
  config: {
    default: {
      // Google Search Console property, exactly as shown in GSC:
      // "https://www.example.com/" (URL-prefix) or "sc-domain:example.com" (domain property)
      siteUrl: '',
      // Public website origin, used to build page links, e.g. "https://www.example.com"
      websiteUrl: '',
      // Service account key: the whole JSON file as one string…
      serviceAccountJson: '',
      // …or the two fields separately
      clientEmail: '',
      privateKey: '',
      // How long Google responses are cached in memory
      cacheMinutes: 60,
      // Which Strapi content types are pages on the website, and their URL pattern.
      // `{field}` is replaced by the entry's field; `{a|b}` uses the first non-empty one.
      contentTypes: [],
    },
    validator(config) {
      if (!Array.isArray(config.contentTypes)) {
        throw new Error('[page-performance] `contentTypes` must be an array.');
      }
      for (const ct of config.contentTypes) {
        if (!ct || typeof ct.uid !== 'string' || typeof ct.path !== 'string') {
          throw new Error('[page-performance] each contentTypes item needs `uid` and `path`.');
        }
      }
    },
  },

  register() {},

  bootstrap({ strapi }) {
    const status = strapi.plugin('page-performance').service('performance').status();
    if (!status.gsc) {
      strapi.log.info(
        '[page-performance] Google is not configured yet — set GSC_SITE_URL and GOOGLE_SERVICE_ACCOUNT_JSON.'
      );
    }
  },

  controllers,
  routes,
  services: { performance },
};
