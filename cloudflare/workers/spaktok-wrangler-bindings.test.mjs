// Wrangler coverage guard: every deployable Worker entrypoint in
// cloudflare/workers must be referenced by exactly one wrangler config,
// every binding the source reads (env.X) must be declared, and no secret
// may ever be committed in a wrangler file. This keeps the repo the single
// source of truth for Cloudflare deployments (Phase 1a, 2026-12-29).
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {fileURLToPath} from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const workersDir = path.join(root, 'cloudflare/workers')
const D1_ID = 'e18619f5-76ec-42e5-b601-3e5f06ae7731'
const PRIVATE_BUCKET = 'spaktok-private-drafts'

// Deployable entrypoints: source files that export a Worker handler.
// Classic-format files use addEventListener instead of export default.
function entrypoints() {
  return fs.readdirSync(workersDir)
    .filter((name) => /\.(mjs|js)$/.test(name) && !/\.test\.(mjs|js)$/.test(name))
    .filter((name) => {
      const src = fs.readFileSync(path.join(workersDir, name), 'utf8')
      return /export\s+default\s*\{/.test(src) || /addEventListener\s*\(\s*['"]fetch['"]/.test(src)
    })
    .sort()
}

// All wrangler configs in the repo root (TOML + JSONC), parsed just enough
// for guard purposes: name, main entrypoint and declared bindings.
function configs() {
  const out = []
  for (const name of fs.readdirSync(root)) {
    if (!/^wrangler(\..+)?\.(toml|jsonc)$/.test(name)) continue
    const text = fs.readFileSync(path.join(root, name), 'utf8')
    out.push({file: name, text})
  }
  return out.sort((a, b) => a.file.localeCompare(b.file))
}

function mainOf(text) {
  const m = text.match(/main\s*=\s*"([^"]+)"/) || text.match(/"main"\s*:\s*"([^"]+)"/)
  return m ? m[1] : null
}

function bindingsOf(text) {
  const found = new Set()
  for (const m of text.matchAll(/binding\s*=\s*"([A-Z_][A-Z0-9_]*)"/g)) found.add(m[1])
  for (const m of text.matchAll(/"binding"\s*:\s*"([A-Z_][A-Z0-9_]*)"/g)) found.add(m[1])
  return found
}

function envReadsOf(entry) {
  const src = fs.readFileSync(path.join(root, entry), 'utf8')
  const found = new Set()
  for (const m of src.matchAll(/env\.([A-Z_][A-Z0-9_]*)/g)) found.add(m[1])
  // Classic runtime: bindings are global variables.
  for (const m of src.matchAll(/globalThis\.([A-Z_][A-Z0-9_]*)/g)) found.add(m[1])
  return found
}

// Env names that are secrets, never plain [vars]: they must not appear in
// any wrangler config file, only as Worker secrets set out-of-band.
const SECRET_ENV = /PRIVATE_KEY|SIGNING_KEY|API_TOKEN|SECRET|PASSWORD|_KEY$|_TOKEN$/

test('every Worker entrypoint is referenced by exactly one wrangler config', () => {
  const all = configs()
  for (const entry of entrypoints()) {
    const owners = all.filter((c) => mainOf(c.text) === `cloudflare/workers/${entry}`)
    assert.equal(owners.length, 1,
      `${entry} must be referenced by exactly one wrangler config, found: ${owners.map((o) => o.file).join(', ') || 'none'}`)
  }
})

test('every wrangler main points at an existing Worker entrypoint', () => {
  const entries = new Set(entrypoints().map((e) => `cloudflare/workers/${e}`))
  for (const c of configs()) {
    const main = mainOf(c.text)
    if (c.file === 'wrangler.jsonc') {
      // Root app config has no main yet (Next.js app, not a Worker entry).
      assert.equal(main, null, 'wrangler.jsonc must not declare a Worker main')
      continue
    }
    assert.ok(main, `${c.file} declares no main entrypoint`)
    assert.ok(entries.has(main), `${c.file} main=${main} is not a Worker entrypoint`)
  }
})

test('every env binding a Worker reads is declared in its wrangler config', () => {
  for (const c of configs()) {
    const main = mainOf(c.text)
    if (!main) continue
    const declared = bindingsOf(c.text)
    const declaredVars = new Set(
      [...c.text.matchAll(/^\s*([A-Z_][A-Z0-9_]*)\s*=/gm)].map((m) => m[1]))
    for (const name of envReadsOf(main)) {
      if (SECRET_ENV.test(name)) continue // secrets are set out-of-band
      assert.ok(declared.has(name) || declaredVars.has(name),
        `${c.file}: ${main} reads env.${name} but it is not declared as a binding or var`)
    }
  }
})

test('all D1 bindings point at spaktok-primary and all R2 buckets are private', () => {
  for (const c of configs()) {
    for (const m of c.text.matchAll(/database_id\s*=\s*"([^"]+)"/g))
      assert.equal(m[1], D1_ID, `${c.file}: unexpected D1 database_id ${m[1]}`)
    for (const m of c.text.matchAll(/database_name\s*=\s*"([^"]+)"/g))
      assert.equal(m[1], 'spaktok-primary', `${c.file}: unexpected D1 database_name ${m[1]}`)
    for (const m of c.text.matchAll(/bucket_name\s*=\s*"([^"]+)"/g))
      assert.equal(m[1], PRIVATE_BUCKET, `${c.file}: unexpected R2 bucket ${m[1]}`)
  }
})

test('no secret is committed in any wrangler config', () => {
  for (const c of configs()) {
    for (const m of c.text.matchAll(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*"([^"]*)"/gm)) {
      assert.ok(!SECRET_ENV.test(m[1]),
        `${c.file}: secret-looking var ${m[1]} must never be committed`)
      assert.ok(!/BEGIN [A-Z ]*PRIVATE KEY/.test(m[2]), `${c.file}: private key material found`)
    }
  }
})
