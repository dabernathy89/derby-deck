import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { createRuntime, workspace } from './local-runtime.mjs'

const directory = resolve(workspace, 'apps/web/dist')
if (!existsSync(resolve(directory, 'index.html'))) throw new Error('Build the application with pnpm build first.')
const runtime = await createRuntime('local.ts', {
  port: Number(process.env.PORT ?? 4173),
  durableObjectsPersist: resolve(process.env.DERBY_STATE_DIR ?? resolve(workspace, '.runtime/derby-deck')),
  // The loopback runner signs in whichever test user the cookie names, so sign-in is open here.
  bindings: { CREATORS: ['operator@derby.test'], EVENT_GRANTS: JSON.parse(process.env.DERBY_EVENT_GRANTS ?? '{}'), SIGN_IN_OPEN: true },
  assets: {
    directory, binding: 'ASSETS', routerConfig: { has_user_worker: true, invoke_user_worker_ahead_of_assets: true },
    assetConfig: { not_found_handling: 'single-page-application' },
  },
})
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, async () => { await runtime.dispose(); process.exit(0) })
console.log(`Derby Deck is running at ${await runtime.ready}`)
