import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { cp, mkdir, mkdtemp, readFile, rm, symlink } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { basename, dirname, extname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { serialize, deserialize } from 'node:v8'
import { chromium } from '@playwright/test'

const root = fileURLToPath(new URL('../../', import.meta.url))
const workerRequire = createRequire(join(root, 'apps/worker/package.json'))
const { Miniflare } = workerRequire('miniflare')
const { generateKeyPair, SignJWT, exportJWK } = await import(pathToFileURL(workerRequire.resolve('jose')).href)
const build = JSON.parse(await readFile(join(root, 'apps/worker/build-config.json'), 'utf8'))
const sdk = join(root, 'node_modules/@alchemy.run/cloudflare')
const sdkVersion = JSON.parse(await readFile(join(sdk, 'package.json'), 'utf8')).version
assert.equal(sdkVersion, '2.0.0-beta.87', 'Review the Alchemy build-child protocol when upgrading the SDK')

async function buildWebsite(directory) {
  const web = resolve(directory, build.rootDir)
  await mkdir(dirname(web), { recursive: true })
  await cp(resolve(root, build.rootDir), web, {
    recursive: true, filter: file => !['node_modules', 'dist', '.wrangler', '.alchemy'].includes(basename(file)),
  })
  // Keep Vite output private to this test. Resolve packages and shared sources from the frozen checkout.
  for (const [source, target] of [
    ['node_modules', join(directory, 'node_modules')],
    ['packages', join(directory, 'packages')],
    ['apps/worker', join(directory, 'apps/worker')],
    [join(build.rootDir, 'node_modules'), join(web, 'node_modules')],
  ]) await symlink(join(root, source), target, 'junction')
  for (const file of ['package.json', 'tsconfig.base.json', 'pnpm-workspace.yaml', 'pnpm-lock.yaml']) {
    await cp(join(root, file), join(directory, file))
  }
  // Website.Vite sends this V8 message to its one-shot compiler. It requires no account or state backend.
  const outputPath = join(directory, 'build.v8')
  const child = spawnSync(process.execPath, [
    '--import', join(root, 'node_modules/alchemy/bin/register-oxc.js'),
    join(sdk, 'lib/Workers/ViteBuildChildRunner.js'),
  ], {
    cwd: web, env: { PATH: process.env.PATH, NODE_ENV: 'production' },
    input: serialize({
      rootDir: web, main: resolve(web, build.main), env: {},
      compatibilityDate: build.compatibility.date, compatibilityFlags: build.compatibility.flags, outputPath,
    }),
    stdio: ['pipe', 'inherit', 'inherit'],
  })
  if (child.error) throw child.error
  assert.equal(child.status, 0, 'Alchemy Vite build failed')
  return { ...deserialize(await readFile(outputPath)), rootDir: web }
}

async function checkWebsite({ clientDirectory, serverBundle, rootDir }) {
  const email = 'operator@derby.test'
  const issuer = 'https://local-release.cloudflareaccess.com'
  const audience = 'derby-deck-local-release'
  const { publicKey, privateKey } = await generateKeyPair('RS256')
  const key = { ...await exportJWK(publicKey), kid: 'local', alg: 'RS256' }
  const token = await new SignJWT({ email }).setProtectedHeader({ alg: 'RS256', kid: 'local' })
    .setSubject(email).setIssuer(issuer).setAudience(audience).setExpirationTime('5m').sign(privateKey)

  // Preserve Alchemy's module paths for any relative imports between emitted chunks.
  const types = { '.js': 'ESModule', '.mjs': 'ESModule', '.cjs': 'CommonJS', '.wasm': 'CompiledWasm', '.txt': 'Text', '.sql': 'Text', '.html': 'Text' }
  const modules = serverBundle.files.filter(file => !file.path.endsWith('.map')).map(file => {
    const type = types[extname(file.path)] ?? 'Data'
    const contents = ['ESModule', 'CommonJS', 'Text'].includes(type)
      ? Buffer.from(file.content).toString('utf8') : file.content
    return { type, path: resolve(rootDir, file.path), contents }
  })
  const runtime = new Miniflare({
    host: '127.0.0.1', port: 0, workers: [
      {
        name: 'access-fixture', modules: true, bindings: { ASSERTION: token }, serviceBindings: { APP: 'race-app' },
        script: `export default { fetch(request, env) {
          const headers = new Headers(request.headers)
          headers.set('Cf-Access-Jwt-Assertion', env.ASSERTION)
          return env.APP.fetch(new Request(request, { headers }))
        } }`,
      },
      {
        name: 'race-app', modules, modulesRoot: rootDir,
        // Miniflare's workerd supports compatibility flags through its pinned release date.
        compatibilityDate: '2026-07-30', compatibilityFlags: build.compatibility.flags,
        durableObjects: { SYNC_BACKEND: { className: 'DerbySync', useSQLite: true }, EVENT_OUTPUTS: { className: 'EventOutputs', useSQLite: true } },
        assets: {
          directory: clientDirectory, binding: 'ASSETS',
          routerConfig: { has_user_worker: true, invoke_user_worker_ahead_of_assets: true },
          assetConfig: { not_found_handling: 'single-page-application' },
        },
        bindings: { ACCESS_ISSUER: issuer, ACCESS_AUD: audience, CREATORS: [email], EVENT_GRANTS: {}, PUBLIC_HOSTNAME:'screens.derby.test' },
        outboundService: request => request.url === issuer + '/cdn-cgi/access/certs'
          ? Response.json({ keys: [key] }) : new Response(null, { status: 403 }),
      },
    ],
  })
  try {
    const origin = await runtime.ready
    const app = await runtime.getWorker('race-app')
    assert.equal((await app.fetch(new URL('/api/session', origin))).status, 401)
    assert.equal((await app.fetch('https://screens.derby.test/api/session')).status, 404)
    const shell = await app.fetch('https://screens.derby.test/index.html', {redirect:'manual'})
    assert.equal(shell.status, 200, 'Public Workbox installation requires the spectator shell.')
    assert.match(shell.headers.get('Content-Type') ?? '', /text\/html/)
    const browser = await chromium.launch()
    try {
      const primary = await browser.newContext()
      const operator = await primary.newPage()
      const observer = await browser.newPage() // Independent context and local SQLite storage.
      await operator.goto(origin.href)
      await operator.getByLabel('Event type', { exact: true }).selectOption('rehearsal')
      await operator.getByLabel('Event name').fill('Release rehearsal')
      await operator.getByRole('button', { name: 'Create event', exact: true }).click()
      await operator.getByTestId('event-title').waitFor()
      await observer.goto(operator.url())
      await observer.getByTestId('event-title').waitFor()
      await operator.getByRole('button', { name: 'Simulate finish' }).click()
      await observer.getByTestId('heat-history').getByText('Heat 1', { exact: true }).waitFor()
      await observer.getByRole('button', { name: 'Outlaw', exact: true }).click()
      await observer.getByRole('button', { name: 'Simulate finish' }).click()
      await operator.getByRole('button', { name: 'Outlaw', exact: true }).click()
      await operator.getByTestId('heat-history').getByText('Heat 1', { exact: true }).waitFor()
      await operator.waitForFunction(() => !!navigator.serviceWorker.controller)
      await primary.setOffline(true)
      await operator.reload()
      await operator.getByTestId('heat-history').getByText('Heat 1', { exact: true }).waitFor()
    } finally { await browser.close() }
  } finally { await runtime.dispose() }
}

const directory = await mkdtemp(join(tmpdir(), 'derby-release-'))
try {
  await checkWebsite(await buildWebsite(directory))
  console.log('Alchemy build, authenticated two-station sync, and offline reopening passed.')
} finally { await rm(directory, { recursive: true, force: true }) }
