import assert from 'node:assert/strict'
import { test } from 'node:test'
import { BUILD_TOOLS_VERSION as bubblewrapTools } from '@bubblewrap/core/dist/lib/androidSdk/AndroidSdkTools.js'
import { assembleAndSign, BUILD_TOOLS_VERSION } from './signing.mjs'
import { androidTarget } from './target.mjs'

const fake = {
  JAVA_HOME: '/demo/java', ANDROID_HOME: '/demo/android sdk', VERSION_CODE: '123',
  ANDROID_KEYSTORE: '/demo/test key.p12', ANDROID_KEYSTORE_PASSWORD: 'demo ! $ % arg',
  ANDROID_KEYSTORE_B64: 'demo-encoded', JAVA_TOOL_OPTIONS: 'demo-option',
}
const digest = 'bc'.repeat(32)
const certificate = 'Signer #1 certificate SHA-256 digest: ' + digest
const classic = androidTarget(false, '1.0', '123')

test('il percorso di apksigner segue la versione SDK usata da Bubblewrap', () => {
  assert.equal(BUILD_TOOLS_VERSION, bubblewrapTools)
})

for (const platform of ['linux', 'win32']) {
  test('solo il processo di firma riceve la password su ' + platform, () => {
    const calls = []
    const env = platform === 'linux' ? fake : {
      ...fake, JAVA_HOME: 'C:/Program Files/Java', ANDROID_HOME: 'C:/Android SDK', ANDROID_KEYSTORE: 'C:/test key.p12',
    }
    const result = assembleAndSign(classic, env, { platform, run: (command, args, options) => {
      calls.push({ command, args, options })
      if (args.includes('verify')) return certificate + '\r\n'
    } })
    assert.equal(result.sha256, Array(32).fill('BC').join(':'))
    assert.equal(calls.length, 3)
    const [generate, sign, verify] = calls
    for (const { command, args, options } of calls) {
      assert.equal(options.shell, false)
      assert.ok(![command, ...args].some(v => v.includes(fake.ANDROID_KEYSTORE_PASSWORD)))
      assert.equal(options.env.ANDROID_KEYSTORE_B64, undefined)
      assert.equal(options.env.ANDROID_KEYSTORE, undefined)
    }
    assert.match(generate.args[0], /generate\.mjs$/)
    assert.equal(generate.options.env.ANDROID_KEYSTORE_PASSWORD, undefined)
    assert.equal(generate.options.env.VERSION_CODE, '123')
    assert.equal(sign.options.env.ANDROID_KEYSTORE_PASSWORD, fake.ANDROID_KEYSTORE_PASSWORD)
    assert.equal(sign.options.env.JAVA_TOOL_OPTIONS, undefined)
    assert.deepEqual(sign.options.stdio, ['ignore', 'pipe', 'pipe'])
    assert.equal(verify.options.env.ANDROID_KEYSTORE_PASSWORD, undefined)
    assert.equal(sign.command, verify.command)
    if (platform === 'win32') {
      assert.equal(sign.command, 'C:\\Program Files\\Java\\bin\\java.exe')
      assert.equal(sign.args[3], 'C:\\Android SDK\\build-tools\\' + bubblewrapTools + '\\lib\\apksigner.jar')
    } else {
      assert.equal(sign.command, '/demo/android sdk/build-tools/' + bubblewrapTools + '/apksigner')
    }
    assert.deepEqual(sign.args.slice(-7, -3), ['--ks-pass', 'env:ANDROID_KEYSTORE_PASSWORD',
      '--key-pass', 'env:ANDROID_KEYSTORE_PASSWORD'])
    assert.deepEqual(verify.args.slice(-3), ['verify', '--print-certs', result.apk])
  })
}

test('la firma fallita non espone l’errore originale o le credenziali', () => {
  const run = (_, args) => {
    if (args.includes('sign')) throw new Error(fake.ANDROID_KEYSTORE_PASSWORD)
  }
  assert.throws(() => assembleAndSign(classic, fake, { run }), error =>
    error.message.includes('Firma APK') && !error.stack.includes(fake.ANDROID_KEYSTORE_PASSWORD) && !error.cause)
})

test('verifica e impronta del certificato sono obbligatorie', () => {
  for (const output of ['', certificate.slice(0, -1), certificate.replace('certificate', 'public key')]) {
    assert.throws(() => assembleAndSign(classic, fake, { run: () => output }), /Impronta SHA-256/)
  }
  assert.throws(() => assembleAndSign(classic, fake, { run: (_, args) => {
    if (args.includes('verify')) throw new Error('test')
  } }), /Verifica della firma/)
})

test('Build Tools 37 usa il certificato del firmatario, escludendo chiave pubblica e firme multiple', () => {
  const v37 = 'V3.0 Signer: certificate SHA-256 digest: ' + digest
  const output = v37 + '\r\nV3.0 Signer: public key SHA-256 digest: ' + '00'.repeat(32) + '\r\n'
  const { sha256 } = assembleAndSign(classic, fake, { run: () => output })
  assert.equal(sha256, Array(32).fill('BC').join(':'))
  assert.throws(() => assembleAndSign(classic, fake, { run: () => output + certificate }), /Impronta SHA-256/)
})

test('solo Alpha accetta una versione esplicita dei Build Tools', () => {
  assert.equal(androidTarget(false, '0.21.0', '373', '37.0.0').buildToolsVersion, undefined)
  assert.throws(() => androidTarget(true, '0.21.0', '373', '../37'), /ANDROID_BUILD_TOOLS_VERSION/)
  for (const invalid of ['', '0', '-3', '2.5', '2100000001', undefined]) {
    assert.throws(() => androidTarget(true, '0.21.0', invalid), /VERSION_CODE/)
  }
})

const alpha = androidTarget(true, '0.21.0', '373', '37.0.0')
const alphaEnv = { ...fake, VERSION_CODE: '373', ANDROID_BUILD_TOOLS_VERSION: '37.0.0' }
const badging = "package: name='com.quadriamo.alpha' versionCode='373' versionName='0.21.0+373' compileSdkVersion='36'"

test('Alpha passa la variante al generatore e isola il file firmato', () => {
  const calls = []
  const result = assembleAndSign(alpha, alphaEnv, { platform: 'linux', run: (command, args, options) => {
    calls.push({ command, args, env: options.env })
    return certificate
  } })
  assert.equal(calls[0].args[1], '--alpha')
  assert.equal(calls[0].env.ANDROID_BUILD_TOOLS_VERSION, '37.0.0')
  assert.equal(calls[0].env.ANDROID_KEYSTORE_PASSWORD, undefined)
  assert.equal(calls[1].command, '/demo/android sdk/build-tools/37.0.0/apksigner')
  assert.ok(result.apk.endsWith('/dist-android-alpha/Quadriamo-Alpha.apk'))
})

test('la firma separata verifica e allinea Alpha senza rilanciare Gradle', () => {
  const calls = []
  const result = assembleAndSign(alpha, alphaEnv, { signOnly: true, platform: 'win32', run: (command, args, options) => {
    calls.push({ command, args, env: options.env })
    return args[0] === 'dump' ? badging : certificate
  } })
  assert.equal(calls.length, 4)
  const [check, align, sign, verify] = calls
  assert.ok(check.command.endsWith('37.0.0\\aapt2.exe'))
  assert.ok(align.command.endsWith('37.0.0\\zipalign.exe'))
  assert.equal(check.args.at(-1), align.args.at(-2))
  assert.equal(align.args.at(-1), sign.args.at(-1))
  assert.ok(sign.args[3].endsWith('37.0.0\\lib\\apksigner.jar'))
  assert.equal(sign.args[sign.args.indexOf('--ks-key-alias') + 1], 'quadriamo')
  assert.ok(result.apk.endsWith('dist-android-alpha\\Quadriamo-Alpha.apk'))
  assert.equal(verify.args.at(-1), result.apk)
  for (const call of [check, align, verify]) assert.equal(call.env.ANDROID_KEYSTORE_PASSWORD, undefined)
})

test('nessuna firma separata su un APK diverso da quello richiesto', () => {
  for (const output of ['', badging.replace('alpha', 'app'), badging.replace('373', '372'), badging.replace('+373', '')]) {
    let count = 0
    assert.throws(() => assembleAndSign(alpha, alphaEnv, { signOnly: true, run() { count++; return output } }), /Firma interrotta/)
    assert.equal(count, 1)
  }
})
