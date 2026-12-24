# Primi tester (5–10 persone)

App pubblica: https://carloludovicocapizzoto.github.io/quadriamo-app/app/ (non l'Alpha: account e dati sono separati).

## Prima di invitare

- [ ] Una persona di fiducia si iscrive da zero con la sua email e riceve il codice (guardare anche lo spam).
- [ ] Crea un promemoria e lo riceve; segna una spesa, chiude e riapre l'app: la spesa c'è.
- [ ] Qualcuno legge ogni giorno quadriamo@gmail.com e le segnalazioni nell'area admin (le email automatiche sono spente).
- [ ] Una copia della chiave del backup sta fuori dal Mac.

## Messaggio da mandare

> Ciao! Sto facendo provare Quadriamo, un'app per organizzare i soldi del mese. È una versione di prova e mi serve il tuo parere sincero.
>
> 1. Apri https://carloludovicocapizzoto.github.io/quadriamo-app/app/ (su iPhone con Safari, su Android con Chrome).
> 2. L'app ti spiega come metterla nella schermata Home: fallo subito, così la usi come le altre.
> 3. Aprila da lì, tocca «Crea account» e scrivi il codice che arriva per email. Se non lo vedi, guarda nello spam.
> 4. Usala qualche giorno. Se preferisci, metti cifre inventate.
>
> Se qualcosa non va o hai un'idea: Profilo → Segnala un problema. Non mandarmi mai password o codici.

## Se qualcuno si blocca

| Cosa succede | Cosa fare |
|---|---|
| Il codice non arriva | Spam; poi «Rimanda il codice» dopo un minuto. Gmail limita gli invii: invitare poche persone alla volta |
| Ha chiuso l'app prima del codice | Accede con email e password: l'app riapre la pagina del codice e ne manda uno nuovo |
| Su iPhone non trova le notifiche | Funzionano solo aprendo l'app dalla schermata Home |
| Dati che non tornano | Non cancellare niente e non disinstallare: prima una segnalazione |

## Limiti noti

- Le email partono da un Gmail: si vede l'indirizzo del mittente e qualcuna può finire nello spam. Con un dominio si risolve.
- Il piano gratuito di Supabase non fa backup automatici: la copia quotidiana cifrata sul Mac di Carlo è attiva dal 24 dicembre 2026, ma funziona solo se il Mac è acceso (`tools/storico/backup-automatico.sh stato`).
- La revisione di un legale sulle pagine legali resta da fare prima dell'apertura al pubblico.
