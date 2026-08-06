/** Tabellone delle lettere. */

import { el } from '../ui.js';

/**
 * Ridisegna il tabellone.
 * Le celle gia' scoperte al giro precedente vengono passate in `giaViste`
 * cosi' l'animazione di ribaltamento scatta solo sulle lettere nuove.
 */
export function disegnaTabellone(contenitore, partita, giaViste = new Set()) {
  contenitore.replaceChildren();
  if (!partita.enigma) return giaViste;

  const parole = partita.tabellone();

  parole.forEach((parola, indiceParola) => {
    const nodoParola = el('div.parola');

    parola.forEach((cella, indiceCella) => {
      const chiave = `${indiceParola}-${indiceCella}`;

      if (!cella.lettera) {
        // Punteggiatura e apostrofi: sempre in chiaro, cella piu' stretta.
        nodoParola.append(el('span.cella.segno', {}, cella.carattere));
        return;
      }

      const nuova = cella.visibile && !giaViste.has(chiave);
      nodoParola.append(
        el(
          'span.cella' + (cella.visibile ? '.scoperta' : '') + (nuova ? '.appena' : ''),
          { style: nuova ? `animation-delay:${indiceCella * 60}ms` : null },
          cella.visibile ? cella.carattere : ''
        )
      );
    });

    contenitore.append(nodoParola);
  });

  // Rimappa le chiavi effettivamente scoperte per il confronto successivo.
  const nuoveViste = new Set();
  parole.forEach((parola, i) =>
    parola.forEach((cella, j) => {
      if (cella.lettera && cella.visibile) nuoveViste.add(`${i}-${j}`);
    })
  );
  return nuoveViste;
}

/** Tastiera delle lettere: lo stato lo decide la partita. */
export function disegnaTastiera(contenitore, partita, suLettera) {
  contenitore.replaceChildren();
  for (const lettera of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') {
    const stato = partita.statoLettera(lettera);
    contenitore.append(
      el(
        'button.tasto.' + stato,
        {
          disabled: stato !== 'libera',
          onclick: () => suLettera(lettera),
          title:
            stato === 'usata'
              ? 'Lettera già chiamata'
              : stato === 'bloccata'
                ? 'Non disponibile in questa fase'
                : `Chiama la ${lettera}`,
        },
        lettera
      )
    );
  }
}
