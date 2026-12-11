import { execSync } from 'node:child_process';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import changelog from './public/changelog.json' with { type: 'json' };

function commit(): string {
  if (process.env.GITHUB_SHA) return process.env.GITHUB_SHA.slice(0, 7);
  try {
    return execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] })
      .toString()
      .trim();
  } catch {
    return 'dev';
  }
}

// The version is the changelog's first entry (docs/MODERNIST.md, stage 5).
const version = changelog[0]?.version;
if (!version) throw new Error('public/changelog.json has no entries');

// Served from https://crispy-lettuce.github.io/DART/
export default defineConfig({
  base: '/DART/',
  define: {
    __APP_VERSION__: JSON.stringify(version),
    // Shown beside the version in More → Help → About.
    __APP_COMMIT__: JSON.stringify(commit()),
  },
  plugins: [
    react(),
    VitePWA({
      registerType: 'prompt',
      includeAssets: ['icon.svg', 'apple-touch-icon.png'],
      manifest: {
        id: '/DART/',
        name: 'DART',
        short_name: 'DART',
        description: 'Free darts scorekeeper for a real board.',
        lang: 'en-GB',
        start_url: '/DART/',
        scope: '/DART/',
        display: 'standalone',
        orientation: 'any',
        background_color: '#141414',
        theme_color: '#141414',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        // changelog.json is left out on purpose: the update bar fetches it fresh to name the waiting version.
        navigateFallback: 'index.html',
      },
    }),
  ],
});
