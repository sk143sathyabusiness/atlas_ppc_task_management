import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

// Guard against deploying the SOURCE tree instead of the Vite build.
// Runs right before `wrangler deploy` (see package.json "deploy").

const dist = 'dist'
const problems = []

if (!existsSync(join(dist, 'index.html'))) {
  console.error('Refusing to deploy: dist/index.html is missing - run the build first.')
  process.exit(1)
}

const html = readFileSync(join(dist, 'index.html'), 'utf8')
const asset = html.match(/\/assets\/index-[A-Za-z0-9_-]+\.js/)

if (!asset) problems.push('dist/index.html does not reference a built /assets/index-*.js bundle')
if (html.includes('/src/main.tsx')) {
  problems.push('dist/index.html references the SOURCE entry /src/main.tsx - this would deploy the source tree')
}

function walk(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) walk(path)
    else if (/\.(tsx|ts)$/.test(name)) problems.push(`TypeScript source found in dist: ${path}`)
  }
}
walk(dist)

// The engine API URL must be baked into the bundle at build time.
// Without it BASE is '' and uploads POST to the Worker origin (405).
if (asset) {
  const bundle = readFileSync(join(dist, asset[0].replace(/^\//, '')), 'utf8')
  if (!bundle.includes('trims-automation-api.onrender.com')) {
    problems.push(
      'built bundle is missing the engine API URL (VITE_ENGINE_API_URL was not set at build time)',
    )
  }
  if (bundle.includes('X-Atlas-Key') || bundle.includes('X-Atlas-User')) {
    problems.push('built bundle contains static Atlas API auth headers; use Supabase session tokens instead')
  }
}

if (problems.length) {
  console.error('Refusing to deploy:\n - ' + problems.join('\n - '))
  process.exit(1)
}

console.log(`dist OK: ${asset[0]}`)
