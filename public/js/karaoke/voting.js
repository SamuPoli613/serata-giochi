/**
 * Pannello dei voti di fine canzone.
 *
 * Li inserisce l'host mentre gli altri urlano i numeri in vocale, quindi la
 * priorita' e' la velocita': i tasti 1-5 votano per la riga evidenziata e
 * passano da soli alla successiva, e c'e' una scorciatoia per dare lo stesso
 * voto a tutti.
 */

import * as store from '../store.js';
import { el, modale, toast, suoni, coloreDi } from '../ui.js';

export function apriVotazione(brano) {
  return new Promise((risolvi) => {
    const cantante = brano.cantanteId ? store.giocatore(brano.cantanteId) : null;
    const giuria = store.giocatori().filter((g) => g.id !== brano.cantanteId);

    // Senza cantante o senza giuria non c'e' niente da votare.
    if (!cantante || giuria.length === 0) {
      if (cantante) {
        store.registraEsibizione({ chi: cantante.nome, titolo: brano.titolo, voto: null });
      }
      risolvi(null);
      return;
    }

    const voti = new Map(); // idGiurato -> 1..5
    let attivo = 0;

    const righe = [];
    let mostraMedia;
    let bottoneConferma;

    function media() {
      if (!voti.size) return null;
      return [...voti.values()].reduce((a, b) => a + b, 0) / voti.size;
    }

    function aggiorna() {
      righe.forEach((r, i) => {
        r.nodo.classList.toggle('attiva', i === attivo);
        const v = voti.get(r.giocatore.id);
        r.stelle.forEach((b, k) => b.classList.toggle('scelta', v != null && k < v));
      });
      const m = media();
      mostraMedia.textContent = m === null ? '—' : m.toFixed(1);
      bottoneConferma.disabled = m === null;
      bottoneConferma.textContent =
        m === null ? 'Serve almeno un voto' : `Conferma  ·  ${m.toFixed(1)} ★`;
    }

    function vota(idGiurato, valore, avanzaDopo = true) {
      voti.set(idGiurato, valore);
      suoni.clic();
      if (avanzaDopo && attivo < righe.length - 1) attivo++;
      aggiorna();
    }

    function chiudiCon(valore) {
      document.removeEventListener('keydown', suTasto, true);
      chiudi();
      risolvi(valore);
    }

    function suTasto(e) {
      if (e.key >= '1' && e.key <= '5') {
        e.preventDefault();
        vota(righe[attivo].giocatore.id, Number(e.key));
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        attivo = Math.min(attivo + 1, righe.length - 1);
        aggiorna();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        attivo = Math.max(attivo - 1, 0);
        aggiorna();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        conferma();
      }
    }

    function conferma() {
      const m = media();
      if (m === null) return;
      store.aggiungiPuntiKaraoke(cantante.id, m);
      store.registraEsibizione({ chi: cantante.nome, titolo: brano.titolo, voto: m });
      suoni.vittoria();
      toast(`${cantante.nome}: ${m.toFixed(1)} ★`, 'ok');
      chiudiCon(m);
    }

    const chiudi = modale(
      () => {
        const contenuto = el(
          'div.votazione',
          {},
          el(
            'div.intestazione-voto',
            {},
            el('div.etichetta', {}, 'Ha cantato'),
            el(
              'h2',
              { style: `color:${coloreDi(cantante.nome)}` },
              cantante.nome
            ),
            el('div.brano-votato', { title: brano.titolo }, brano.titolo)
          ),

          el(
            'div.rapido',
            {},
            el('span.muto', {}, 'Stesso voto a tutti:'),
            ...[1, 2, 3, 4, 5].map((v) =>
              el(
                'button.mini',
                {
                  onclick: () => {
                    giuria.forEach((g) => voti.set(g.id, v));
                    suoni.clic();
                    aggiorna();
                  },
                },
                String(v)
              )
            )
          ),

          el('div.righe-voto', {}, ...giuria.map(costruisciRiga)),

          el(
            'div.riepilogo',
            {},
            el('span.muto', {}, 'Media'),
            (mostraMedia = el('span.media', {}, '—'))
          ),

          el(
            'div.azioni-voto',
            {},
            el(
              'button.fantasma',
              {
                onclick: () => {
                  store.registraEsibizione({
                    chi: cantante.nome,
                    titolo: brano.titolo,
                    voto: null,
                  });
                  chiudiCon(null);
                },
              },
              'Salta votazione'
            ),
            (bottoneConferma = el('button.primario.grande', { onclick: conferma }, 'Conferma'))
          ),

          el(
            'p.muto.aiuto-tasti',
            {},
            'Tasti 1–5 per votare la riga evidenziata (avanza da sola) · ↑↓ per cambiare riga · Invio per confermare'
          )
        );

        // Il listener e' in cattura: cosi' i tasti numerici funzionano anche
        // quando il focus e' finito su un bottone qualsiasi della modale.
        document.addEventListener('keydown', suTasto, true);
        setTimeout(aggiorna, 0);
        return contenuto;
      },
      { chiudibile: false }
    );

    function costruisciRiga(g, i) {
      const stelle = [1, 2, 3, 4, 5].map((v) =>
        el(
          'button.stella',
          {
            onclick: () => {
              attivo = i;
              vota(g.id, v, false);
            },
            title: `${v} su 5`,
          },
          '★'
        )
      );

      const nodo = el(
        'div.riga-voto',
        { onclick: () => { attivo = i; aggiorna(); } },
        el('div.pallino', { style: `background:${coloreDi(g.nome)}` }, g.nome[0].toUpperCase()),
        el('div.nome-giurato', {}, g.nome),
        el('div.stelle', {}, ...stelle)
      );

      righe.push({ giocatore: g, nodo, stelle });
      return nodo;
    }
  });
}
