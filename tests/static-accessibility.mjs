import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, it } from 'node:test'

const read = path => readFileSync(resolve(process.cwd(), path), 'utf8')
const declaration = (block, name) => block.match(new RegExp(`${name}:\\s*(#[0-9A-Fa-f]{6})`))?.[1]
const luminance = color => color.slice(1).match(/../g).map(x => parseInt(x, 16) / 255)
  .map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
  .reduce((sum, value, i) => sum + value * [0.2126, 0.7152, 0.0722][i], 0)
const contrast = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

describe('zoom remains available on first-party pages', () => {
  it('limits the Pages deployment workflow to main', () => {
    assert.match(read('.github/workflows/deploy.yml'), /^\s{4}if: github\.ref == 'refs\/heads\/main'$/m)
  })

  for (const page of ['index.html', 'app/index.html', 'admin/index.html', 'public/help.html', 'public/inizia.html',
    'public/install.html', 'public/privacy.html', 'public/terms.html']) {
    it(`${page} does not disable user zoom`, () => {
      const html = read(page)
      const viewport = html.match(/<meta\s+name=["']viewport["'][^>]*>/i)?.[0]
      assert.ok(viewport)
      assert.match(viewport, /width=device-width/i)
      assert.match(viewport, /initial-scale=1/i)
      assert.match(viewport, /viewport-fit=cover/i)
      assert.doesNotMatch(viewport, /maximum-scale\s*=\s*1|user-scalable\s*=\s*no/i)
    })
  }

  it('does not cancel native pinch zoom gestures', () => {
    for (const path of ['src/main.tsx', 'src/admin/main.tsx', 'public/pages.js', 'public/home.js']) {
      assert.doesNotMatch(read(path), /gesture(?:start|change|end)[\s\S]{0,180}?preventDefault\s*\(/i)
    }
  })

  it('keeps faint text above WCAG AA contrast in light and dark themes', () => {
    const css = read('src/design/tokens.css')
    const light = css.match(/:root\s*\{([^}]+)\}/)?.[1]
    const darkSystem = css.match(/@media\s*\(prefers-color-scheme:\s*dark\)\s*\{\s*:root:not\(\[data-theme="light"\]\)\s*\{([^}]+)\}/)?.[1]
    const darkExplicit = css.match(/:root\[data-theme="dark"\]\s*\{([^}]+)\}/)?.[1]
    assert.ok(light && darkSystem && darkExplicit)
    for (const theme of [light, darkSystem, darkExplicit]) {
      assert.ok(contrast(declaration(theme, '--faint-text'), declaration(theme, '--bg')) >= 4.5)
    }
  })

  it('allows pinch zoom over interactive vertical swipe areas', () => {
    for (const path of ['src/styles/shell.css', 'src/styles/features/analysis.css', 'src/styles/features/home.css']) {
      assert.doesNotMatch(read(path), /touch-action:\s*pan-y(?![^;]*\bpinch-zoom\b)[^;]*;/i)
    }
  })
})
