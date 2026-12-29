/**
 * Admin routes, served under /page-performance/*.
 * Every signed-in admin user can use them.
 * Never add `auth: false` here — these responses contain your Search Console data.
 */
const adminOnly = { policies: ['admin::isAuthenticatedAdmin'] };

export default {
  admin: {
    type: 'admin',
    routes: [
      { method: 'GET', path: '/status', handler: 'performance.status', config: adminOnly },
      { method: 'GET', path: '/overview', handler: 'performance.overview', config: adminOnly },
      { method: 'GET', path: '/summary', handler: 'performance.summary', config: adminOnly },
      { method: 'GET', path: '/page', handler: 'performance.page', config: adminOnly },
      { method: 'GET', path: '/report', handler: 'performance.report', config: adminOnly },
      { method: 'GET', path: '/report/table', handler: 'performance.reportTable', config: adminOnly },
    ],
  },
};
