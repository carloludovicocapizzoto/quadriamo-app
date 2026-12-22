// L'app per Android (APK) da installare direttamente sui telefoni dei tester, senza Play Store.
// È una Trusted Web Activity, il modo ufficiale di Google per pubblicare una PWA come app: dentro gira la stessa app
// del sito, quindi notifiche, dati e aggiornamenti funzionano come nella PWA e una versione nuova arriva senza
// reinstallare. Va ricostruita solo se cambiano nome, icona o indirizzo. Lo stesso progetto andrà sul Play Store.
//
// Uso (lo fa la GitHub Action "Android"): node tools/android/build.mjs
// Servono: JAVA_HOME (JDK 17), ANDROID_HOME, ANDROID_KEYSTORE (file .p12), ANDROID_KEYSTORE_PASSWORD, VERSION_CODE.
import { readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { assembleAndSign } from './signing.mjs'
import { androidTarget } from './target.mjs'

const args = process.argv.slice(2)
if (args.some(arg => !['--alpha', '--sign-only'].includes(arg))) throw new Error('Opzione Android non valida')
const target = androidTarget(args.includes('--alpha'), JSON.parse(readFileSync('package.json', 'utf8')).version,
  process.env.VERSION_CODE, process.env.ANDROID_BUILD_TOOLS_VERSION)
const { packageId: PACKAGE, version } = target
const OUT = resolve(target.out)
const { apk, sha256 } = assembleAndSign(target, process.env, { signOnly: args.includes('--sign-only') })
rmSync(join(OUT, 'aligned.apk'))

// L'impronta in assetlinks.json è quella del certificato verificato sull'APK finale.
const association = [{ relation: ['delegate_permission/common.handle_all_urls'],
  target: { namespace: 'android_app', package_name: PACKAGE, sha256_cert_fingerprints: [sha256] } }]
if (target.alpha) {
  const expected = JSON.parse(readFileSync(new URL('../alpha/assetlinks.json', import.meta.url), 'utf8'))
  if (JSON.stringify(association) !== JSON.stringify(expected)) {
    rmSync(apk)
    throw new Error('Certificato Alpha diverso da quello associato al sito. APK scartato.')
  }
}
writeFileSync(join(OUT, 'assetlinks.json'), JSON.stringify(association, null, 2) + '\n')
console.log(`\n${apk}\nversione ${version} (${process.env.VERSION_CODE}) · ${PACKAGE} · firma ${sha256}`)
