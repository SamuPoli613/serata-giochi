import * as store from '../store.js';
import * as coda from './queue.js';
import { Lettore, mmss } from './player.js';
import { apriVotazione } from './voting.js';
import { $, el, toast, conferma, sbloccaAudio, coloreDi } from '../ui.js';

// --- Lettore ----------------------------------------------------------

let inVotazione = false;

const lettore = new Lettore('lettore', {
  suFine: () => chiudiTurno(),
  suErrore: (codice, messaggio) => {
    toast(`Video non riproducibile: ${messaggio}`, 'male', 6000);
    const brano = coda.corrente();
    if (brano) {
      mostraFallback(brano, messaggio);
    }
  },
  suCambioStato: aggiornaBottonePlay,
});

function aggiornaBottonePlay() {
  const attivo = lettore.inRiproduzione();
  $('#cmd-play').textContent = attivo ? '⏸ Pausa' : '▶ Riproduci';
}

/** Quando l'incorporamento e' vietato non resta che aprirlo su YouTube. */
function mostraFallback(brano, messaggio) {
  const schermata = $('#schermata-iniziale');
  schermata.classList.remove('nascosta');
  schermata.replaceChildren(
    el('div.emoji-grande', {}, '🚫'),
    el('h2', {}, 'Questo video non si può incorporare'),
    el('p.muto', {}, messaggio),
    el(
      'div',
      { style: 'display:flex;gap:10px;justify-content:center;margin-top:18px;flex-wrap:wrap' },
      el(
        'a.bottone.oro',
        {
          href: `https://www.youtube.com/watch?v=${brano.id}`,
          target: '_blank',
          rel: 'noopener',
        },
        '▶ Apri su YouTube'
      ),
      el('button.primario', { onclick: () => cercaAlternativa(brano) }, '🔎 Cerca un’alternativa'),
      el('button.fantasma', { onclick: () => prossimoBrano() }, '⏭ Passa alla prossima')
    )
  );
}

/** Ricerca automatica di un'altra versione dello stesso brano. */
async function cercaAlternativa(brano) {
  const pulito = brano.titolo.replace(/\s*[\(\[][^\)\]]*[\)\]]\s*/g, ' ').trim();
  $('#query').value = pulito;
  $('#modo-karaoke').checked = true;
  await eseguiRicerca();
  toast('Scegli una versione dai risultati a destra', 'avviso', 5000);
  document.body.classList.remove('palco');
}

// --- Riproduzione -----------------------------------------------------

function mostraBrano(brano) {
  const schermata = $('#schermata-iniziale');
  if (!brano) {
    schermata.classList.remove('nascosta');
    schermata.replaceChildren(
      el('div.emoji-grande', {}, '🎤'),
      el('h2', {}, 'Coda vuota'),
      el(
        'p.muto',
        {},
        'Cerca una canzone nel pannello a destra, scegli chi la canta e premi Riproduci.'
      )
    );
    $('#nome-cantante').textContent = 'Aggiungi una canzone per iniziare';
    $('#ora-canta').querySelector('.etichetta').textContent = 'In attesa';
    $('#nome-cantante').style.color = '';
    $('#titolo-brano').textContent = '—';
    $('#canale-brano').textContent = '';
    $('#avanzamento').style.width = '0%';
    return;
  }

  schermata.classList.add('nascosta');
  $('#ora-canta').querySelector('.etichetta').textContent = brano.cantanteNome
    ? 'Ora canta'
    : 'In riproduzione';
  $('#nome-cantante').textContent = brano.cantanteNome || brano.titolo;
  $('#nome-cantante').style.color = brano.cantanteNome ? coloreDi(brano.cantanteNome) : '';
  $('#titolo-brano').textContent = brano.titolo;
  $('#canale-brano').textContent = brano.canale;

  lettore.carica(brano.id);
  lettore.riproduci();
}

function prossimoBrano() {
  const brano = coda.avanza();
  mostraBrano(brano);
  if (!brano) toast('Coda finita', 'avviso');
}

/** Fine canzone (naturale o forzata): si vota e si passa oltre. */
async function chiudiTurno() {
  if (inVotazione) return;
  const brano = coda.corrente();
  if (!brano) return prossimoBrano();

  inVotazione = true;
  lettore.pausa();
  try {
    await apriVotazione(brano);
  } finally {
    inVotazione = false;
  }
  prossimoBrano();
}

// --- Comandi ----------------------------------------------------------

$('#cmd-play').addEventListener('click', () => {
  sbloccaAudio();
  if (!coda.corrente()) {
    if (!coda.coda().length) return toast('Non c’è niente in coda', 'avviso');
    return mostraBrano(coda.avanza());
  }
  lettore.alterna();
});

$('#cmd-indietro').addEventListener('click', () => lettore.sposta(-10));
$('#cmd-avanti10').addEventListener('click', () => lettore.sposta(10));
$('#cmd-ricomincia').addEventListener('click', () => lettore.ricomincia());
$('#cmd-prossimo').addEventListener('click', () => chiudiTurno());

$('#volume').addEventListener('input', (e) => lettore.volume(Number(e.target.value)));

$('#cmd-fullscreen').addEventListener('click', () => {
  const box = document.querySelector('.riquadro-video');
  if (document.fullscreenElement) document.exitFullscreen();
  else box.requestFullscreen?.();
});

// Modalità palco: via i pannelli, resta il video e chi canta.
const escibottone = el(
  'button.fantasma',
  { id: 'esci-palco', onclick: () => alternaPalco(false) },
  '✕ Esci dalla modalità palco'
);
document.body.append(escibottone);

function alternaPalco(attiva = !document.body.classList.contains('palco')) {
  document.body.classList.toggle('palco', attiva);
}
$('#modo-palco').addEventListener('click', () => alternaPalco());

document.addEventListener('keydown', (e) => {
  const dentroCampo = /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName);
  if (dentroCampo || document.querySelector('.velo')) return;

  if (e.code === 'Space') {
    e.preventDefault();
    lettore.alterna();
  } else if (e.key === 'ArrowRight') {
    lettore.sposta(10);
  } else if (e.key === 'ArrowLeft') {
    lettore.sposta(-10);
  } else if (e.key === 'p' || e.key === 'P') {
    alternaPalco();
  } else if (e.key === 'n' || e.key === 'N') {
    chiudiTurno();
  }
});

// Avanzamento e tempo, aggiornati due volte al secondo.
setInterval(() => {
  const { corrente, totale } = lettore.tempi();
  $('#tempo').textContent = `${mmss(corrente)} / ${mmss(totale)}`;
  $('#avanzamento').style.width = totale ? `${(corrente / totale) * 100}%` : '0%';
}, 500);

// --- Ricerca ----------------------------------------------------------

const RE_YOUTUBE =
  /(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/))([A-Za-z0-9_-]{11})/;

function estraiIdVideo(testo) {
  const m = RE_YOUTUBE.exec(testo);
  if (m) return m[1];
  if (/^[A-Za-z0-9_-]{11}$/.test(testo.trim())) return testo.trim();
  return null;
}

function cantanteScelto() {
  const id = $('#scelta-cantante').value;
  return id ? store.giocatore(id) : null;
}

async function eseguiRicerca() {
  const grezzo = $('#query').value.trim();
  const box = $('#risultati');
  if (!grezzo) return;

  // Un link incollato salta la ricerca e finisce dritto in coda.
  const idDiretto = estraiIdVideo(grezzo);
  if (idDiretto) {
    coda.aggiungi(
      { id: idDiretto, titolo: `Video YouTube ${idDiretto}`, canale: 'da link', durata: '' },
      cantanteScelto()
    );
    $('#query').value = '';
    toast('Aggiunto dal link', 'ok');
    return;
  }

  const query = $('#modo-karaoke').checked ? `${grezzo} karaoke` : grezzo;
  box.replaceChildren(el('div.caricamento', {}, 'Cerco…'));

  try {
    const r = await fetch('/api/yt/search?q=' + encodeURIComponent(query));
    const dati = await r.json();

    if (!r.ok) {
      box.replaceChildren(
        el('div.vuoto', {}, dati.suggerimento || dati.errore || 'Ricerca non riuscita.')
      );
      return;
    }
    if (!dati.risultati.length) {
      box.replaceChildren(el('div.vuoto', {}, 'Nessun risultato. Prova con altre parole.'));
      return;
    }

    box.replaceChildren(
      ...dati.risultati.map((v) =>
        el(
          'button.risultato',
          {
            onclick: () => {
              coda.aggiungi(v, cantanteScelto());
              const chi = cantanteScelto();
              toast(chi ? `In coda per ${chi.nome}` : 'Aggiunto in coda', 'ok', 2000);
            },
          },
          el('img', { src: v.thumb, alt: '', loading: 'lazy' }),
          el(
            'div.info',
            {},
            el('div.tit', {}, v.titolo),
            el('div.meta', {}, [v.canale, v.durata].filter(Boolean).join(' · '))
          )
        )
      )
    );
  } catch (e) {
    box.replaceChildren(
      el('div.vuoto', {}, 'Server non raggiungibile. Puoi incollare un link YouTube.')
    );
  }
}

$('#form-ricerca').addEventListener('submit', (e) => {
  e.preventDefault();
  sbloccaAudio();
  eseguiRicerca();
});

// --- Elenco cantanti e coda ------------------------------------------

function disegnaSceltaCantante() {
  const sel = $('#scelta-cantante');
  const precedente = sel.value;
  sel.replaceChildren(
    el('option', { value: '' }, '— nessuno (niente voti) —'),
    ...store.giocatori().map((g) => el('option', { value: g.id }, g.nome))
  );
  if (precedente && store.giocatore(precedente)) sel.value = precedente;
}

function disegnaCoda() {
  const box = $('#coda');
  const voci = coda.coda();
  $('#conteggio-coda').textContent = String(voci.length);
  box.replaceChildren();

  if (!voci.length) {
    box.append(el('div.vuoto', {}, 'Niente in coda.'));
    return;
  }

  voci.forEach((v, i) => {
    box.append(
      el(
        'div.voce-coda',
        {},
        el('img', { src: v.thumb, alt: '', loading: 'lazy' }),
        el(
          'div.info',
          {},
          el('div.tit', {}, v.titolo),
          v.cantanteNome
            ? el(
                'span.cantante',
                { style: `background:${coloreDi(v.cantanteNome)}` },
                v.cantanteNome
              )
            : el('div.meta', {}, v.durata || ''),
        ),
        el(
          'div.azioni',
          {},
          el('button', {
            title: 'Sposta su',
            disabled: i === 0,
            onclick: () => coda.sposta(v.uid, -1),
          }, '↑'),
          el('button', {
            title: 'Riproduci adesso',
            onclick: () => mostraBrano(coda.riproduciOra(v.uid)),
          }, '▶'),
          el('button', {
            title: 'Sposta giù',
            disabled: i === voci.length - 1,
            onclick: () => coda.sposta(v.uid, 1),
          }, '↓'),
          el('button', {
            title: 'Rimuovi',
            onclick: () => coda.rimuovi(v.uid),
          }, '✕')
        )
      )
    );
  });
}

$('#svuota-coda').addEventListener('click', async () => {
  if (!coda.coda().length) return;
  if (await conferma('Svuotare tutta la coda?', 'Svuota')) {
    coda.svuota();
    toast('Coda svuotata', 'ok');
  }
});

store.osserva(disegnaSceltaCantante);
coda.osserva(disegnaCoda);

// All'apertura non si fa partire niente da solo: i browser bloccano l'audio
// senza un gesto dell'utente. Se pero' c'era un brano in corso (pagina
// ricaricata a meta' serata) si offre di riprenderlo invece di dire
// "coda vuota", che sarebbe falso.
const iniziale = coda.corrente();
if (iniziale) {
  $('#titolo-brano').textContent = iniziale.titolo;
  $('#canale-brano').textContent = iniziale.canale;
  $('#nome-cantante').textContent = iniziale.cantanteNome || iniziale.titolo;
  if (iniziale.cantanteNome) {
    $('#nome-cantante').style.color = coloreDi(iniziale.cantanteNome);
  }
  $('#ora-canta').querySelector('.etichetta').textContent = 'Ripresa';

  $('#schermata-iniziale').replaceChildren(
    el('div.emoji-grande', {}, '⏯'),
    el('h2', {}, 'C’era una canzone in corso'),
    el('p.muto', {}, iniziale.titolo),
    el(
      'div',
      { style: 'display:flex;gap:10px;justify-content:center;margin-top:18px;flex-wrap:wrap' },
      el(
        'button.primario',
        {
          onclick: () => {
            sbloccaAudio();
            mostraBrano(iniziale);
          },
        },
        '▶ Riprendi'
      ),
      el('button.fantasma', { onclick: () => prossimoBrano() }, '⏭ Passa alla prossima')
    )
  );
}

if (!store.giocatori().length) {
  toast('Nessun giocatore: aggiungili nella Hub per poter votare', 'avviso', 6000);
}
