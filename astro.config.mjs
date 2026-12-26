import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';

export default defineConfig({
  site: 'https://jiedianku2027.top',
  trailingSlash: 'always',
  output: 'static',
  build: {
    format: 'directory',
    assets: '_jdk_assets',
  },
  integrations: [
    sitemap({
      filter: (page) => {
        const u = new URL(page);
        if (u.pathname === '/404/' || u.pathname === '/404.html') return false;
        if (u.pathname.startsWith('/search/')) return false;
        return true;
      },
      serialize: (item) => {
        return {
          ...item,
          lastmod: new Date('2026-12-26T00:00:00+08:00').toISOString(),
        };
      },
    }),
  ],
  security: {
    checkOrigin: true,
  },
});
