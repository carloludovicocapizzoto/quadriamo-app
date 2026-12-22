import { execFileSync } from 'node:child_process'
import { posix, win32 } from 'node:path'
import { fileURLToPath } from 'node:url'

// Allineato a Bubblewrap e al workflow Android. Il test confronta la versione installata.
export const BUILD_TOOLS_VERSION = '36.1.0'
const PASSWORD = 'ANDROID_KEYSTORE_PASSWORD'

export function assembleAndSign(target, env, { run = execFileSync, platform = process.platform, signOnly = false } = {}) {
  for (const key of ['JAVA_HOME', 'ANDROID_HOME', 'ANDROID_KEYSTORE', PASSWORD, 'VERSION_CODE']) {
    if (!env[key]) throw new Error('Manca ' + key)
  }
  // Bubblewrap e Gradle girano in un altro processo senza percorso del keystore o password.
  const buildEnv = Object.fromEntries(Object.entries(env).filter(([key]) => !/^ANDROID_KEYSTORE(?:_|$)/i.test(key)))
  if (!signOnly) {
    const args = [fileURLToPath(new URL('./generate.mjs', import.meta.url))]
    if (target.alpha) args.push('--alpha')
    run(process.execPath, args, { env: buildEnv, shell: false, windowsHide: true, stdio: 'inherit' })
  }

  const windows = platform === 'win32'
  const path = windows ? win32 : posix
  const tools = path.join(env.ANDROID_HOME, 'build-tools', target.buildToolsVersion ?? BUILD_TOOLS_VERSION)
  const aligned = path.resolve(target.out, 'aligned.apk')
  const apk = path.resolve(target.out, target.apk)
  // Come Bubblewrap, su Windows avviamo il JAR ufficiale senza passare dal file batch.
  const command = windows ? path.join(env.JAVA_HOME, 'bin', 'java.exe') : path.join(tools, 'apksigner')
  const prefix = windows ? ['-Xmx1024M', '-Xss1m', '-jar', path.join(tools, 'lib', 'apksigner.jar')] : []
  const javaEnv = Object.fromEntries(Object.entries(env).filter(([key]) =>
    /^(JAVA_HOME|PATH|HOME|SYSTEMROOT|TEMP|TMP|TMPDIR|LANG|LC_ALL)$/i.test(key)))
  const options = { shell: false, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8' }
  if (signOnly) {
    const unsigned = path.resolve(target.out, 'project/app/build/outputs/apk/release/app-release-unsigned.apk')
    const sdkTool = name => path.join(tools, name + (windows ? '.exe' : ''))
    const badging = run(sdkTool('aapt2'), ['dump', 'badging', unsigned], { ...options, env: javaEnv })
    const id = /^package: name='([^']+)' versionCode='([^']+)' versionName='([^']+)'/m.exec(badging)
    if (id?.[1] !== target.packageId || id[2] !== String(target.versionCode) || id[3] !== target.version) {
      throw new Error('Variante o versione APK diversa da quella richiesta. Firma interrotta.')
    }
    run(sdkTool('zipalign'), ['-f', '-p', '4', unsigned, aligned], { ...options, env: javaEnv })
  }
  try {
    run(command, [...prefix, 'sign', '--ks', path.resolve(env.ANDROID_KEYSTORE), '--ks-key-alias', 'quadriamo',
      '--ks-pass', 'env:' + PASSWORD, '--key-pass', 'env:' + PASSWORD, '--out', apk, aligned],
    { ...options, env: { ...javaEnv, [PASSWORD]: env[PASSWORD] } })
  } catch {
    // Non inoltrare i dettagli del processo di firma, neppure in caso di errore.
    throw new Error('Firma APK non riuscita. Controlla Build Tools, keystore e credenziali.')
  }

  let certs
  try {
    certs = run(command, [...prefix, 'verify', '--print-certs', apk], { ...options, env: javaEnv })
  } catch {
    throw new Error('Verifica della firma APK non riuscita.')
  }
  // Build Tools 37 indica lo schema di firma, es. "V3.0 Signer:", al posto di "Signer #1".
  const certificates = [...certs.matchAll(/^(?:Signer #\d+|V\d+(?:\.\d+)? Signer:) certificate SHA-256 digest:[ \t]*([a-f0-9]{64})[ \t]*$/gim)]
  if (certificates.length !== 1) throw new Error('Impronta SHA-256 del certificato APK mancante o non valida.')
  const digest = certificates[0][1]
  return { apk, sha256: digest.toUpperCase().match(/../g).join(':') }
}
