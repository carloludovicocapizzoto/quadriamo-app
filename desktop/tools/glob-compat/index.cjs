'use strict'

const { isAbsolute } = require('node:path')
const { callbackify } = require('node:util')
const { glob, globSync, hasMagic } = require('glob-runtime')

// ASAR e rimraf passano percorsi nativi, anche su Windows.
const settings = options => ({ windowsPathsNoEscape: process.platform === 'win32', ...options })
const ordered = (paths, options) => options?.nosort
  ? paths
  : paths.sort((a, b) => a.localeCompare(b, 'en'))

const list = async (pattern, options) => ordered(await glob(pattern, settings(options)), options)
const find = callbackify(list)

// ASAR 3 concatena il nome della cartella e il pattern. Tratta la cartella
// come percorso letterale anche con graffe o quando si trova fuori dal progetto.
find.glob = callbackify(async (pattern, options) => {
  const suffix = '/**/*'
  if (!options?.cwd && isAbsolute(pattern) && pattern.endsWith(suffix)) {
    return list('**/*', { ...options, cwd: pattern.slice(0, -suffix.length), absolute: true })
  }
  return list(pattern, options)
})

// Rimraf usa direttamente la funzione e questi due metodi.
find.sync = (pattern, options) => ordered(globSync(pattern, settings(options)), options)
find.hasMagic = (pattern, options) => hasMagic(pattern, settings(options))

module.exports = find
