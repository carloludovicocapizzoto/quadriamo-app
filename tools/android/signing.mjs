import { execFileSync } from 'node:child_process'
import { posix, win32 } from 'node:path'
import { fileURLToPath } from 'node:url'

// Allineato a Bubblewrap e al workflow Android. Il test confronta la versione installata.
export const BUILD_TOOLS_VERSION = '36.1.0'
const PASSWORD = 'ANDROID_KEYSTORE_PASSWORD'

export function assembleAndSign(packageId, version, env, run = execFileSync, platform = process.platform) {
  for (const key of ['JAVA_HOME', 'ANDROID_HOME', 'ANDROID_KEYSTORE', PASSWORD, 'VERSION_CODE']) {
    if (!env[key]) throw new Error('Manca ' + key)
  }
  // Bubblewrap e Gradle girano in un altro processo senza percorso del keystore o password.
  const buildEnv = Object.fromEntries(Object.entries(env).filter(([key]) => !/^ANDROID_KEYSTORE(?:_|$)/i.test(key)))
  run(process.execPath, [fileURLToPath(new URL('./generate.mjs', import.meta.url)), packageId, version],
    { env: buildEnv, shell: false, windowsHide: true, stdio: 'inherit' })

  const windows = platform === 'win32'
  const path = windows ? win32 : posix
  const tools = path.join(env.ANDROID_HOME, 'build-tools', BUILD_TOOLS_VERSION)
  const aligned = path.resolve('dist-android', 'aligned.apk')
  const apk = path.resolve('dist-android', 'Quadriamo.apk')
  // Come Bubblewrap, su Windows avviamo il JAR ufficiale senza passare dal file batch.
  const command = windows ? path.join(env.JAVA_HOME, 'bin', 'java.exe') : path.join(tools, 'apksigner')
  const prefix = windows ? ['-Xmx1024M', '-Xss1m', '-jar', path.join(tools, 'lib', 'apksigner.jar')] : []
  const javaEnv = Object.fromEntries(Object.entries(env).filter(([key]) =>
    /^(JAVA_HOME|PATH|HOME|SYSTEMROOT|TEMP|TMP|TMPDIR|LANG|LC_ALL)$/i.test(key)))
  const options = { shell: false, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8' }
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
  const digest = /^Signer #1 certificate SHA-256 digest:[ \t]*([a-f0-9]{64})[ \t]*$/im.exec(certs)?.[1]
  if (!digest) throw new Error('Impronta SHA-256 del certificato APK mancante o non valida.')
  return { apk, sha256: digest.toUpperCase().match(/../g).join(':') }
}
