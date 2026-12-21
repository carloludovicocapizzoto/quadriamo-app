import { TwaGenerator, TwaManifest, fetchUtils } from '@bubblewrap/core'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

// SHA-256 dello ZIP binario pubblicato su https://gradle.org/release-checksums/
const gradleSha256 = 'f397b287023acdba1e9f6fc5ea72d22dd63669d59ed4a289a29b1a76eee151c6'

// La build locale Alpha contiene le stesse icone e lo stesso manifest pubblicati sul sito.
// Il generatore richiede di nuovo il manifest per inserirlo nel progetto Android.
function alphaResources(target, manifestUrl, manifest, dir) {
  const icons = new Map(['icon-192.png', 'icon-512.png', 'maskable-512.png'].map(file =>
    [new URL('icons/' + file, manifestUrl).href, join(dir, 'icons', file)]))
  return async address => {
    if (address === manifestUrl.href) return Response.json(manifest)
    if (!icons.has(address)) throw new Error('Risorsa imprevista nel manifest di ' + target.name)
    return new Response(readFileSync(icons.get(address)), { headers: { 'Content-Type': 'image/png' } })
  }
}

export async function createProject(target, dir, log, assets = 'dist-alpha') {
  const manifestUrl = new URL('manifest.webmanifest', target.site)
  let manifest
  if (target.alpha) {
    manifest = JSON.parse(readFileSync(join(assets, 'manifest.webmanifest'), 'utf8'))
    Object.assign(manifest, { name: target.name, short_name: target.name, start_url: '/app/', scope: '/app/', id: '/app/' })
    for (const item of manifest.shortcuts ?? []) {
      const url = new URL(item.url, manifestUrl)
      if (url.origin !== manifestUrl.origin || url.pathname !== '/app/') throw new Error('Scorciatoia fuori da Alpha')
    }
  } else {
    const res = await fetch(manifestUrl)
    if (!res.ok) throw new Error('Il manifest non è online. Pubblica prima il sito.')
    manifest = await res.json()
  }
  const twa = TwaManifest.fromWebManifestJson(manifestUrl, structuredClone(manifest))
  Object.assign(twa, {
    packageId: target.packageId, appVersionName: target.version, appVersionCode: target.versionCode,
    enableNotifications: !target.alpha, minSdkVersion: 24, fallbackType: 'customtabs',
    navigationColor: twa.backgroundColor, navigationColorDark: twa.backgroundColor,
    navigationDividerColor: twa.backgroundColor, navigationDividerColorDark: twa.backgroundColor, themeColorDark: twa.themeColor,
  })

  const fetchOriginal = fetchUtils.fetch
  if (target.alpha) fetchUtils.fetch = alphaResources(target, manifestUrl, manifest, assets)
  try {
    await new TwaGenerator().createTwaProject(dir, twa, log)
  } finally {
    if (target.alpha) fetchUtils.fetch = fetchOriginal
  }
  if (target.alpha) {
    const properties = join(dir, 'gradle/wrapper/gradle-wrapper.properties')
    const wrapper = readFileSync(properties, 'utf8')
    if (!wrapper.split(/\r?\n/).includes('distributionUrl=https\\://services.gradle.org/distributions/gradle-8.11.1-bin.zip')) {
      throw new Error('Distribuzione Gradle inattesa. Verifica la versione e la sua impronta.')
    }
    writeFileSync(properties, wrapper.trimEnd() + '\ndistributionSha256Sum=' + gradleSha256 + '\n')
    const gradle = join(dir, 'build.gradle')
    writeFileSync(gradle, readFileSync(gradle, 'utf8').replaceAll('jcenter()', 'mavenCentral()'))
    if (target.buildToolsVersion) {
      const app = join(dir, 'app/build.gradle')
      const script = readFileSync(app, 'utf8')
      if (!script.includes('android {')) throw new Error('Blocco Android non trovato nel progetto TWA')
      writeFileSync(app, script.replace('android {', `android {\n    buildToolsVersion '${target.buildToolsVersion}'`))
    }
  }
}
