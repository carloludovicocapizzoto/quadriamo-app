// Solo generazione e allineamento. Il processo di firma fornisce un ambiente senza credenziali.
import { AndroidSdkTools, Config, ConsoleLog, GradleWrapper, JdkHelper } from '@bubblewrap/core'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, realpathSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { androidTarget } from './target.mjs'
import { createProject } from './project.mjs'

const args = process.argv.slice(2)
if (args.some(arg => !['--alpha', '--project-only'].includes(arg))) throw new Error('Opzione Android non valida')
const target = androidTarget(args.includes('--alpha'), JSON.parse(readFileSync('package.json', 'utf8')).version,
  process.env.VERSION_CODE, process.env.ANDROID_BUILD_TOOLS_VERSION)
const OUT = resolve(realpathSync(process.cwd()), target.out)
const DIR = join(OUT, 'project')
const need = name => process.env[name] || (console.error(`Manca ${name}`), process.exit(1))

const log = new ConsoleLog('android')
if (target.alpha && !existsSync('dist-alpha/manifest.webmanifest')) throw new Error('Prepara prima la build web in dist-alpha')
if (existsSync(DIR) && realpathSync(DIR) !== DIR) throw new Error('Percorso del progetto Android non valido')
rmSync(DIR, { recursive: true, force: true }); mkdirSync(DIR, { recursive: true })
await createProject(target, DIR, log)
if (args.includes('--project-only')) {
  console.log(`Progetto Android ${target.packageId} ${target.version} in ${DIR}`)
} else {
  const config = new Config(need('JAVA_HOME'), need('ANDROID_HOME'))
  const sdk = await AndroidSdkTools.create(process, config, new JdkHelper(process, config), log)
  await new GradleWrapper(process, sdk, DIR).assembleRelease()
  const unsigned = join(DIR, 'app/build/outputs/apk/release/app-release-unsigned.apk')
  const aligned = join(OUT, 'aligned.apk')
  if (target.buildToolsVersion) {
    const zipalign = join(sdk.getAndroidHome(), 'build-tools', target.buildToolsVersion, process.platform === 'win32' ? 'zipalign.exe' : 'zipalign')
    execFileSync(zipalign, ['-f', '-p', '4', unsigned, aligned], { windowsHide: true })
  } else await sdk.zipalign(unsigned, aligned)
}
