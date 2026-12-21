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

// identificativo per sempre: non si cambia dopo la prima installazione (è anche quello del Play Store)
const PACKAGE = 'com.quadriamo.app'
const OUT = resolve('dist-android')
const version = JSON.parse(readFileSync('package.json', 'utf8')).version
const { apk, sha256 } = assembleAndSign(PACKAGE, version, process.env)
rmSync(join(OUT, 'aligned.apk'))

// L'impronta in assetlinks.json è quella del certificato verificato sull'APK finale.
writeFileSync(join(OUT, 'assetlinks.json'), JSON.stringify([{ relation: ['delegate_permission/common.handle_all_urls'],
  target: { namespace: 'android_app', package_name: PACKAGE, sha256_cert_fingerprints: [sha256] } }], null, 2) + '\n')
console.log(`\n${apk}\nversione ${version} (${process.env.VERSION_CODE}) · ${PACKAGE} · firma ${sha256}`)
