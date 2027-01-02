import { createRouter } from 'sv-router';
import Layout from './Layout.svelte';
import Home from './pages/Home.svelte';
import NotFound from './pages/NotFound.svelte';
import Page from './pages/Page.svelte';

export const router = createRouter({
  '/': Home,
  '/:page': Page,
  '/cove': {
    '/collections': {
      '/': () => import('./pages/collections/Collection.svelte'),
      '/:id': () => import('./pages/collections/Collection.svelte'),
      layout: () => import('./pages/collections/Collections.svelte'),
    },
    '/settings': {
      '/': () => import('./pages/settings/Home.svelte'),
      '/services': {
        '/': () => import('./pages/settings/AddService.svelte'),
        '/new': () => import('./pages/settings/AddService.svelte'),
        '/new/:plugin/:type': () => import('./pages/settings/NewService.svelte'),
        '/:id': () => import('./pages/settings/EditService.svelte'),
        layout: () => import('./pages/settings/Services.svelte'),
      },
      '/pages': {
        '/': () => import('./pages/settings/AddPage.svelte'),
        '/new': () => import('./pages/settings/AddPage.svelte'),
        '/new/dashboard': () => import('./pages/settings/PageForm.svelte'),
        '/new/:plugin/:type': () => import('./pages/settings/NewPage.svelte'),
        '/:id': () => import('./pages/settings/EditPage.svelte'),
        layout: () => import('./pages/settings/Pages.svelte'),
      },
      '/plugins': {
        '/': () => import('./pages/settings/AddPlugin.svelte'),
        '/new': () => import('./pages/settings/AddPlugin.svelte'),
        '/:id': () => import('./pages/settings/Plugin.svelte'),
        layout: () => import('./pages/settings/Plugins.svelte'),
      },
      '/secrets': () => import('./pages/settings/Secrets.svelte'),
      '/theme': () => import('./pages/settings/Theme.svelte'),
      layout: () => import('./pages/settings/Settings.svelte'),
    },
  },
  '*': NotFound,
  layout: Layout,
});
