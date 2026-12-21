import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'
import { test } from 'node:test'
import { AndroidSdkTools, Config, GradleWrapper, JdkHelper, MockLog, TwaGenerator, TwaManifest, fetchUtils, util } from '@bubblewrap/core'
import pngIcon from 'file-type'

const icon = name => readFileSync(new URL('../../public/icons/' + name, import.meta.url))

function tempProject(t) {
  const root = realpathSync(import.meta.dirname)
  const dir = mkdtempSync(join(root, '.twa-test-'))
  t.after(() => {
    assert.equal(dirname(realpathSync(dir)), root)
    rmSync(dir, { recursive: true })
  })
  return dir
}

test('Bubblewrap non estrae archivi JDK o SDK', async t => {
  const dir = tempProject(t)
  await assert.rejects(util.unzipFile(join(dir, 'demo.zip'), dir), /Estrazione disabilitata/)
  await assert.rejects(util.untar(join(dir, 'demo.tar'), dir), /Estrazione disabilitata/)
})

test('il riconoscimento delle icone è limitato ai PNG di dimensioni valide', async () => {
  const jimp = createRequire(import.meta.resolve('@jimp/core'))
  assert.equal(jimp('file-type'), pngIcon)
  const png = icon('icon-192.png')
  assert.equal((await pngIcon.fromBuffer(png)).mime, 'image/png')
  assert.equal(await pngIcon.fromBuffer(png.subarray(0, 20)), undefined)
  assert.equal(await pngIcon.fromBuffer(Buffer.alloc(100)), undefined)
  png.writeUInt32BE(0, 20)
  assert.equal(await pngIcon.fromBuffer(png), undefined)
  png.writeUInt32BE(4097, 20)
  assert.equal(await pngIcon.fromBuffer(png), undefined)
})

test('genera il progetto TWA senza rete, firma o compilazione nativa', async t => {
  const dir = tempProject(t)
  const url = new URL('https://demo.invalid/quadriamo/manifest.webmanifest')
  const manifest = {
    name: 'Quadriamo Demo', short_name: 'Demo', start_url: './app/', scope: './',
    icons: [{ src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: 'maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }],
    shortcuts: [{ name: 'Aggiungi spesa', short_name: '+', url: './app/?add=1',
      icons: [{ src: 'icon-192.png', sizes: '192x192', type: 'image/png' }] }],
  }
  const icons = new Map([...manifest.icons, ...manifest.shortcuts[0].icons].map(i => [new URL(i.src, url).href, icon(i.src)]))
  t.mock.method(fetchUtils, 'fetch', async address => {
    if (address === url.href) return Response.json(manifest)
    assert.ok(icons.has(address), 'Risorsa imprevista')
    return new Response(icons.get(address), { headers: { 'Content-Type': 'image/png' } })
  })
  const twa = TwaManifest.fromWebManifestJson(url, manifest)
  Object.assign(twa, { packageId: 'com.quadriamo.demo', minSdkVersion: 24, enableNotifications: true, fallbackType: 'customtabs' })
  const log = new MockLog()
  await new TwaGenerator().createTwaProject(dir, twa, log)

  const res = join(dir, 'app/src/main/res')
  const web = JSON.parse(readFileSync(join(res, 'raw/web_app_manifest.json'), 'utf8'))
  assert.equal(web.start_url, '/quadriamo/app/')
  assert.match(readFileSync(join(dir, 'app/build.gradle'), 'utf8'), /com\.quadriamo\.demo/)
  assert.match(readFileSync(join(dir, 'app/src/main/AndroidManifest.xml'), 'utf8'), /LauncherActivity/)
  for (const [file, size] of [['mipmap-mdpi/ic_launcher.png', 48], ['mipmap-mdpi/ic_maskable.png', 82],
    ['drawable-mdpi/ic_notification_icon.png', 24], ['drawable-mdpi/splash.png', 300], ['drawable-mdpi/shortcut_0.png', 48]]) {
    const data = readFileSync(join(res, file))
    assert.equal((await pngIcon.fromBuffer(data)).mime, 'image/png')
    assert.equal(data.readUInt32BE(16), size)
    assert.equal(data.readUInt32BE(20), size)
  }

  const sdkDir = join(dir, 'demo-sdk')
  mkdirSync(join(sdkDir, 'bin'), { recursive: true })
  const config = new Config(join(dir, 'demo-jdk'), sdkDir)
  const sdk = await AndroidSdkTools.create(process, config, new JdkHelper(process, config), log)
  assert.equal(resolve(sdk.getAndroidHome()), sdkDir)
  assert.equal(typeof new GradleWrapper(process, sdk, dir).assembleRelease, 'function')
})
