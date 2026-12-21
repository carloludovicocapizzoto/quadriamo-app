import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, it } from 'node:test'

it('protects the static Alpha pages and keeps scripts compatible with the response policy', () => {
  const headers = readFileSync('public/_headers', 'utf8')
  assert.match(headers, /^\/\*\r?\n/)
  assert.match(headers, /Content-Security-Policy: .*frame-ancestors 'none'.*script-src 'self'/)
  assert.match(headers, /X-Content-Type-Options: nosniff/)
  assert.match(headers, /Referrer-Policy: no-referrer/)
  const pages = readdirSync('public').filter(file => file.endsWith('.html')).map(file => 'public/' + file)
  for (const file of ['index.html', 'app/index.html', ...pages]) {
    const html = readFileSync(file, 'utf8')
    for (const [script] of html.matchAll(/<script\b[^>]*>/gi)) {
      assert.match(script, /\bsrc=["'](?!\/\/|[a-z]+:)/i, file)
    }
    assert.doesNotMatch(html, /\son(?:click|load|submit|error)\s*=/i, file)
  }
})

const licenses = [
  ['public/fonts/Inter-LICENSE.txt', 'The Inter Project Authors'],
  ['public/fonts/DMSans-OFL.txt', 'The DM Sans Project Authors'],
  ['public/fonts/DMSerifDisplay-OFL.txt', 'Copyright 2019 Google LLC'],
]

describe('bundled font license notices', () => {
  it('ships an OFL 1.1 notice alongside every bundled font family', () => {
    for (const [file, copyright] of licenses) {
      const text = readFileSync(resolve(process.cwd(), file), 'utf8')
      assert.ok(text.includes(copyright), `${file} must identify the copyright holder`)
      assert.match(text, /SIL OPEN FONT LICENSE Version 1\.1/)
      assert.match(text, /contains the above copyright notice and this license/)
      assert.match(text, /must be distributed entirely under this license/)
    }
  })
})
