# Generatore Android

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
