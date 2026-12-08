import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'
import { Miniflare } from 'miniflare'

export const workspace = fileURLToPath(new URL('../../', import.meta.url))

export async function createRuntime(entry, options) {
  const built = await build({
    absWorkingDir: workspace, entryPoints: [resolve(workspace, 'apps/worker/src', entry)], bundle: true,
    format: 'esm', platform: 'browser', target: 'es2022', conditions: ['workerd', 'worker', 'browser'],
    external: ['cloudflare:*', 'node:*'], write: false, minify: true, legalComments: 'none',
  })
  return new Miniflare({
    name: 'derby-deck-local', host: '127.0.0.1', modules: true, script: built.outputFiles[0].text,
    compatibilityDate: '2026-07-30', compatibilityFlags: ['nodejs_compat'],
    durableObjects: { SYNC_BACKEND: { className: 'DerbySync', useSQLite: true }, EVENT_OUTPUTS: { className: 'EventOutputs', useSQLite: true } },
    ...options,
  })
}
