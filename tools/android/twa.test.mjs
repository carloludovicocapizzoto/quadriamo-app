import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'
import { test } from 'node:test'
import { AndroidSdkTools, Config, GradleWrapper, JdkHelper, MockLog, fetchUtils, util } from '@bubblewrap/core'
import pngIcon from 'file-type'
import { createProject } from './project.mjs'
import { androidTarget } from './target.mjs'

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

test('il target storico mantiene URL, package, nome, versione e delega delle notifiche', async t => {
  const dir = tempProject(t)
  const url = new URL('https://carloludovicocapizzoto.github.io/quadriamo-app/manifest.webmanifest')
  const manifest = {
    name: 'Quadriamo Demo', short_name: 'Demo', start_url: './app/', scope: './',
    icons: [{ src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: 'maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }],
    shortcuts: [{ name: 'Aggiungi spesa', short_name: '+', url: './app/?add=1',
      icons: [{ src: 'icon-192.png', sizes: '192x192', type: 'image/png' }] }],
  }
  const icons = new Map([...manifest.icons, ...manifest.shortcuts[0].icons].map(i => [new URL(i.src, url).href, icon(i.src)]))
  t.mock.method(globalThis, 'fetch', async address => {
    assert.equal(address.href, url.href)
    return Response.json(manifest)
  })
  t.mock.method(fetchUtils, 'fetch', async address => {
    if (address === url.href) return Response.json(manifest)
    assert.ok(icons.has(address), 'Risorsa imprevista')
    return new Response(icons.get(address), { headers: { 'Content-Type': 'image/png' } })
  })
  const log = new MockLog()
  const target = androidTarget(false, '0.21.0', '373')
  await createProject(target, dir, log)

  const res = join(dir, 'app/src/main/res')
  const web = JSON.parse(readFileSync(join(res, 'raw/web_app_manifest.json'), 'utf8'))
  assert.equal(web.start_url, '/quadriamo-app/app/')
  assert.doesNotMatch(readFileSync(join(dir, 'gradle/wrapper/gradle-wrapper.properties'), 'utf8'), /distributionSha256Sum/)
  assert.equal(web.short_name, 'Demo')
  assert.equal(target.out, 'dist-android')
  assert.equal(target.apk, 'Quadriamo.apk')
  const gradle = readFileSync(join(dir, 'app/build.gradle'), 'utf8')
  assert.match(gradle, /com\.quadriamo\.app/)
  assert.match(gradle, /versionName "0\.21\.0"/)
  assert.match(gradle, /enableNotifications: true/)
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

test('la CLI Alpha genera un progetto separato con soli file locali e senza SDK o credenziali', t => {
  const root = tempProject(t)
  const webDir = join(root, 'dist-alpha')
  mkdirSync(join(webDir, 'icons'), { recursive: true })
  writeFileSync(join(root, 'package.json'), JSON.stringify({ version: '0.21.0' }))
  const icons = ['icon-192.png', 'icon-512.png', 'maskable-512.png'].map(file => {
    writeFileSync(join(webDir, 'icons', file), icon(file))
    return { src: 'icons/' + file, sizes: file.includes('192') ? '192x192' : '512x512',
      type: 'image/png', purpose: file.startsWith('maskable') ? 'maskable' : 'any' }
  })
  writeFileSync(join(webDir, 'manifest.webmanifest'), JSON.stringify({
    name: 'Quadriamo', short_name: 'Quadriamo', icons,
    shortcuts: [{ name: 'Aggiungi spesa', short_name: '+', url: '/app/?add=1', icons: [icons[0]] }],
  }))
  execFileSync(process.execPath, [join(import.meta.dirname, 'generate.mjs'), '--alpha', '--project-only'],
    { cwd: root, env: { VERSION_CODE: '373', ANDROID_BUILD_TOOLS_VERSION: '37.0.0' }, windowsHide: true })
  const project = join(root, 'dist-android-alpha/project')
  const text = path => readFileSync(join(project, path), 'utf8')
  const gradle = text('app/build.gradle')
  assert.match(gradle, /android \{\s+buildToolsVersion '37\.0\.0'/)
  assert.match(gradle, /applicationId "com\.quadriamo\.alpha"/)
  assert.match(gradle, /versionCode 373/)
  assert.match(gradle, /versionName "0\.21\.0\+373"/)
  assert.ok(gradle.includes("launcherName: 'Quadriamo Alpha'"))
  assert.ok(gradle.includes("launchUrl: '/app/'"))
  assert.ok(gradle.includes('https://quadriamo-alpha.pages.dev/manifest.webmanifest'))
  assert.ok(gradle.includes('"fullScopeUrl", \'https://quadriamo-alpha.pages.dev/app/\''))
  assert.ok(gradle.includes('https://quadriamo-alpha.pages.dev/app/?add=1'))
  assert.match(gradle, /enableNotifications: false/)
  assert.doesNotMatch(text('app/src/main/AndroidManifest.xml'), /POST_NOTIFICATIONS|NotificationPermissionRequestActivity/)
  assert.ok(text('app/src/main/AndroidManifest.xml').includes('android:pathPrefix="/app/"'))
  assert.ok(text('gradle/wrapper/gradle-wrapper.properties').includes(
    'distributionSha256Sum=f397b287023acdba1e9f6fc5ea72d22dd63669d59ed4a289a29b1a76eee151c6'))
  assert.doesNotMatch(text('build.gradle'), /jcenter\(\)/)
  assert.match(text('app/src/main/res/values/strings.xml'), /https:\/\/quadriamo-alpha\.pages\.dev/)
  const web = JSON.parse(text('app/src/main/res/raw/web_app_manifest.json'))
  assert.equal(web.name, 'Quadriamo Alpha')
  assert.equal(web.short_name, web.name)
  assert.equal(web.start_url, '/app/')
  assert.equal(web.scope, '/app/')
  assert.equal(existsSync(join(root, 'dist-android')), false)
})
