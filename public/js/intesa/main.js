import * as store from '../store.js';
import {
  Partita,
  FASE,
  ESITO,
  MINIMO_PER_SQUADRA,
  dividiInSquadre,
  mescola,
} from './game.js';
import { $, el, toast, conferma, modale, suoni, sbloccaAudio, coloreDi } from '../ui.js';

let parole = [];
let partita = null;
let orologio = null;

/** id giocatore -> indice della squadra (o null se sta fuori). */
const squadraDi = new Map();
const visti = new Set();
let squadreScelteAMano = false; // finche' e' falso il numero lo decide la stanza
let ultimoNumeroSquadre = null;

// --- Preparazione -----------------------------------------------------

function quanteSquadre() {
  return Number($('#numero-squadre').value) || 1;
}

/**
 * Il menu delle squadre dipende da quanti sono: servono tre a squadra, quindi
 * con sei si gioca in due squadre e con nove in tre. Finche' l'host non sceglie
 * a mano si fanno piu' squadre possibile — e il numero si rialza da solo se
 * arriva altra gente mentre la pagina e' aperta.
 */
function disegnaMenuSquadre(quantiGiocatori) {
  const massimo = Math.max(1, Math.floor(quantiGiocatori / MINIMO_PER_SQUADRA));
  const menu = $('#numero-squadre');
  const scelto = squadreScelteAMano ? Number(menu.value) || massimo : massimo;
  menu.replaceChildren(
    ...Array.from({ length: massimo }, (_, i) =>
      el('option', { value: String(i + 1) }, i === 0 ? '1 squadra' : `${i + 1} squadre`)
    )
  );
  menu.value = String(Math.min(Math.max(scelto, 1), massimo));
}

function assegnaAGiro(giocatori) {
  const squadre = dividiInSquadre(giocatori, quanteSquadre());
  squadraDi.clear();
  squadre.forEach((squadra, indice) =>
    squadra.forEach((g) => squadraDi.set(g.id, indice))
  );
}

function disegnaScelta() {
  const box = $('#squadre');
  box.replaceChildren();
  const gs = store.giocatori();

  disegnaMenuSquadre(gs.length);

  if (!gs.length) {
    box.append(
      el(
        'div.vuoto',
        {},
        'Nessun giocatore. ',
        el('a', { href: '/' }, 'Aggiungili nella Hub'),
        ' e torna qui: servono almeno tre.'
      )
    );
    aggiornaAvviso();
    return;
  }

  // Se il numero di squadre e' cambiato si ridivide tutto: le assegnazioni
  // vecchie punterebbero a squadre che non esistono piu'. Altrimenti chi e'
  // appena arrivato entra nella squadra meno numerosa, e il resto resta com'e'.
  const quante = quanteSquadre();
  const nuovi = gs.filter((g) => !visti.has(g.id));
  if (quante !== ultimoNumeroSquadre) {
    assegnaAGiro(gs);
    ultimoNumeroSquadre = quante;
  } else if (nuovi.length) {
    for (const g of nuovi) squadraDi.set(g.id, indiceSquadraPiuVuota());
  }
  gs.forEach((g) => visti.add(g.id));
  for (const g of gs) {
    const squadra = squadraDi.get(g.id);
    box.append(
      el(
        'div.riga-squadra',
        {},
        el(
          'div.pallino',
          { style: `background:${coloreDi(g.nome)}` },
          g.nome[0].toUpperCase()
        ),
        el('div.nome', {}, g.nome),
        el(
          'div.scelta-squadra',
          {},
          ...Array.from({ length: quante }, (_, i) =>
            el(
              'button.mini' + (squadra === i ? '.attivo' : ''),
              {
                style: squadra === i ? `border-color:${coloreDi(nomeSquadra(i))}` : null,
                onclick: () => {
                  squadraDi.set(g.id, i);
                  disegnaScelta();
                },
              },
              String(i + 1)
            )
          ),
          el(
            'button.mini' + (squadra === null || squadra === undefined ? '.attivo' : ''),
            {
              onclick: () => {
                squadraDi.set(g.id, null);
                disegnaScelta();
              },
            },
            'fuori'
          )
        )
      )
    );
  }
  aggiornaAvviso();
}

function indiceSquadraPiuVuota() {
  const conteggi = Array.from({ length: quanteSquadre() }, () => 0);
  for (const indice of squadraDi.values()) {
    if (indice !== null && indice < conteggi.length) conteggi[indice]++;
  }
  return conteggi.indexOf(Math.min(...conteggi));
}

function nomeSquadra(indice) {
  return `Squadra ${indice + 1}`;
}

/** Le squadre come le vuole la partita, saltando quelle vuote. */
function componiSquadre() {
  const gs = store.giocatori();
  return Array.from({ length: quanteSquadre() }, (_, i) => ({
    nome: nomeSquadra(i),
    giocatori: gs
      .filter((g) => squadraDi.get(g.id) === i)
      .map((g) => ({ id: g.id, nome: g.nome })),
  })).filter((s) => s.giocatori.length);
}

function aggiornaAvviso() {
  const squadre = componiSquadre();
  const scarse = squadre.filter((s) => s.giocatori.length < MINIMO_PER_SQUADRA);
  const avviso = $('#avviso-squadre');

  if (!squadre.length) {
    avviso.textContent = `Nessuna squadra: servono almeno ${MINIMO_PER_SQUADRA} giocatori.`;
  } else if (scarse.length) {
    avviso.textContent =
      `${scarse.map((s) => s.nome).join(', ')}: ` +
      `servono almeno ${MINIMO_PER_SQUADRA} giocatori per squadra ` +
      '(due suggeriscono, uno indovina).';
  } else {
    avviso.textContent =
      `${squadre.length} ${squadre.length === 1 ? 'squadra' : 'squadre'} · ` +
      squadre.map((s) => `${s.nome}: ${s.giocatori.map((g) => g.nome).join(', ')}`).join(' · ');
  }

  $('#avvia').disabled = !squadre.length || !!scarse.length || !parole.length;
}

async function caricaParole() {
  try {
    const r = await fetch('/data/parole.json');
    const dati = await r.json();
    parole = dati.parole || [];
  } catch {
    toast('Non riesco a caricare le parole (data/parole.json)', 'male', 8000);
    parole = [];
  }
  aggiornaAvviso();
}

$('#numero-squadre').addEventListener('change', () => {
  squadreScelteAMano = true;
  disegnaScelta(); // si accorge del cambio e ridivide
});

$('#dividi').addEventListener('click', () => {
  assegnaAGiro(store.giocatori());
  disegnaScelta();
  toast('Squadre rifatte a caso', 'ok', 1800);
});

$('#avvia').addEventListener('click', () => {
  sbloccaAudio();
  const squadre = componiSquadre();
  const tag = $('#filtro-tag').value;
  const disponibili = tag ? parole.filter((p) => (p.tag || []).includes(tag)) : parole;
  if (disponibili.length < 20) {
    toast('Troppe poche parole per questo argomento', 'avviso');
    return;
  }

  partita = new Partita(squadre, mescola(disponibili), {
    manches: Number($('#numero-manche').value),
    secondiTurno: Number($('#durata').value),
    passi: Number($('#passi').value),
  });

  $('#preparazione').classList.add('nascosto');
  $('#tavolo').classList.remove('nascosto');

  partita.osserva(disegnaTutto);
  avviaOrologio();
});

// --- Orologio ---------------------------------------------------------

let ultimoSecondo = null;

function avviaOrologio() {
  clearInterval(orologio);
  orologio = setInterval(() => {
    if (!partita) return;
    if (partita.tic(100) === 'scaduto') suoni.sbagliato();
    aggiornaTempo(partita);
  }, 100);
}

function aggiornaTempo(p) {
  const quota = p.msTurno ? Math.max(0, Math.min(1, p.msRimasti / p.msTurno)) : 0;
  const riempimento = $('#riempimento');
  riempimento.style.width = `${quota * 100}%`;
  riempimento.classList.toggle('poco', p.msRimasti <= 10000 && p.fase === FASE.CORSA);
  $('#secondi').textContent = (p.msRimasti / 1000).toFixed(1);

  // Ultimi cinque secondi: un tic al secondo.
  const secondo = Math.ceil(p.msRimasti / 1000);
  if (p.fase === FASE.CORSA && secondo <= 5 && secondo > 0 && secondo !== ultimoSecondo) {
    suoni.tic();
  }
  ultimoSecondo = secondo;
}

// --- Disegno del tavolo ------------------------------------------------

/** "Anna", "Anna e Bea", "Anna, Bea e Cita": le squadre possono essere in tre. */
function elenco(nomi) {
  if (nomi.length <= 1) return nomi[0] || '—';
  return `${nomi.slice(0, -1).join(', ')} e ${nomi[nomi.length - 1]}`;
}

function disegnaTutto(p) {
  $('#info-manche').textContent =
    `Manche ${Math.min(p.manche, p.manches)} / ${p.manches} · ` +
    `turno ${p.indiceSquadra + 1} / ${p.squadre.length}`;

  disegnaIntestazione(p);
  disegnaScena(p);
  disegnaSquadre(p);
  disegnaParoleTurno(p);
  aggiornaTempo(p);

  $('#passi-rimasti').textContent = `${p.passiRimasti} / ${p.passiPerTurno}`;
  $('#punti-turno').textContent = String(p.puntiTurno);

  const messaggi = {
    [FASE.ATTESA]: `<strong>${p.indovino.nome}</strong> si gira. Quando è pronto, <strong>spazio</strong> e parte il tempo.`,
    [FASE.CORSA]: `Una parola a testa, a turno. Vietato dire la parola, pezzi di parola o mimarla.`,
    [FASE.PAUSA]: 'In pausa: la parola è coperta, si può guardare lo schermo.',
    [FASE.TEMPO]: `Turno chiuso: <strong>+${p.puntiTurno}</strong> a ${p.squadra.nome}.`,
  };
  $('#messaggio-fase').innerHTML = messaggi[p.fase] || '';

  const inGioco = p.puoGiocare() && !!p.parola;
  $('#cmd-indovinata').disabled = !inGioco;
  $('#cmd-passo').disabled = !inGioco || p.passiRimasti === 0;
  $('#cmd-brucia').disabled = !inGioco;
  $('#cmd-passo').textContent = `⏭️ Passo (P) · ${p.passiRimasti}`;
  $('#cmd-stop').disabled = p.fase === FASE.TEMPO || p.fase === FASE.FINE;

  const via = $('#cmd-via');
  if (p.fase === FASE.CORSA) {
    via.textContent = '⏸️ Pausa (spazio)';
    via.className = 'grande larga';
  } else if (p.fase === FASE.TEMPO) {
    via.textContent = p.ultimoTurno()
      ? 'Vedi il risultato finale → (spazio)'
      : 'Prossimo turno → (spazio)';
    via.className = 'primario grande larga';
  } else if (p.fase === FASE.PAUSA) {
    via.textContent = '▶️ Riprendi (spazio)';
    via.className = 'primario grande larga';
  } else {
    via.textContent = '▶️ VIA (spazio)';
    via.className = 'primario grande larga';
  }
  via.disabled = p.fase === FASE.FINE;

  if (p.fase === FASE.FINE) mostraFinePartita(p);
}

function disegnaIntestazione(p) {
  const colore = coloreDi(p.squadra.nome);
  $('#intestazione-turno').replaceChildren(
    el('div.squadra-in-gioco', { style: `border-color:${colore}` },
      el('span.etichetta', {}, `Manche ${Math.min(p.manche, p.manches)}`),
      el('h2', { style: `color:${colore}` }, p.squadra.nome)
    ),
    el('div.ruoli', {},
      el('div.ruolo.indovino', {},
        el('span.etichetta', {}, '🙈 indovina'),
        el('strong', {}, p.indovino.nome)
      ),
      el('div.ruolo', {},
        el('span.etichetta', {}, '🗣️ suggeriscono'),
        el('strong', {}, elenco(p.suggeritori.map((g) => g.nome)))
      )
    )
  );
}

/**
 * Il centro dello schermo cambia faccia con la fase: prima il coperchio che
 * dice all'indovino di girarsi, poi la parola grande, poi il riepilogo.
 * In pausa la parola sparisce, cosi' ci si puo' voltare senza sbirciare.
 */
function disegnaScena(p) {
  const box = $('#scena');

  if (p.fase === FASE.ATTESA) {
    box.className = 'scena coperta';
    box.replaceChildren(
      el('div.occhi', {}, '🙈'),
      el('h2', {}, `${p.indovino.nome}, girati!`),
      el(
        'p',
        {},
        `${elenco(p.suggeritori.map((g) => g.nome))} `,
        p.suggeritori.length > 1 ? 'leggono' : 'legge',
        ' la parola sullo schermo e te la fanno indovinare.'
      )
    );
    return;
  }

  if (p.fase === FASE.PAUSA) {
    box.className = 'scena coperta';
    box.replaceChildren(
      el('div.occhi', {}, '⏸️'),
      el('h2', {}, 'Pausa'),
      el('p', {}, 'La parola è coperta: si può guardare lo schermo.')
    );
    return;
  }

  if (p.fase === FASE.TEMPO || p.fase === FASE.FINE) {
    const prese = p.parole.filter((x) => x.esito === ESITO.PRESA).length;
    box.className = 'scena riepilogo';
    box.replaceChildren(
      el('div.occhi', {}, prese ? '🎉' : '😬'),
      el('h2', {}, `${prese} ${prese === 1 ? 'parola' : 'parole'} · +${p.puntiTurno}`),
      el(
        'div.elenco-parole',
        {},
        ...p.parole.map((x) =>
          el(
            'span.parola-esito.' + x.esito,
            {},
            `${SEGNI[x.esito]} ${x.parola}`
          )
        )
      )
    );
    return;
  }

  box.className = 'scena';
  box.replaceChildren(
    el('span.categoria-parola', {}, p.parola?.categoria || ''),
    el('div.parola-grande', {}, p.parola?.parola || '—'),
    el('div.non-guardare', {}, `🙈 ${p.indovino.nome} non guarda lo schermo`)
  );
}

const SEGNI = {
  [ESITO.PRESA]: '✅',
  [ESITO.PASSATA]: '⏭️',
  [ESITO.ANNULLATA]: '❌',
  [ESITO.TEMPO]: '⏱️',
};

function disegnaSquadre(p) {
  const box = $('#pannello-squadre');
  box.replaceChildren();

  [...p.squadre]
    .sort((a, b) => b.totale - a.totale)
    .forEach((s) => {
      const diTurno = s.id === p.squadra.id;
      box.append(
        el(
          'div.riga-squadra-punti' + (diTurno ? '.di-turno' : ''),
          { style: diTurno ? `border-color:${coloreDi(s.nome)}` : null },
          el(
            'div.dati',
            {},
            el('div.nome', { style: `color:${coloreDi(s.nome)}` }, s.nome),
            el('div.componenti', {}, s.giocatori.map((g) => g.nome).join(', ')),
            el('div.dettaglio', {}, `${s.indovinate} parole indovinate`)
          ),
          el('div.totale', {}, String(s.totale))
        )
      );
    });
}

function disegnaParoleTurno(p) {
  const box = $('#parole-turno');
  if (!p.parole.length) {
    box.replaceChildren(el('div.vuoto', {}, 'Ancora niente.'));
    return;
  }
  box.replaceChildren(
    ...[...p.parole].reverse().map((x) =>
      el('div.voce-parola.' + x.esito, {}, `${SEGNI[x.esito]} ${x.parola}`)
    )
  );
}

// --- Azioni -----------------------------------------------------------

/**
 * I bottoni si tolgono il fuoco dopo il clic: se restassero selezionati, la
 * scorciatoia da tastiera li ripremerebbe insieme all'azione giusta.
 */
function suClic(selettore, azione) {
  $(selettore).addEventListener('click', (e) => {
    e.currentTarget.blur();
    azione();
  });
}

function indovinata() {
  if (partita?.indovinata()) suoni.giusto();
}

function passo() {
  if (partita?.passo()) suoni.passa();
  else if (partita && partita.passiRimasti === 0) toast('Passi finiti', 'avviso', 1500);
}

function brucia() {
  if (partita?.annullaParola()) suoni.sbagliato();
}

function bottonePrincipale() {
  if (!partita) return;
  if (partita.fase === FASE.TEMPO) {
    partita.prossimoTurno();
    return;
  }
  if (partita.viaOPausa()) suoni.clic();
}

suClic('#cmd-indovinata', indovinata);
suClic('#cmd-passo', passo);
suClic('#cmd-brucia', brucia);
suClic('#cmd-via', bottonePrincipale);

suClic('#cmd-annulla', () => {
  if (partita?.annulla()) toast('Ultima azione annullata — riparti dalla pausa', 'ok', 2200);
  else toast('Niente da annullare', 'avviso', 1800);
});

suClic('#cmd-stop', async () => {
  if (!partita) return;
  if (await conferma('Chiudere il turno adesso?', 'Chiudi')) {
    partita.chiudiTurno();
    suoni.passa();
  }
});

$('#nuova-partita').addEventListener('click', async () => {
  if (partita && !partita.finita) {
    if (!(await conferma('Abbandonare la partita in corso?', 'Abbandona'))) return;
  }
  tornaAllaPreparazione();
});

function tornaAllaPreparazione() {
  clearInterval(orologio);
  partita = null;
  $('#tavolo').classList.add('nascosto');
  $('#preparazione').classList.remove('nascosto');
  $('#info-manche').textContent = '';
  disegnaScelta();
}

// --- Fine partita ------------------------------------------------------

let modaleAperta = false;

function mostraFinePartita(p) {
  if (modaleAperta) return;
  modaleAperta = true;
  clearInterval(orologio);

  // I punti della squadra vanno a tutti i suoi componenti: la classifica della
  // serata e' personale, ma qui si vince insieme.
  p.squadre.forEach((s) =>
    s.giocatori.forEach((g) => store.aggiungiPuntiIntesa(g.id, s.totale))
  );
  suoni.vittoria();

  const ordinata = p.classifica();

  modale(
    (chiudi) =>
      el(
        'div.fine-partita',
        {},
        el('div.emoji-grande', {}, '🤝'),
        el('h2', {}, 'Partita finita'),
        el(
          'div.classifica',
          { style: 'margin-top:20px' },
          ...ordinata.map((s, i) =>
            el(
              'div.voce' + (i < 3 ? `.podio-${i + 1}` : ''),
              {},
              el('div.pos', {}, ['🥇', '🥈', '🥉'][i] || String(i + 1)),
              el(
                'div',
                {},
                el('div.nome', { style: `color:${coloreDi(s.nome)}` }, s.nome),
                el('div.dettaglio', {}, s.giocatori.map((g) => g.nome).join(', '))
              ),
              el('div.punti', {}, String(s.totale))
            )
          )
        ),
        el(
          'p.muto',
          { style: 'text-align:center;margin-top:18px;font-size:.88rem' },
          'Ogni componente porta a casa i punti della sua squadra.'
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
// Chi conduce tiene le mani sulla tastiera: invio per la parola presa e' il
// tasto che si preme piu' spesso.

document.addEventListener('keydown', (e) => {
  if (!partita) return;
  if (/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) return;
  if (document.querySelector('.velo')) return;

  const tasto = e.key.toLowerCase();
  if (e.key === 'Enter' || e.key === '1') {
    e.preventDefault();
    indovinata();
  } else if (e.code === 'Space') {
    e.preventDefault();
    bottonePrincipale();
  } else if (tasto === 'p' || e.key === '2') {
    e.preventDefault();
    passo();
  } else if (tasto === 'x' || e.key === '0') {
    e.preventDefault();
    brucia();
  }
});

// --- Avvio -------------------------------------------------------------

store.osserva(() => {
  if (!partita) disegnaScelta();
});
caricaParole();
