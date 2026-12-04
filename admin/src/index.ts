import { ChartCircle } from '@strapi/icons';
import { PLUGIN_ID } from './utils/format';

export default {
  register(app: any) {
    app.registerPlugin({ id: PLUGIN_ID, name: 'Page Performance' });

    // Left sidebar entry + the full Page Performance screen at /admin/plugins/page-performance
    app.addMenuLink({
      to: `plugins/${PLUGIN_ID}`,
      icon: ChartCircle,
      intlLabel: { id: `${PLUGIN_ID}.menu`, defaultMessage: 'Page Performance' },
      permissions: [],
      Component: () => import('./pages/PagePerformancePage'),
    });

    // Card on the Strapi Home page; clicking it opens the screen above
    app.widgets?.register({
      id: 'overview',
      pluginId: PLUGIN_ID,
      icon: ChartCircle,
      title: { id: `${PLUGIN_ID}.widget.title`, defaultMessage: 'Page Performance' },
      link: {
        label: { id: `${PLUGIN_ID}.widget.link`, defaultMessage: 'View page performance' },
        href: `/plugins/${PLUGIN_ID}`,
      },
      component: async () => (await import('./components/PerformanceWidget')).PerformanceWidget,
    });
  },
};
