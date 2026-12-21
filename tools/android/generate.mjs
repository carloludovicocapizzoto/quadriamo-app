// Solo generazione e allineamento. Il processo di firma fornisce un ambiente senza credenziali.
import { AndroidSdkTools, Config, ConsoleLog, GradleWrapper, JdkHelper, TwaGenerator, TwaManifest } from '@bubblewrap/core'
import { mkdirSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'

const SITE = 'https://carloludovicocapizzoto.github.io/quadriamo-app/'
const [, , PACKAGE, version] = process.argv
if (!PACKAGE || !version) throw new Error('Avvia la build con node tools/android/build.mjs')
const OUT = resolve('dist-android')
const DIR = join(OUT, 'project')
const need = name => process.env[name] || (console.error(`Manca ${name}`), process.exit(1))

const log = new ConsoleLog('android')
const manifestUrl = new URL('manifest.webmanifest', SITE)
const res = await fetch(manifestUrl)
if (!res.ok) { console.error(`Il manifest non è online (${manifestUrl}): pubblica prima il sito.`); process.exit(1) }
const twa = TwaManifest.fromWebManifestJson(manifestUrl, await res.json())
Object.assign(twa, {
  packageId: PACKAGE, appVersionName: version, appVersionCode: Number(need('VERSION_CODE')),
  enableNotifications: true,            // le notifiche della PWA arrivano come notifiche dell'app
  minSdkVersion: 24,                    // Android 7 o più recente: lo richiede androidbrowserhelper
  fallbackType: 'customtabs',
  // barra di navigazione di Android dello stesso colore dello sfondo dell'app: niente fascia nera o chiara in basso
  navigationColor: twa.backgroundColor, navigationColorDark: twa.backgroundColor,
  navigationDividerColor: twa.backgroundColor, navigationDividerColorDark: twa.backgroundColor, themeColorDark: twa.themeColor,
})

rmSync(DIR, { recursive: true, force: true }); mkdirSync(DIR, { recursive: true })
await new TwaGenerator().createTwaProject(DIR, twa, log)
const config = new Config(need('JAVA_HOME'), need('ANDROID_HOME'))
const sdk = await AndroidSdkTools.create(process, config, new JdkHelper(process, config), log)
await new GradleWrapper(process, sdk, DIR).assembleRelease()

const unsigned = join(DIR, 'app/build/outputs/apk/release/app-release-unsigned.apk')
const aligned = join(OUT, 'aligned.apk')
await sdk.zipalign(unsigned, aligned)
