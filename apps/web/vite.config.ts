import { execSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { livestoreDevtoolsPlugin } from '@livestore/devtools-vite'
import { VitePWA } from 'vite-plugin-pwa'

/** Package version plus commit, so operators can compare laptops in Device status. */
function appVersion() {
  const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string }
  try { return version + ' (' + execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim() + ')' }
  catch { return version }
}

export default defineConfig(({ command }) => ({
  define: { __APP_VERSION__: JSON.stringify(appVersion()) },
  plugins: [
    vue(),
    ...(command === 'serve' ? [livestoreDevtoolsPlugin({ schemaPath: './src/schema.ts' })] : []),
    VitePWA({
      registerType: 'prompt',
      injectRegister: false,
      manifest: {
        id: '/',
        name: 'Derby Deck',
        short_name: 'Derby Deck',
        start_url: '/',
        display: 'standalone',
        theme_color: '#183b45',
        background_color: '#F3F6F6',
        icons: [192, 512].map((size) => ({
          src: `/icon-${size}.png`,
          sizes: `${size}x${size}`,
          type: 'image/png',
        })),
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,wasm,png,webmanifest,woff2,ttf}'],
        maximumFileSizeToCacheInBytes: 12 * 1024 * 1024,
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api\//, /^\/cdn-cgi\//],
        clientsClaim: true,
        skipWaiting: false,
      },
    }),
  ],
  optimizeDeps: {
    exclude: ['@livestore/wa-sqlite'],
    include: ['@livestore/adapter-web/worker', '@livestore/sync-cf/client'],
  },
  worker: { format: 'es' },
  build: { target: 'es2022', license: { fileName: 'third-party-licenses.md' } },
  server: {
    proxy: { '/api': { target: 'http://127.0.0.1:4173', ws: true, changeOrigin: true, rewriteWsOrigin: true } },
  },
}))
