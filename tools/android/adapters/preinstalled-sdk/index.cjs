// La build Android fornisce già JDK e SDK. Bubblewrap importa gli estrattori
// anche per generare il solo progetto TWA. Non accettiamo archivi in questa build.
function rejectArchive() {
  throw new Error('Estrazione disabilitata. Usa JDK e Android SDK preinstallati.')
}

module.exports = rejectArchive // extract-zip, invocato tramite util.promisify
module.exports.x = rejectArchive // tar.x
