import * as store from '../store.js';
import { Partita, FASE, mescola, COSTO_VOCALE, BANCAROTTA, PASSA } from './game.js';
import { Ruota } from './wheel.js';
import { disegnaTabellone, disegnaTastiera } from './board.js';
import { $, el, toast, conferma, modale, suoni, sbloccaAudio, coloreDi } from '../ui.js';

let enigmi = [];
let partita = null;
let ruota = null;
let celleViste = new Set();

// --- Preparazione -----------------------------------------------------

const selezionati = new Set();

function disegnaSceltaGiocatori() {
  const box = $('#scelta-giocatori');
  box.replaceChildren();
  const gs = store.giocatori();

  if (!gs.length) {
    box.append(
      el(
        'div.vuoto',
        {},
        'Nessun giocatore. ',
        el('a', { href: '/' }, 'Aggiungili nella Hub'),
        ' e torna qui.'
      )
    );
    return;
  }

  for (const g of gs) {
    if (!selezionati.size) selezionati.add(g.id); // preseleziona tutti la prima volta
    const attivo = selezionati.has(g.id);
    box.append(
      el(
        'button.gettone' + (attivo ? '.attivo' : ''),
        {
          style: attivo ? `border-color:${coloreDi(g.nome)}` : null,
          onclick: () => {
            selezionati.has(g.id) ? selezionati.delete(g.id) : selezionati.add(g.id);
            disegnaSceltaGiocatori();
          },
        },
        el('span.punto', { style: `background:${coloreDi(g.nome)}` }),
        g.nome
      )
    );
  }
  aggiornaAvviso();
}

function aggiornaAvviso() {
  const n = selezionati.size;
  $('#avviso-giocatori').textContent =
    n < 2 ? `Selezionati ${n}: servono almeno 2 giocatori.` : `${n} giocatori in gara.`;
  $('#avvia').disabled = n < 2 || !enigmi.length;
}

async function caricaEnigmi() {
  try {
    const r = await fetch('/data/puzzles.json');
    const dati = await r.json();
    enigmi = dati.enigmi || [];
  } catch {
    toast('Non riesco a caricare gli enigmi (data/puzzles.json)', 'male', 8000);
    enigmi = [];
  }
  aggiornaAvviso();
}

$('#avvia').addEventListener('click', () => {
  sbloccaAudio();
  const giocatori = store
    .giocatori()
    .filter((g) => selezionati.has(g.id))
    .map((g) => ({ id: g.id, nome: g.nome }));

  const tag = $('#filtro-tag').value;
  const disponibili = tag ? enigmi.filter((e) => (e.tag || []).includes(tag)) : enigmi;
  if (!disponibili.length) {
    toast('Nessun enigma per questo argomento', 'avviso');
    return;
  }

  const round = Number($('#numero-round').value);
  partita = new Partita(giocatori, mescola(disponibili), round);
  celleViste = new Set();

  $('#preparazione').classList.add('nascosto');
  $('#tavolo').classList.remove('nascosto');

  if (!ruota) {
    ruota = new Ruota($('#canvas-ruota'), { suTic: () => suoni.tic() });
  }
  requestAnimationFrame(() => ruota.adattaSchermo());

  partita.osserva(disegnaTutto);
});

// --- Disegno del tavolo ------------------------------------------------

const TESTI_FASE = {
  [FASE.GIRO]: (p) =>
    `<strong>${p.attuale.nome}</strong>: gira la ruota, compra una vocale o prova a risolvere.`,
  [FASE.CONSONANTE]: (p) =>
    `<strong>${p.attuale.nome}</strong>: hai girato <strong>${p.spicchio?.valore}</strong> — di’ una <strong>consonante</strong>.`,
  [FASE.VOCALE]: (p) => `<strong>${p.attuale.nome}</strong>: scegli una <strong>vocale</strong>.`,
  [FASE.RISOLTO]: () => 'Enigma risolto!',
  [FASE.FINE]: () => 'Partita finita.',
};

function disegnaTutto(p) {
  $('#info-round').textContent = `Round ${Math.min(p.round, p.roundTotali)} / ${p.roundTotali}`;
  $('#categoria').textContent = p.enigma?.categoria || '—';

  celleViste = disegnaTabellone($('#tabellone'), p, celleViste);
  disegnaTastiera($('#tastiera'), p, tentaLettera);

  const messaggio = TESTI_FASE[p.fase]?.(p) || '';
  $('#messaggio-fase').innerHTML = messaggio;
  $('#messaggio-fase').style.borderLeftColor = coloreDi(p.attuale?.nome || '');

  const inAttesaDiLettera = p.fase === FASE.CONSONANTE || p.fase === FASE.VOCALE;
  const soloVocali = p.fase === FASE.GIRO && !p.restanoConsonanti();
  $('#cmd-gira').disabled = !p.puoGirare() || ruota?.girando;
  $('#cmd-vocale').disabled = !p.puoComprareVocale();
  $('#cmd-risolvi').disabled = p.fase === FASE.RISOLTO || p.fase === FASE.FINE;
  $('#cmd-passa').disabled = p.fase === FASE.RISOLTO || p.fase === FASE.FINE;
  $('#cmd-vocale').textContent = `🛒 Compra vocale · ${COSTO_VOCALE}`;

  if (inAttesaDiLettera) $('#cmd-gira').textContent = '🎡 Prima la lettera…';
  else if (soloVocali) $('#cmd-gira').textContent = '🎡 Restano solo vocali';
  else $('#cmd-gira').textContent = '🎡 GIRA (spazio)';

  // Se non ci sono piu' consonanti il giro non serve: si dice che fare.
  if (soloVocali) {
    $('#messaggio-fase').innerHTML =
      `<strong>${p.attuale.nome}</strong>: restano solo vocali — compra una vocale o risolvi.`;
  }

  disegnaGiocatori(p);
  disegnaRegistro(p);

  if (p.fase === FASE.RISOLTO) mostraFineRound(p);
  if (p.fase === FASE.FINE) mostraFinePartita(p);
}

function disegnaGiocatori(p) {
  const box = $('#pannello-giocatori');
  box.replaceChildren();
  p.giocatori.forEach((g, i) => {
    box.append(
      el(
        'div.riga-giocatore' + (i === p.turno ? '.di-turno' : ''),
        { style: i === p.turno ? `border-color:${coloreDi(g.nome)}` : null },
        el('div.pallino', { style: `background:${coloreDi(g.nome)}` }, g.nome[0].toUpperCase()),
        el(
          'div.dati',
          {},
          el('div.nome', {}, g.nome),
          el('div.montepremi', {}, `Round: ${g.montepremi}`)
        ),
        el('div.totale', {}, String(g.totale))
      )
    );
  });
}

function disegnaRegistro(p) {
  const box = $('#registro');
  box.replaceChildren(
    ...p.registro.slice(0, 14).map((r) => el('div.voce-registro', {}, r))
  );
}

// --- Azioni -----------------------------------------------------------

async function gira() {
  if (!partita || partita.fase !== FASE.GIRO || ruota.girando) return;
  $('#cmd-gira').disabled = true;
  $('#esito-giro').textContent = '…';

  const indice = await ruota.gira();
  const esito = partita.applicaGiro(indice);

  if (esito.esito === BANCAROTTA) {
    $('#esito-giro').textContent = '💀 BANCAROTTA';
    $('#esito-giro').className = 'esito-giro bancarotta';
    suoni.bancarotta();
  } else if (esito.esito === PASSA) {
    $('#esito-giro').textContent = '➡️ PASSA IL TURNO';
    $('#esito-giro').className = 'esito-giro passa';
    suoni.passa();
  } else {
    $('#esito-giro').textContent = `${esito.valore} a lettera`;
    $('#esito-giro').className = 'esito-giro valore';
    suoni.clic();
  }
}

function tentaLettera(lettera) {
  if (!partita) return;
  const esito = partita.tentaLettera(lettera);
  if (!esito.valida) return;
  if (esito.presente) {
    suoni.giusto();
    if (esito.guadagno) toast(`${esito.quante} × ${lettera} → +${esito.guadagno}`, 'ok', 2200);
  } else {
    suoni.sbagliato();
    toast(`Nessuna ${lettera}`, 'male', 2000);
  }
}

$('#cmd-gira').addEventListener('click', gira);

$('#cmd-vocale').addEventListener('click', () => {
  if (partita?.compraVocale()) suoni.clic();
});

$('#cmd-risolvi').addEventListener('click', apriRisoluzione);

function apriRisoluzione() {
  if (!partita || partita.fase === FASE.RISOLTO || partita.fase === FASE.FINE) return;
  const chi = partita.attuale.nome;

  modale((chiudi) => {
    const campo = el('input', {
      type: 'text',
      placeholder: 'Scrivi la frase intera…',
      autocomplete: 'off',
      autocapitalize: 'characters',
    });

    const invia = () => {
      const tentativo = campo.value.trim();
      if (!tentativo) return;
      chiudi();
      if (partita.risolvi(tentativo)) {
        suoni.vittoria();
      } else {
        suoni.sbagliato();
        toast('Soluzione sbagliata: turno perso', 'male', 3000);
      }
    };

    setTimeout(() => campo.focus(), 30);
    campo.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') invia();
    });

    return el(
      'div',
      {},
      el('h2', { style: 'font-size:1.5rem;margin-bottom:6px' }, `${chi} prova a risolvere`),
      el(
        'p.muto',
        { style: 'margin-top:0' },
        'Accenti, apostrofi e maiuscole non contano. Se sbagli, passi il turno.'
      ),
      campo,
      el(
        'div',
        { style: 'display:flex;gap:10px;justify-content:flex-end;margin-top:20px' },
        el('button.fantasma', { onclick: chiudi }, 'Annulla'),
        el('button.primario', { onclick: invia }, 'Rispondi')
      )
    );
  });
}

// --- Comandi host ------------------------------------------------------

$('#cmd-annulla').addEventListener('click', () => {
  if (partita?.annulla()) toast('Ultima azione annullata', 'ok', 1800);
  else toast('Niente da annullare', 'avviso', 1800);
});

$('#cmd-passa').addEventListener('click', () => {
  partita?.passaTurno();
  suoni.passa();
});

$('#cmd-salta').addEventListener('click', async () => {
  if (await conferma('Saltare questo enigma senza assegnare punti?', 'Salta')) {
    celleViste = new Set();
    partita?.saltaEnigma();
  }
});

$('#cmd-rivela').addEventListener('click', () => {
  modale((chiudi) =>
    el(
      'div',
      {},
      el('h2', { style: 'font-size:1.3rem;margin-bottom:14px' }, 'Rivela una lettera'),
      el(
        'div.tastiera',
        {},
        ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').map((l) =>
          el(
            'button.tasto.libera',
            {
              onclick: () => {
                chiudi();
                partita.rivelaLettera(l);
              },
            },
            l
          )
        )
      )
    )
  );
});

$('#nuova-partita').addEventListener('click', async () => {
  if (partita && !partita.finita) {
    if (!(await conferma('Abbandonare la partita in corso?', 'Abbandona'))) return;
  }
  tornaAllaPreparazione();
});

function tornaAllaPreparazione() {
  partita = null;
  celleViste = new Set();
  $('#tavolo').classList.add('nascosto');
  $('#preparazione').classList.remove('nascosto');
  $('#info-round').textContent = '';
  disegnaSceltaGiocatori();
}

// --- Fine round e fine partita ----------------------------------------

let modaleAperta = false;

function mostraFineRound(p) {
  if (modaleAperta) return;
  modaleAperta = true;

  modale(
    (chiudi) =>
      el(
        'div.fine-round',
        {},
        el('div.emoji-grande', {}, '🏆'),
        el('h2', { style: `color:${coloreDi(p.ultimoVincitore.nome)}` }, p.ultimoVincitore.nome),
        el('p.premio', {}, `+${p.ultimoPremio} punti`),
        el('div.soluzione', {}, p.enigma.frase),
        p.enigma.indizio ? el('p.indizio', {}, p.enigma.indizio) : null,
        el(
          'button.primario.grande',
          {
            style: 'width:100%;margin-top:22px',
            onclick: () => {
              chiudi();
              modaleAperta = false;
              celleViste = new Set();
              p.prossimoRound();
            },
          },
          p.round >= p.roundTotali || !p.mazzo.length
            ? 'Vedi il risultato finale →'
            : 'Prossimo enigma →'
        )
      ),
    { chiudibile: false }
  );
}

function mostraFinePartita(p) {
  if (modaleAperta) return;
  modaleAperta = true;

  // I punti della ruota confluiscono nella classifica della serata.
  p.giocatori.forEach((g) => store.aggiungiPuntiRuota(g.id, g.totale));
  suoni.vittoria();

  const ordinata = p.classifica();

  modale(
    (chiudi) =>
      el(
        'div.fine-partita',
        {},
        el('div.emoji-grande', {}, '🎉'),
        el('h2', {}, 'Partita finita'),
        el(
          'div.classifica',
          { style: 'margin-top:20px' },
          ...ordinata.map((g, i) =>
            el(
              'div.voce' + (i < 3 ? `.podio-${i + 1}` : ''),
              {},
              el('div.pos', {}, ['🥇', '🥈', '🥉'][i] || String(i + 1)),
              el('div.nome', {}, g.nome),
              el('div.punti', {}, String(g.totale))
            )
          )
        ),
        el(
          'p.muto',
          { style: 'text-align:center;margin-top:18px;font-size:.88rem' },
          'I punti sono stati aggiunti alla classifica della serata.'
        ),
        el(
          'div',
          { style: 'display:flex;gap:10px;margin-top:18px' },
          el(
            'a.bottone.fantasma',
            { href: '/', style: 'flex:1;justify-content:center' },
            'Torna alla Hub'
          ),
          el(
            'button.primario',
            {
              style: 'flex:1',
              onclick: () => {
                chiudi();
                modaleAperta = false;
                tornaAllaPreparazione();
              },
            },
            'Un’altra partita'
          )
        )
      ),
    { chiudibile: false }
  );
}

// --- Tastiera ----------------------------------------------------------

document.addEventListener('keydown', (e) => {
  if (!partita) return;
  const dentroCampo = /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName);
  if (dentroCampo) return;
  if (document.querySelector('.velo')) return;

  if (e.code === 'Space') {
    e.preventDefault();
    gira();
  } else if (e.key === 'Enter') {
    e.preventDefault();
    apriRisoluzione();
  } else if (/^[a-zA-Z]$/.test(e.key)) {
    const lettera = e.key.toUpperCase();
    if (partita.statoLettera(lettera) === 'libera') tentaLettera(lettera);
  }
});

// --- Avvio -------------------------------------------------------------

store.osserva(() => {
  if (!partita) disegnaSceltaGiocatori();
});
caricaEnigmi();
