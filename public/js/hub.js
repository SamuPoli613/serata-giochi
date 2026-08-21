import * as store from './store.js';
import { SCALA_KARAOKE } from './store.js';
import { $, el, toast, conferma, sbloccaAudio, coloreDi } from './ui.js';

// --- Giocatori --------------------------------------------------------

function disegnaGiocatori() {
  const lista = $('#lista-giocatori');
  lista.replaceChildren();

  const gs = store.giocatori();
  if (!gs.length) {
    lista.append(el('div.vuoto', {}, 'Nessun giocatore. Aggiungine almeno due.'));
    return;
  }

  for (const g of gs) {
    lista.append(
      el(
        'div.giocatore',
        {},
        el(
          'div.pallino',
          { style: `background:${coloreDi(g.nome)}` },
          g.nome[0].toUpperCase()
        ),
        el('input.nome', {
          type: 'text',
          value: g.nome,
          maxLength: 22,
          title: 'Clicca per rinominare',
          onchange: (e) => {
            store.rinomina(g.id, e.target.value);
            toast('Nome aggiornato', 'ok', 1600);
          },
        }),
        el('button.elimina', {
          title: 'Rimuovi',
          onclick: async () => {
            if (await conferma(`Rimuovere ${g.nome} dalla serata?`, 'Rimuovi')) {
              store.rimuoviGiocatore(g.id);
            }
          },
        }, '✕')
      )
    );
  }
}

$('#form-giocatore').addEventListener('submit', (e) => {
  e.preventDefault();
  sbloccaAudio(); // primo gesto utile per sbloccare l'audio del browser
  const campo = $('#nome-giocatore');
  const g = store.aggiungiGiocatore(campo.value);
  if (!g) {
    toast(
      campo.value.trim() ? 'C’è già un giocatore con questo nome' : 'Scrivi un nome',
      'avviso'
    );
    return;
  }
  campo.value = '';
  campo.focus();
});

// --- Classifica -------------------------------------------------------

function disegnaClassifica() {
  const box = $('#classifica');
  box.replaceChildren();

  const righe = store.classifica();
  if (!righe.length) {
    box.append(el('div.vuoto', {}, 'La classifica si riempie giocando.'));
    return;
  }

  righe.forEach((g, i) => {
    const medaglia = ['🥇', '🥈', '🥉'][i] || i + 1;
    box.append(
      el(
        'div.voce' + (i < 3 ? `.podio-${i + 1}` : ''),
        {},
        el('div.pos', {}, medaglia),
        el(
          'div',
          {},
          el('div.nome', {}, g.nome),
          el(
            'div.dettaglio',
            {},
            `🎤 ${g.puntiKaraoke.toFixed(1)} (${Math.round(
              g.puntiKaraoke * SCALA_KARAOKE
            )} pt)  ·  🎡 ${g.puntiRuota}  ·  🔗 ${g.puntiCatena}  ·  🤝 ${g.puntiIntesa}`
          )
        ),
        el('div.punti', {}, String(g.totale))
      )
    );
  });
}

$('#azzera-punti').addEventListener('click', async () => {
  if (await conferma('Azzerare i punti di tutti, tenendo i giocatori?', 'Azzera')) {
    store.azzeraPunti();
    toast('Punti azzerati', 'ok');
  }
});

$('#azzera-tutto').addEventListener('click', async () => {
  if (await conferma('Cancellare giocatori, punti e storico?', 'Cancella tutto')) {
    store.azzeraTutto();
    toast('Tutto cancellato', 'ok');
  }
});

// --- Storico ----------------------------------------------------------

function disegnaStorico() {
  const box = $('#storico');
  box.replaceChildren();

  const voci = store.storico();
  if (!voci.length) {
    box.append(el('div.vuoto', {}, 'Ancora nessuna canzone cantata.'));
    return;
  }

  for (const v of voci.slice(0, 12)) {
    box.append(
      el(
        'div.voce-storico',
        {},
        el('span.chi', { style: `color:${coloreDi(v.chi)}` }, v.chi),
        el('span.titolo', { title: v.titolo }, v.titolo),
        el('span.voto', {}, v.voto === null ? '—' : `${v.voto.toFixed(1)} ★`)
      )
    );
  }
}

store.osserva(() => {
  disegnaGiocatori();
  disegnaClassifica();
  disegnaStorico();
});
