import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, it } from 'node:test'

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
