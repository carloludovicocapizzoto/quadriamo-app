# Generatore Android

## Variante Alpha

Il comando storico senza opzioni mantiene `com.quadriamo.app`, il sito GitHub Pages, la delega delle notifiche e l’uscita in `dist-android`. Con `--alpha` si genera **Quadriamo Alpha** come `com.quadriamo.alpha`, con apertura su `https://quadriamo-alpha.pages.dev/app/` e notifiche disabilitate. Icone e manifest provengono dalla build web locale in `dist-alpha`.

Per generare il solo progetto dalla radice con PowerShell occorrono Node, le dipendenze in `tools/android` e la build web Alpha. Non occorrono chiavi o strumenti Android per questo passaggio.

```powershell
$env:VERSION_CODE = '373'
$env:ANDROID_BUILD_TOOLS_VERSION = '37.0.0'
node tools/android/generate.mjs --alpha --project-only
```

Il progetto in `dist-android-alpha/project` viene rigenerato a ogni esecuzione. I link Android sono limitati al percorso `/app/`. La versione dell’app combina la versione web e il codice, ad esempio `0.21.0+373`. L’impostazione facoltativa `ANDROID_BUILD_TOOLS_VERSION` vale solo per Alpha. Se specificata, mantenerla uguale per generazione e firma. In sua assenza Gradle sceglie la propria versione e gli strumenti di firma usano la versione prevista da Bubblewrap.

Il generatore imposta `distributionSha256Sum` per lo ZIP binario Gradle 8.11.1. Il JAR di avvio incluso in Bubblewrap 1.28.1 ha l’impronta delle versioni da 5.3 a 5.6.4 nell’[elenco ufficiale Gradle](https://gradle.org/release-checksums/). Per usare direttamente una distribuzione 8.11.1 già verificata, eseguire `gradle :app:assembleRelease` dalla cartella del progetto.

Con JDK 17 e Android SDK API 36 disponibili tramite `JAVA_HOME` e `ANDROID_HOME`, eseguire `./gradlew :app:assembleRelease` dalla cartella del progetto generato oppure `.\gradlew.bat :app:assembleRelease` su Windows. Questo passaggio genera l’APK senza firma.

Per firmare l’APK esistente, tornare alla radice e impostare `ANDROID_KEYSTORE` e `ANDROID_KEYSTORE_PASSWORD` per la chiave dedicata Alpha con alias `quadriamo`. Eseguire `node tools/android/build.mjs --alpha --sign-only`. Il comando verifica identificativo e versione con `aapt2`, poi allinea e firma l’APK. Per eseguire l’intera procedura in un solo passaggio usare `node tools/android/build.mjs --alpha`.

I risultati sono `dist-android-alpha/Quadriamo-Alpha.apk` e `dist-android-alpha/assetlinks.json`. La firma viene confrontata con l’impronta pubblica in `tools/alpha/assetlinks.json`. Conservare la stessa chiave dedicata per gli aggiornamenti. Solo la build web per `https://quadriamo-alpha.pages.dev` copia questa associazione in `dist-alpha/.well-known/assetlinks.json`. Dopo la pubblicazione verificare la risposta HTTPS 200 in JSON, senza redirect. I comandi Android non pubblicano file.

## Dipendenze

Il workflow Android prepara il JDK e l’SDK prima di avviare `build.mjs`.
Gli adattatori in `adapters/` coprono solo le funzioni usate da questa build.

- `preinstalled-sdk` rifiuta l’estrazione di archivi ZIP e TAR. Bubblewrap 1.28.1 carica entrambi i moduli anche durante la generazione del progetto.
- `png-icon` riconosce le icone PNG del manifest per Jimp 0.22.12. Verifica firma, intestazione IHDR e dimensioni da 1 a 4096 pixel per lato. La decodifica resta a Jimp.

Le sostituzioni in `package.json` sono limitate alle versioni verificate. Quando si aggiornano Bubblewrap o Jimp, ricontrollare le API usate e rimuovere gli adattatori se le dipendenze originali sono tornate adatte. Anche la correzione di `gaxios` riguarda solo la versione fissata da `googleapis-common` 8.0.3.

## Controlli dalla radice del repository

```sh
npm ci --prefix tools/android --ignore-scripts
npm ls --prefix tools/android --all
npm audit --prefix tools/android
npm test --prefix tools/android
```

I test usano un manifest dimostrativo, le icone locali e credenziali fittizie. Generano un progetto TWA temporaneo e simulano i comandi di firma per Linux e Windows. La compilazione e la firma dell’APK restano nel workflow Android.

## Firma

`build.mjs` avvia `generate.mjs` senza le variabili del keystore. Solo `apksigner sign` riceve la password tramite ambiente. Il successivo `apksigner verify --print-certs` controlla l’APK senza credenziali. Il file `assetlinks.json` viene scritto solo dopo la verifica e contiene l’impronta SHA-256 del certificato dell’APK.
