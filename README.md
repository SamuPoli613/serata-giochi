# 🎉 Serata Giochi

Karaoke + Ruota della Fortuna, da far girare sul proprio PC e condividere su Discord.

Nessuna dipendenza da installare: serve solo Node.js.

---

## Avvio

**Windows** — installa [Node.js](https://nodejs.org) (versione LTS), poi doppio
clic su `avvia.bat`. Il browser si apre da solo.

È l'unica cosa da installare: il progetto non ha dipendenze, quindi la cartella
si può copiare da un PC all'altro così com'è e funziona. Non c'è niente di
compilato né legato al sistema operativo.

**Da terminale** (qualsiasi sistema):

```
node server.js
```

Poi apri <http://localhost:3000>.

Per fermarlo: `CTRL+C`, oppure chiudi la finestra.

---

## Come funziona la serata

1. Nella **Hub** aggiungi i nomi di chi gioca. Karaoke e Ruota usano lo stesso
   elenco e alimentano **una sola classifica**.
2. Condividi la finestra del browser su Discord (vedi sotto).
3. Si gioca. Clicchi tu: gli altri guardano lo schermo condiviso e ti dicono
   cosa fare in vocale.

---

## 🎤 Karaoke

- Scrivi il titolo nel campo di ricerca e scegli **chi canta** dal menu a
  tendina, poi clicca un risultato per metterlo in coda.
- Il segno di spunta **"Cerca la versione karaoke"** è attivo di default:
  aggiunge la parola `karaoke` alla ricerca, così escono i video con la base
  strumentale e il testo a schermo.
- Puoi anche **incollare direttamente un link YouTube**: viene riconosciuto e
  messo in coda senza passare dalla ricerca.
- A fine canzone si apre il pannello dei voti. Inseriscili tu:

  | Tasto | Effetto |
  |---|---|
  | `1`–`5` | Vota la riga evidenziata e passa alla successiva |
  | `↑` `↓` | Cambia riga |
  | `Invio` | Conferma |

  C'è anche **"stesso voto a tutti"** per chiudere in un clic, e
  **"salta votazione"**.

- **Modalità palco** (tasto `P`): nasconde i pannelli e lascia solo il video e
  il nome di chi canta. È la vista da tenere mentre condividi lo schermo.

Altre scorciatoie: `Spazio` play/pausa, `←` `→` −/+ 10 secondi, `N` fine turno.

### Se un video non parte

Parecchi video musicali hanno l'incorporamento disabilitato dal proprietario
(errori 101/150). Quando succede compare una schermata con tre vie d'uscita:
aprirlo su YouTube, cercare un'altra versione, o passare alla prossima
canzone. Non si blocca niente.

---

## 🎡 Ruota della Fortuna

Regole classiche:

- **Giri la ruota** → dici una **consonante**. Se c'è, incassi
  `valore × occorrenze` e continui. Se non c'è, passi il turno.
- **Compra vocale**: costa 250 e non consuma un giro. Rivela ma non frutta.
- **Risolvi**: se indovini, il montepremi del round diventa punteggio (minimo
  500). Se sbagli, passi il turno.
- **BANCAROTTA** azzera il montepremi del round — non il totale già incassato.
- **PASSA IL TURNO** ti lascia i soldi ma ti toglie il turno.

Accenti, apostrofi e maiuscole **non contano**: chi chiama la `E` scopre anche
la `É` di *PERCHÉ*, e si può risolvere scrivendo `un idea` per `UN'IDEA`.

Scorciatoie: `Spazio` gira, una **lettera** la chiama, `Invio` apre la
soluzione.

I **comandi host** in fondo (Annulla, Passa turno, Rivela lettera, Salta
enigma) servono quando sbagli un clic — succede sempre.

### Aggiungere enigmi

Apri `data/puzzles.json` e copia una riga:

```json
{ "frase": "GUERRA DENTRO", "categoria": "Titoli di Nayt", "indizio": "Da Habitat, 2023", "tag": ["nayt"] }
```

- `frase` — in MAIUSCOLO, con accenti e apostrofi dove servono.
- `categoria` — l'etichetta mostrata sopra il tabellone.
- `indizio` — appare quando l'enigma viene risolto.
- `tag` — uno o più fra `nayt`, `rap`, `cultura`, `classico`: alimentano il
  filtro degli argomenti nella schermata di preparazione.

Ci sono già **204 enigmi**. Basta ricaricare la pagina dopo aver salvato.

---

## Condividere su Discord (Windows)

1. Entra in un canale vocale → **Condividi schermo**.
2. Scegli la **finestra del browser**, non "Schermo intero": Discord aggancia
   l'audio in modo più affidabile su una singola applicazione.
3. Attiva l'interruttore **Suono / Sound**. Senza quello gli amici vedono il
   video ma non lo sentono.
4. Qualità: con Discord gratuito il limite è 720p a 30fps. Per il karaoke va
   bene, i testi restano leggibili.

**Se non si sente l'audio**, nell'ordine:

- Verifica che l'interruttore del suono sia davvero attivo (si spegne da solo
  quando cambi la finestra condivisa).
- **Riavvia il browser** e ricomincia la condivisione. Discord aggancia l'audio
  delle applicazioni all'avvio: se il browser era già aperto da prima, a volte
  non lo cattura.
- Controlla che Discord e il browser girino con gli **stessi privilegi**: se uno
  dei due è avviato come amministratore e l'altro no, la cattura audio fallisce.
- Come ultima prova, condividi lo **schermo intero** invece della finestra.

Conviene fare una prova in una call a vuoto **prima** della serata, non mentre
otto persone aspettano.

---

## Ricerca YouTube: la chiave API è facoltativa

Di default il server legge la pagina dei risultati di YouTube: **funziona senza
configurare niente**, senza limiti giornalieri.

Se un giorno smettesse di funzionare (YouTube cambia la struttura della pagina
ogni tanto), puoi passare all'API ufficiale:

1. Crea una chiave gratuita su <https://console.cloud.google.com>, abilitando
   *YouTube Data API v3*.
2. Copia `.env.example` in `.env` e incolla la chiave.
3. Riavvia il server. All'avvio scrive quale delle due strade sta usando.

Il limite gratuito è di circa **100 ricerche al giorno** — più che sufficiente
per una serata. Se la chiave esaurisce la quota, il server torna da solo alla
lettura diretta della pagina.

In ogni caso **incollare un link YouTube funziona sempre**, anche se la ricerca
è fuori uso.

---

## Struttura

```
server.js              file statici + /api/yt/search
avvia.bat              avviatore per Windows
data/puzzles.json      i 204 enigmi della ruota
public/
  index.html           Hub: giocatori e classifica
  karaoke.html
  ruota.html
  js/
    store.js           giocatori e punteggi condivisi (localStorage)
    ui.js              toast, modali, suoni
    karaoke/           player, coda, votazione
    ruota/             regole, ruota su canvas, tabellone
```

I punteggi stanno nel `localStorage` del browser: restano fra una sessione e
l'altra, ma sono legati a **quel** browser su **quel** PC. "Azzera i punti"
nella Hub li ripulisce.
