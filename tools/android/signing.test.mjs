import assert from 'node:assert/strict'
import { test } from 'node:test'
import { BUILD_TOOLS_VERSION as bubblewrapTools } from '@bubblewrap/core/dist/lib/androidSdk/AndroidSdkTools.js'
import { assembleAndSign, BUILD_TOOLS_VERSION } from './signing.mjs'

const fake = {
  JAVA_HOME: '/demo/java', ANDROID_HOME: '/demo/android sdk', VERSION_CODE: '123',
  ANDROID_KEYSTORE: '/demo/test key.p12', ANDROID_KEYSTORE_PASSWORD: 'demo ! $ % arg',
  ANDROID_KEYSTORE_B64: 'demo-encoded', JAVA_TOOL_OPTIONS: 'demo-option',
}
const digest = 'bc'.repeat(32)
const certificate = 'Signer #1 certificate SHA-256 digest: ' + digest

test('il percorso di apksigner segue la versione SDK usata da Bubblewrap', () => {
  assert.equal(BUILD_TOOLS_VERSION, bubblewrapTools)
})

for (const platform of ['linux', 'win32']) {
  test('solo il processo di firma riceve la password su ' + platform, () => {
    const calls = []
    const env = platform === 'linux' ? fake : {
      ...fake, JAVA_HOME: 'C:/Program Files/Java', ANDROID_HOME: 'C:/Android SDK', ANDROID_KEYSTORE: 'C:/test key.p12',
    }
    const result = assembleAndSign('com.quadriamo.demo', '1.0', env, (command, args, options) => {
      calls.push({ command, args, options })
      if (args.includes('verify')) return certificate + '\r\n'
    }, platform)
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
  assert.throws(() => assembleAndSign('demo', '1', fake, run), error =>
    error.message.includes('Firma APK') && !error.stack.includes(fake.ANDROID_KEYSTORE_PASSWORD) && !error.cause)
})

test('verifica e impronta del certificato sono obbligatorie', () => {
  for (const output of ['', certificate.slice(0, -1), certificate.replace('certificate', 'public key')]) {
    assert.throws(() => assembleAndSign('demo', '1', fake, () => output), /Impronta SHA-256/)
  }
  assert.throws(() => assembleAndSign('demo', '1', fake, (_, args) => {
    if (args.includes('verify')) throw new Error('test')
  }), /Verifica della firma/)
})
