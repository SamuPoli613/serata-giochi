/**
 * Regole della Ruota della Fortuna.
 *
 * Tutta la logica sta qui dentro: main.js si limita a disegnare lo stato e a
 * chiamare i metodi. Cosi' le regole si leggono in un posto solo.
 */

export const VOCALI = 'AEIOU';
export const CONSONANTI = 'BCDFGHJKLMNPQRSTVWXYZ';
export const ALFABETO = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
export const COSTO_VOCALE = 250;

/**
 * Riduce un carattere alla sua lettera base: È e É diventano E, À diventa A.
 * E' il perno di tutto il gioco in italiano — senza questo chi indovina "E"
 * non vedrebbe scoprirsi la E di "PERCHÉ".
 */
export function letteraBase(carattere) {
  return carattere
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase();
}

/** True se il carattere e' una lettera da indovinare (accenti inclusi). */
export function eLettera(carattere) {
  return /^[A-Z]$/.test(letteraBase(carattere));
}

/**
 * Forma canonica di una frase per il confronto della soluzione: niente
 * accenti, niente spazi, niente punteggiatura. Cosi' "un'idea" e "UN IDEA"
 * risultano uguali e nessuno perde il turno per un apostrofo.
 */
export function normalizzaFrase(frase) {
  return frase
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

// --- La ruota ---------------------------------------------------------

export const BANCAROTTA = 'BANCAROTTA';
export const PASSA = 'PASSA';

/** 24 spicchi. Le due Bancarotte e i due Passa non sono mai adiacenti. */
export const SPICCHI = [
  { tipo: 'valore', valore: 2500 },
  { tipo: 'valore', valore: 300 },
  { tipo: 'valore', valore: 500 },
  { tipo: BANCAROTTA },
  { tipo: 'valore', valore: 400 },
  { tipo: 'valore', valore: 600 },
  { tipo: 'valore', valore: 800 },
  { tipo: PASSA },
  { tipo: 'valore', valore: 500 },
  { tipo: 'valore', valore: 400 },
  { tipo: 'valore', valore: 300 },
  { tipo: 'valore', valore: 1000 },
  { tipo: 'valore', valore: 400 },
  { tipo: 'valore', valore: 500 },
  { tipo: BANCAROTTA },
  { tipo: 'valore', valore: 600 },
  { tipo: 'valore', valore: 300 },
  { tipo: 'valore', valore: 800 },
  { tipo: PASSA },
  { tipo: 'valore', valore: 400 },
  { tipo: 'valore', valore: 500 },
  { tipo: 'valore', valore: 600 },
  { tipo: 'valore', valore: 300 },
  { tipo: 'valore', valore: 200 },
];

// --- Partita ----------------------------------------------------------

export const FASE = {
  GIRO: 'attesa-giro', // il giocatore deve girare, comprare una vocale o risolvere
  CONSONANTE: 'attesa-consonante', // ha girato: deve dire una consonante
  VOCALE: 'attesa-vocale', // ha comprato: deve dire una vocale
  RISOLTO: 'risolto', // enigma indovinato, si aspetta il round successivo
  FINE: 'fine', // partita conclusa
};

export class Partita {
  /**
   * @param giocatori  [{ id, nome }]
   * @param enigmi     mazzo gia' mescolato di { frase, categoria, indizio }
   * @param roundTotali quanti enigmi si giocano
   */
  constructor(giocatori, enigmi, roundTotali = 3) {
    this.giocatori = giocatori.map((g) => ({ ...g, totale: 0, montepremi: 0 }));
    this.mazzo = [...enigmi];
    this.roundTotali = roundTotali;
    this.round = 0;
    this.ascoltatori = new Set();
    this.cronologia = [];
    this.registro = [];
    this.iniziaRound();
  }

  // --- osservazione ---

  osserva(fn) {
    this.ascoltatori.add(fn);
    fn(this);
    return () => this.ascoltatori.delete(fn);
  }

  emetti() {
    this.ascoltatori.forEach((fn) => fn(this));
  }

  /** Fotografia dello stato, per il tasto "annulla". */
  istantanea() {
    return JSON.stringify({
      giocatori: this.giocatori,
      round: this.round,
      turno: this.turno,
      enigma: this.enigma,
      rivelate: [...this.rivelate],
      usate: [...this.usate],
      fase: this.fase,
      spicchio: this.spicchio,
      mazzo: this.mazzo,
      registro: this.registro,
    });
  }

  ricorda() {
    this.cronologia.push(this.istantanea());
    if (this.cronologia.length > 40) this.cronologia.shift();
  }

  annulla() {
    const precedente = this.cronologia.pop();
    if (!precedente) return false;
    const d = JSON.parse(precedente);
    this.giocatori = d.giocatori;
    this.round = d.round;
    this.turno = d.turno;
    this.enigma = d.enigma;
    this.rivelate = new Set(d.rivelate);
    this.usate = new Set(d.usate);
    this.fase = d.fase;
    this.spicchio = d.spicchio;
    this.mazzo = d.mazzo;
    this.registro = d.registro;
    this.emetti();
    return true;
  }

  nota(testo) {
    this.registro.unshift(testo);
    this.registro = this.registro.slice(0, 40);
  }

  // --- round ---

  iniziaRound() {
    this.round++;
    this.enigma = this.mazzo.shift() || null;
    this.rivelate = new Set();
    this.usate = new Set();
    this.spicchio = null;
    this.turno = 0;
    this.fase = this.enigma ? FASE.GIRO : FASE.FINE;
    this.giocatori.forEach((g) => (g.montepremi = 0));
    this.cronologia = [];
    if (this.enigma) this.nota(`— Round ${this.round}: ${this.enigma.categoria} —`);
    this.emetti();
  }

  prossimoRound() {
    if (this.round >= this.roundTotali || !this.mazzo.length) {
      this.fase = FASE.FINE;
      this.emetti();
      return;
    }
    this.iniziaRound();
  }

  // --- accessori ---

  get attuale() {
    return this.giocatori[this.turno];
  }

  get finita() {
    return this.fase === FASE.FINE;
  }

  /** La frase spezzata in parole e caratteri, con lo stato di ognuno. */
  tabellone() {
    if (!this.enigma) return [];
    return this.enigma.frase.split(' ').map((parola) =>
      [...parola].map((carattere) => {
        const lettera = eLettera(carattere);
        return {
          carattere,
          lettera,
          // Le lettere si scoprono indovinandole; punteggiatura e apostrofi
          // sono visibili da subito, come nel gioco vero.
          visibile: !lettera || this.rivelate.has(letteraBase(carattere)),
        };
      })
    );
  }

  risolto() {
    if (!this.enigma) return false;
    return [...this.enigma.frase].every(
      (c) => !eLettera(c) || this.rivelate.has(letteraBase(c))
    );
  }

  occorrenze(lettera) {
    if (!this.enigma) return 0;
    const cercata = letteraBase(lettera);
    return [...this.enigma.frase].filter((c) => eLettera(c) && letteraBase(c) === cercata)
      .length;
  }

  restanoVocali() {
    if (!this.enigma) return false;
    return [...this.enigma.frase].some(
      (c) =>
        eLettera(c) &&
        VOCALI.includes(letteraBase(c)) &&
        !this.rivelate.has(letteraBase(c))
    );
  }

  /**
   * Tardi nell'enigma puo' capitare che restino solo vocali. Girare in quel
   * momento lascerebbe il giocatore in attesa di una consonante che non
   * esiste: chi chiama controlla questo prima di permettere il giro.
   */
  restanoConsonanti() {
    if (!this.enigma) return false;
    return [...this.enigma.frase].some(
      (c) =>
        eLettera(c) &&
        CONSONANTI.includes(letteraBase(c)) &&
        !this.rivelate.has(letteraBase(c))
    );
  }

  puoGirare() {
    return this.fase === FASE.GIRO && this.restanoConsonanti();
  }

  puoComprareVocale() {
    return (
      this.fase === FASE.GIRO &&
      this.attuale.montepremi >= COSTO_VOCALE &&
      this.restanoVocali()
    );
  }

  // --- azioni ---

  passaTurno() {
    this.turno = (this.turno + 1) % this.giocatori.length;
    this.fase = FASE.GIRO;
    this.spicchio = null;
    this.emetti();
  }

  /** Registra l'esito del giro. `indice` e' lo spicchio su cui si e' fermata. */
  applicaGiro(indice) {
    this.ricorda();
    const spicchio = SPICCHI[indice];
    this.spicchio = spicchio;
    const chi = this.attuale.nome;

    if (spicchio.tipo === BANCAROTTA) {
      this.attuale.montepremi = 0;
      this.nota(`💀 ${chi}: BANCAROTTA, montepremi del round azzerato.`);
      this.passaTurno();
      return { esito: BANCAROTTA };
    }
    if (spicchio.tipo === PASSA) {
      this.nota(`➡️ ${chi}: passa il turno.`);
      this.passaTurno();
      return { esito: PASSA };
    }

    this.fase = FASE.CONSONANTE;
    this.nota(`🎡 ${chi} gira: ${spicchio.valore} — deve dire una consonante.`);
    this.emetti();
    return { esito: 'valore', valore: spicchio.valore };
  }

  compraVocale() {
    if (!this.puoComprareVocale()) return false;
    this.ricorda();
    this.attuale.montepremi -= COSTO_VOCALE;
    this.fase = FASE.VOCALE;
    this.nota(`🛒 ${this.attuale.nome} compra una vocale (−${COSTO_VOCALE}).`);
    this.emetti();
    return true;
  }

  /** Stato di una lettera per la tastiera: 'usata' | 'bloccata' | 'libera'. */
  statoLettera(lettera) {
    if (this.usate.has(lettera)) return 'usata';
    if (this.fase === FASE.CONSONANTE) {
      return CONSONANTI.includes(lettera) ? 'libera' : 'bloccata';
    }
    if (this.fase === FASE.VOCALE) {
      return VOCALI.includes(lettera) ? 'libera' : 'bloccata';
    }
    return 'bloccata';
  }

  /**
   * Tentativo di lettera. Torna { valida, presente, quante, guadagno, risolto }.
   */
  tentaLettera(letteraGrezza) {
    const lettera = letteraBase(letteraGrezza);
    if (this.statoLettera(lettera) !== 'libera') return { valida: false };

    this.ricorda();
    this.usate.add(lettera);
    const quante = this.occorrenze(lettera);
    const chi = this.attuale.nome;
    const eraVocale = this.fase === FASE.VOCALE;

    if (quante === 0) {
      this.nota(`❌ ${chi}: nessuna ${lettera}.`);
      this.passaTurno();
      return { valida: true, presente: false, quante: 0, guadagno: 0, risolto: false };
    }

    this.rivelate.add(lettera);

    // Le vocali sono gia' state pagate: rivelano ma non fruttano.
    const guadagno = eraVocale ? 0 : (this.spicchio?.valore || 0) * quante;
    this.attuale.montepremi += guadagno;

    this.nota(
      `✅ ${chi}: ${quante} × ${lettera}` + (guadagno ? ` = +${guadagno}` : '') + '.'
    );

    // Se le lettere finiscono, l'enigma e' di fatto scoperto: si incassa.
    if (this.risolto()) {
      this.incassa(`${chi} completa l'enigma!`);
      return { valida: true, presente: true, quante, guadagno, risolto: true };
    }

    this.fase = FASE.GIRO;
    this.emetti();
    return { valida: true, presente: true, quante, guadagno, risolto: false };
  }

  /** Tentativo di soluzione. Torna true se indovinata. */
  risolvi(tentativo) {
    if (this.fase === FASE.RISOLTO || this.fase === FASE.FINE) return false;
    const giusto = normalizzaFrase(tentativo) === normalizzaFrase(this.enigma.frase);
    this.ricorda();
    const chi = this.attuale.nome;

    if (!giusto) {
      this.nota(`❌ ${chi} sbaglia la soluzione: "${tentativo}".`);
      this.passaTurno();
      return false;
    }

    [...this.enigma.frase].forEach((c) => {
      if (eLettera(c)) this.rivelate.add(letteraBase(c));
    });
    this.incassa(`🏆 ${chi} risolve: "${this.enigma.frase}"`);
    return true;
  }

  /** Chiude il round: il montepremi di chi ha risolto diventa punteggio. */
  incassa(messaggio) {
    const vincitore = this.attuale;
    // Chi risolve con zero in cassa porta comunque a casa un minimo, cosi'
    // risolvere non e' mai a somma nulla.
    const premio = Math.max(vincitore.montepremi, 500);
    vincitore.totale += premio;
    this.nota(`${messaggio} +${premio}`);
    this.giocatori.forEach((g) => (g.montepremi = 0));
    this.fase = FASE.RISOLTO;
    this.ultimoVincitore = vincitore;
    this.ultimoPremio = premio;
    this.emetti();
  }

  // --- comandi di servizio per l'host ---

  saltaEnigma() {
    this.nota('⏭️ Enigma saltato.');
    if (this.round >= this.roundTotali || !this.mazzo.length) {
      this.fase = FASE.FINE;
      this.emetti();
      return;
    }
    this.round--; // l'enigma saltato non conta come round giocato
    this.iniziaRound();
  }

  rivelaLettera(letteraGrezza) {
    const lettera = letteraBase(letteraGrezza);
    if (!ALFABETO.includes(lettera)) return;
    this.ricorda();
    this.rivelate.add(lettera);
    this.usate.add(lettera);
    this.nota(`👁️ Rivelata la ${lettera} (comando host).`);
    if (this.risolto()) this.incassa(`${this.attuale.nome} chiude l'enigma!`);
    else this.emetti();
  }

  classifica() {
    return [...this.giocatori].sort((a, b) => b.totale - a.totale);
  }
}

/** Mescola una copia dell'array (Fisher-Yates). */
export function mescola(elenco) {
  const copia = [...elenco];
  for (let i = copia.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copia[i], copia[j]] = [copia[j], copia[i]];
  }
  return copia;
}
