'use strict'

const assert = require('node:assert/strict')
const fs = require('node:fs')
const { createRequire } = require('node:module')
const { tmpdir } = require('node:os')
const path = require('node:path')
const test = require('node:test')
const { promisify } = require('node:util')

// Gli stessi test devono caricare le dipendenze del desktop che avvia npm test.
const project = createRequire(path.join(process.cwd(), 'package.json'))
const asar = project('@electron/asar')
const fromAsar = createRequire(project.resolve('@electron/asar'))
const fromRimraf = createRequire(project.resolve('rimraf'))

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(tmpdir(), 'quadriamo-asar-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  return dir
}

test('ASAR e rimraf usano lo stesso adattatore con glob aggiornato', () => {
  const adapter = project.resolve('glob')
  assert.equal(fromAsar.resolve('glob'), adapter)
  assert.equal(fromRimraf.resolve('glob'), adapter)
  const engine = createRequire(adapter)('glob-runtime/package.json')
  assert.equal(engine.name, 'glob')
  assert.ok(Number(engine.version.split('.')[0]) >= 15)
})

test('Le esclusioni assolute restano efficaci in una cartella con graffe', async t => {
  const root = path.join(fixture(t), 'archivi{uno,due}')
  fs.mkdirSync(root)
  fs.writeFileSync(path.join(root, 'incluso.txt'), '')
  fs.writeFileSync(path.join(root, 'escluso.txt'), '')
  const options = { cwd: root, root, ignore: ['/escluso.txt'] }
  const find = fromRimraf('glob')
  assert.equal(find.hasMagic('*.txt'), true)
  assert.equal(find.hasMagic('incluso.txt'), false)
  assert.deepEqual(find.sync('*.txt', options), ['incluso.txt'])
  assert.deepEqual(await promisify(find)('*.txt', options), ['incluso.txt'])
  await assert.rejects(promisify(find)(null, options))
})

test('ASAR crea e rilegge un archivio con file annidati e nascosti', async t => {
  const dir = fixture(t)
  const source = path.join(dir, 'sorgente app {uno,due}')
  const archive = path.join(dir, 'app.asar')
  fs.mkdirSync(path.join(source, 'lib'), { recursive: true })
  fs.writeFileSync(path.join(source, 'lib', 'app.js'), 'ok')
  fs.writeFileSync(path.join(source, '.versione'), '1')
  fs.writeFileSync(path.join(source, 'escluso.log'), '')
  await asar.createPackageWithOptions(source, archive, { globOptions: { ignore: '**/*.log' } })
  assert.equal(asar.extractFile(archive, 'lib/app.js').toString(), 'ok')
  assert.equal(asar.extractFile(archive, '.versione').toString(), '1')
  assert.ok(!asar.listPackage(archive).some(file => file.endsWith('escluso.log')))
})
