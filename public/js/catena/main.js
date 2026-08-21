import * as store from '../store.js';
import { Partita, FASE, ANELLI, BONUS_CATENA, mescola } from './game.js';
import { $, el, toast, conferma, modale, suoni, sbloccaAudio, coloreDi } from '../ui.js';

let parole = [];
let partita = null;
let celleViste = new Set();
let orologio = null;

/** I 18px di padding del tabellone, per i due lati: servono a misurare le celle. */
const PADDING_TABELLONE = 36;

// --- Preparazione -----------------------------------------------------

const selezionati = new Set();
const visti = new Set(); // chi e' gia' comparso in questa schermata

function disegnaSceltaGiocatori() {
  const box = $('#scelta-giocatori');
  box.replaceChildren();
  const gs = store.giocatori();

  // Chi arriva gioca: valgono tutti alla prima apertura, e vale anche per chi
  // viene aggiunto dalla Hub mentre questa pagina e' aperta. Chi resta fuori lo
  // si toglie a mano, e resta fuori.
  for (const g of gs) {
    if (!visti.has(g.id)) {
      visti.add(g.id);
      selezionati.add(g.id);
    }
  }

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
    aggiornaAvviso();
    return;
  }

  for (const g of gs) {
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
  // Si contano solo i selezionati che esistono ancora: qualcuno puo' essere
  // stato cancellato dalla Hub mentre questa pagina era aperta.
  const n = store.giocatori().filter((g) => selezionati.has(g.id)).length;
  $('#avviso-giocatori').textContent = !n
    ? 'Serve almeno un giocatore.'
    : n === 1
      ? 'Un solo giocatore: si gioca contro il tempo.'
      : `${n} giocatori in gara.`;
  $('#avvia').disabled = n < 1 || !parole.length;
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

$('#avvia').addEventListener('click', () => {
  sbloccaAudio();
  const giocatori = store
    .giocatori()
    .filter((g) => selezionati.has(g.id))
    .map((g) => ({ id: g.id, nome: g.nome }));

  const tag = $('#filtro-tag').value;
  const disponibili = tag ? parole.filter((p) => (p.tag || []).includes(tag)) : parole;
  if (disponibili.length < ANELLI) {
    toast(`Servono almeno ${ANELLI} parole per questo argomento`, 'avviso');
    return;
  }

  // Con un argomento stretto le parole possono non bastare per tutte le catene
  // chieste: meglio dirlo adesso che vedere la partita chiudersi da sola.
  const catene = Number($('#numero-catene').value);
  const possibili = Math.floor(disponibili.length / ANELLI);
  if (possibili < catene) {
    toast(
      `Con questo argomento ci sono ${disponibili.length} parole: si arriva a ${possibili} catene`,
      'avviso',
      5000
    );
  }

  partita = new Partita(giocatori, mescola(disponibili), {
    catene,
    secondiParola: Number($('#ritmo').value),
  });
  celleViste = new Set();

  $('#preparazione').classList.add('nascosto');
  $('#tavolo').classList.remove('nascosto');

  partita.osserva(disegnaTutto);
  avviaOrologio();
});

// --- Orologio ---------------------------------------------------------
// Il tic arriva dieci volte al secondo, ma il ridisegno completo lo fa solo
// la partita quando cambia davvero qualcosa: qui si muovono barra e secondi.

let ultimoSecondo = null;

function avviaOrologio() {
  clearInterval(orologio);
  orologio = setInterval(() => {
    if (!partita) return;
    const evento = partita.tic(100);
    if (evento === 'lettera') suoni.tic();
    if (evento === 'scaduta') suoni.passa();
    aggiornaTempo(partita);
  }, 100);
}

function aggiornaTempo(p) {
  const quota = p.msParola ? Math.max(0, Math.min(1, p.msRimasti / p.msParola)) : 0;
  const riempimento = $('#riempimento');
  riempimento.style.width = `${quota * 100}%`;
  riempimento.classList.toggle('poco', p.msRimasti <= 5000 && p.fase === FASE.CORSA);
  $('#secondi').textContent = (p.msRimasti / 1000).toFixed(1);
  $('#valore').textContent = p.parola ? String(p.valoreAttuale()) : '—';

  // Ultimi cinque secondi: un tic al secondo, che si sente anche su Discord.
  const secondo = Math.ceil(p.msRimasti / 1000);
  if (p.fase === FASE.CORSA && secondo <= 5 && secondo > 0 && secondo !== ultimoSecondo) {
    suoni.tic();
  }
  ultimoSecondo = secondo;
}

// --- Disegno del tavolo ------------------------------------------------

const TESTI_FASE = {
  [FASE.PRONTI]: () => 'Parola nuova sul tabellone. <strong>Spazio</strong> per far partire il tempo.',
  [FASE.CORSA]: () => 'Chi la dice per primo prende l’anello: clicca il suo nome.',
  [FASE.PAUSA]: () => 'In pausa. <strong>Spazio</strong> per ripartire.',
  [FASE.PRESA]: (p) => {
    const chi = p.giocatori.find((g) => g.id === p.presaDa);
    return `<strong>${chi.nome}</strong> prende l’anello: <strong>+${p.ultimiPunti}</strong>.`;
  },
  [FASE.SCADUTA]: (p) => `Era <strong>${p.parola.parola}</strong>. Anello perso da tutti.`,
};

function disegnaTutto(p) {
  $('#info-catena').textContent =
    `Catena ${Math.min(p.catena, p.catene)} / ${p.catene}` +
    (p.parola ? ` · anello ${Math.min(p.anelli.length + 1, ANELLI)} / ${ANELLI}` : '');

  $('#categoria').textContent = p.parola?.categoria || '—';

  disegnaAnelli(p);
  disegnaTabellone(p);
  disegnaBottoniGiocatori(p);
  disegnaPunteggi(p);
  disegnaRegistro(p);
  aggiornaTempo(p);

  $('#messaggio-fase').innerHTML = TESTI_FASE[p.fase]?.(p) || '';

  const bottone = $('#cmd-via');
  if (p.fase === FASE.CORSA) {
    bottone.textContent = '⏸️ Pausa (spazio)';
    bottone.className = 'grande larga';
  } else if (p.fase === FASE.PRESA || p.fase === FASE.SCADUTA) {
    bottone.textContent = 'Prossima parola → (spazio)';
    bottone.className = 'primario grande larga';
  } else {
    bottone.textContent = '▶️ VIA (spazio)';
    bottone.className = 'primario grande larga';
  }
  bottone.disabled = p.fase === FASE.RIEPILOGO || p.fase === FASE.FINE;

  $('#cmd-lettera').disabled = !p.restanoLettere() || p.fase === FASE.PRESA ||
    p.fase === FASE.SCADUTA || p.fase === FASE.RIEPILOGO || p.fase === FASE.FINE;
  $('#cmd-nessuno').disabled = p.fase !== FASE.CORSA && p.fase !== FASE.PAUSA &&
    p.fase !== FASE.PRONTI;
  $('#cmd-salta').disabled = p.fase === FASE.RIEPILOGO || p.fase === FASE.FINE;

  if (p.fase === FASE.RIEPILOGO) mostraFineCatena(p);
  if (p.fase === FASE.FINE) mostraFinePartita(p);
}

/** La catena in costruzione: anelli fatti, quello in corso, quelli da fare. */
function disegnaAnelli(p) {
  const box = $('#anelli');
  box.replaceChildren();

  for (let i = 0; i < ANELLI; i++) {
    const fatto = p.anelli[i];
    if (fatto) {
      box.append(
        el(
          'div.anello' + (fatto.chi ? '.preso' : '.perso'),
          { style: fatto.chi ? `border-color:${coloreDi(fatto.chi)}` : null },
          el('span.parola-anello', {}, fatto.parola),
          el('span.chi-anello', {}, fatto.chi ? `${fatto.chi} +${fatto.punti}` : 'nessuno')
        )
      );
    } else if (i === p.anelli.length && p.parola) {
      box.append(
        el(
          'div.anello.in-corso',
          {},
          el('span.parola-anello', {}, '?'),
          el('span.chi-anello', {}, 'in gioco')
        )
      );
    } else {
      box.append(el('div.anello.vuoto', {}, el('span.parola-anello', {}, '·')));
    }
  }
}

/**
 * Il tabellone della parola. Le celle gia' scoperte al giro precedente stanno
 * in `celleViste`, cosi' l'animazione scatta solo sulla lettera nuova.
 */
function disegnaTabellone(p) {
  const box = $('#tabellone');
  box.replaceChildren();
  if (!p.parola) return;

  const parola = el('div.parola');
  const celle = p.tabellone();

  // GIUSTIFICAZIONE ha quindici lettere: senza rimpicciolire le caselle andrebbe
  // a capo a meta' parola. Si misura lo spazio vero e si divide.
  const disponibile = box.clientWidth - PADDING_TABELLONE;
  const lato = Math.max(
    22,
    Math.min(64, Math.floor((disponibile - (celle.length - 1) * 6) / celle.length))
  );
  parola.style.setProperty('--lato', `${lato}px`);

  celle.forEach((cella, i) => {
    if (!cella.lettera) {
      parola.append(el('span.cella.segno', {}, cella.carattere));
      return;
    }
    const nuova = cella.visibile && !celleViste.has(i);
    parola.append(
      el(
        'span.cella' + (cella.visibile ? '.scoperta' : '') + (nuova ? '.appena' : ''),
        { style: nuova ? `animation-delay:${i * 40}ms` : null },
        cella.visibile ? cella.carattere : ''
      )
    );
  });

  box.append(parola);
  celleViste = new Set(
    celle.map((c, i) => (c.lettera && c.visibile ? i : -1)).filter((i) => i !== -1)
  );
}

/** I bottoni con cui l'host assegna l'anello a chi ha urlato la parola. */
function disegnaBottoniGiocatori(p) {
  const box = $('#bottoni-giocatori');
  box.replaceChildren();

  p.giocatori.forEach((g, i) => {
    // Sul bottone c'e' quanto incasserebbe adesso: chi e' in serie vede anche
    // di quanto gli si moltiplica.
    const moltiplicatore = p.moltiplicatoreDi(g.id);
    const punti = Math.round(p.valoreAttuale() * moltiplicatore);
    box.append(
      el(
        'button.bottone-giocatore',
        {
          disabled: !p.puoAssegnare(),
          style: `border-color:${coloreDi(g.nome)}`,
          onclick: () => assegna(g.id),
          title: `Assegna l’anello a ${g.nome} (tasto ${i + 1})`,
        },
        el('span.numero', {}, String(i + 1)),
        el('span.nome', {}, g.nome),
        moltiplicatore > 1
          ? el('span.moltiplicatore', {}, `+${punti} ×${moltiplicatore}`)
          : el('span.anteprima', {}, `+${punti}`)
      )
    );
  });
}

function disegnaPunteggi(p) {
  const box = $('#pannello-giocatori');
  box.replaceChildren();

  [...p.giocatori]
    .sort((a, b) => b.totale - a.totale)
    .forEach((g) => {
      const inSerie = p.ultimoVincitore === g.id && p.serie > 1;
      const quanti = g.presiCatena === 1 ? '1 anello' : `${g.presiCatena} anelli`;
      box.append(
        el(
          'div.riga-giocatore' + (inSerie ? '.di-turno' : ''),
          { style: inSerie ? `border-color:${coloreDi(g.nome)}` : null },
          el(
            'div.pallino',
            { style: `background:${coloreDi(g.nome)}` },
            g.nome[0].toUpperCase()
          ),
          el(
            'div.dati',
            {},
            el('div.nome', {}, g.nome),
            el(
              'div.serie',
              {},
              inSerie ? `🔥 ${p.serie} di fila` : `${quanti} in questa catena`
            )
          ),
          el('div.totale', {}, String(g.totale))
        )
      );
    });
}

function disegnaRegistro(p) {
  $('#registro').replaceChildren(
    ...p.registro.slice(0, 14).map((r) => el('div.voce-registro', {}, r))
  );
}

// --- Azioni -----------------------------------------------------------

function assegna(id) {
  if (!partita) return;
  const esito = partita.assegna(id);
  if (!esito) return;
  suoni.giusto();
  toast(
    `${esito.chi.nome} +${esito.punti}` +
      (esito.moltiplicatore > 1 ? ` · catena ×${esito.moltiplicatore}` : ''),
    'ok',
    2200
  );
}

/** Il bottone grande cambia significato con la fase: qui si decide cosa fa. */
function bottonePrincipale() {
  if (!partita) return;
  if (partita.fase === FASE.PRESA || partita.fase === FASE.SCADUTA) {
    celleViste = new Set();
    partita.prossimaParola();
    return;
  }
  if (partita.viaOPausa()) suoni.clic();
}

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

suClic('#cmd-via', bottonePrincipale);

suClic('#cmd-lettera', () => {
  if (partita?.rivelaLettera()) suoni.tic();
});

suClic('#cmd-nessuno', () => {
  if (partita?.nessuno()) suoni.passa();
});

suClic('#cmd-annulla', () => {
  if (partita?.annulla()) {
    celleViste = new Set();
    toast('Ultima azione annullata — riparti dalla pausa', 'ok', 2200);
  } else {
    toast('Niente da annullare', 'avviso', 1800);
  }
});

suClic('#cmd-salta', async () => {
  if (!partita) return;
  if (await conferma('Saltare questa parola? Non conterà come anello.', 'Salta')) {
    celleViste = new Set();
    partita.saltaParola();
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
  celleViste = new Set();
  $('#tavolo').classList.add('nascosto');
  $('#preparazione').classList.remove('nascosto');
  $('#info-catena').textContent = '';
  disegnaSceltaGiocatori();
}

// --- Fine catena e fine partita ----------------------------------------

let modaleAperta = false;

function mostraFineCatena(p) {
  if (modaleAperta) return;
  modaleAperta = true;
  suoni.vittoria();

  const ultima = p.catena >= p.catene || p.mazzo.length < ANELLI;

  modale(
    (chiudi) =>
      el(
        'div.fine-catena',
        {},
        el('div.emoji-grande', {}, '🔗'),
        el('h2', {}, `Catena ${p.catena} completata`),
        p.ultimoBonus
          ? el(
              'p.premio',
              { style: `color:${coloreDi(p.ultimoBonus.nome)}` },
              `${p.ultimoBonus.nome} ha preso più anelli: +${p.ultimoBonus.punti}`
            )
          : el('p.premio', {}, `Nessuno in testa da solo: niente bonus di ${BONUS_CATENA}`),
        el(
          'div.riepilogo-anelli',
          {},
          ...p.anelli.map((a) =>
            el(
              'div.riga-anello' + (a.chi ? '' : '.perso'),
              {},
              el('span.parola-anello', {}, a.parola),
              el(
                'span.chi-anello',
                { style: a.chi ? `color:${coloreDi(a.chi)}` : null },
                a.chi ? `${a.chi} +${a.punti}` : 'nessuno'
              )
            )
          )
        ),
        el(
          'button.primario.grande',
          {
            style: 'width:100%;margin-top:22px',
            onclick: () => {
              chiudi();
              modaleAperta = false;
              celleViste = new Set();
              p.prossimaCatena();
            },
          },
          ultima ? 'Vedi il risultato finale →' : 'Prossima catena →'
        )
      ),
    { chiudibile: false }
  );
}

function mostraFinePartita(p) {
  if (modaleAperta) return;
  modaleAperta = true;
  clearInterval(orologio);

  // I punti della catena confluiscono nella classifica della serata.
  p.giocatori.forEach((g) => store.aggiungiPuntiCatena(g.id, g.totale));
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
              el(
                'div',
                {},
                el('div.nome', {}, g.nome),
                el('div.dettaglio', {}, `${g.presi} anelli`)
              ),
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
// L'host guarda il tabellone, non i bottoni: le scorciatoie servono a non
// dover cercare il mouse mentre otto persone urlano.

document.addEventListener('keydown', (e) => {
  if (!partita) return;
  if (/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) return;
  if (document.querySelector('.velo')) return;

  if (e.code === 'Space' || e.key === 'Enter') {
    e.preventDefault();
    bottonePrincipale();
  } else if (/^[1-9]$/.test(e.key)) {
    const g = partita.giocatori[Number(e.key) - 1];
    if (g) assegna(g.id);
  } else if (e.key === '0') {
    if (partita.nessuno()) suoni.passa();
  } else if (e.key.toLowerCase() === 'l') {
    if (partita.rivelaLettera()) suoni.tic();
  }
});

// La misura delle caselle dipende dalla larghezza vera del tabellone: se la
// finestra cambia (o si condivide su Discord a un'altra risoluzione) si rifa'.
window.addEventListener('resize', () => {
  if (partita) disegnaTabellone(partita);
});

// --- Avvio -------------------------------------------------------------

store.osserva(() => {
  if (!partita) disegnaSceltaGiocatori();
});
caricaParole();
