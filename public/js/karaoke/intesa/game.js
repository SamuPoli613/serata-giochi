/**
 * Regole dell'Intesa Vincente.
 *
 * Il gioco finale della Reazione a Catena, a squadre da tre: due compagni
 * vedono la parola e la fanno indovinare al terzo, che non deve guardare lo
 * schermo. Sessanta secondi e tre passi per turno.
 *
 * Come negli altri giochi, qui c'e' solo lo stato: main.js disegna e chiama.
 */

export const SECONDI_TURNO = 60;
export const PASSI = 3;
export const PUNTI_PAROLA = 100;

/** Serve un indovino e almeno un suggeritore: sotto i tre non si gioca. */
export const MINIMO_PER_SQUADRA = 3;

/** Esito di ogni parola passata sotto al turno. */
export const ESITO = {
  PRESA: 'presa',
  PASSATA: 'passata',
  ANNULLATA: 'annullata', // parola bruciata: il suggeritore ha infranto le regole
  TEMPO: 'tempo', // era ancora in ballo quando e' finito il tempo
};

export const FASE = {
  ATTESA: 'attesa', // l'indovino si deve girare: la parola non e' ancora uscita
  CORSA: 'corsa',
  PAUSA: 'pausa',
  TEMPO: 'tempo', // turno finito, si guarda il riepilogo
  FINE: 'fine',
};

/** Mescola una copia dell'array (Fisher-Yates). */
export function mescola(elenco) {
  const copia = [...elenco];
  for (let i = copia.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copia[i], copia[j]] = [copia[j], copia[i]];
  }
  return copia;
}

/**
 * Divide i giocatori in `quante` squadre, a caso ma equilibrate: si distribuisce
 * uno per squadra a giro, cosi' nessuna resta con due giocatori in meno.
 */
export function dividiInSquadre(giocatori, quante) {
  const squadre = Array.from({ length: quante }, () => []);
  mescola(giocatori).forEach((g, i) => squadre[i % quante].push(g));
  return squadre;
}

export class Partita {
  /**
   * @param squadre  [{ nome, giocatori: [{ id, nome }] }]
   * @param mazzo    parole gia' mescolate: { parola, categoria, tag }
   * @param opzioni  { manches, secondiTurno, passi }
   */
  constructor(
    squadre,
    mazzo,
    { manches = 2, secondiTurno = SECONDI_TURNO, passi = PASSI } = {}
  ) {
    this.squadre = squadre.map((s, i) => ({
      id: `s${i + 1}`,
      nome: s.nome || `Squadra ${i + 1}`,
      giocatori: s.giocatori,
      totale: 0,
      indovinate: 0,
    }));
    this.mazzo = [...mazzo];
    this.manches = manches;
    this.msTurno = secondiTurno * 1000;
    this.passiPerTurno = passi;

    this.manche = 1;
    this.indiceSquadra = 0;
    this.ascoltatori = new Set();
    this.cronologia = [];
    this.registro = [];
    this.preparaTurno();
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

  nota(testo) {
    this.registro.unshift(testo);
    this.registro = this.registro.slice(0, 40);
  }

  istantanea() {
    return JSON.stringify({
      squadre: this.squadre,
      manche: this.manche,
      indiceSquadra: this.indiceSquadra,
      indovino: this.indovino,
      suggeritori: this.suggeritori,
      parola: this.parola,
      parole: this.parole,
      passiUsati: this.passiUsati,
      puntiTurno: this.puntiTurno,
      msRimasti: this.msRimasti,
      fase: this.fase,
      mazzo: this.mazzo,
      registro: this.registro,
    });
  }

  ricorda() {
    this.cronologia.push(this.istantanea());
    if (this.cronologia.length > 60) this.cronologia.shift();
  }

  annulla() {
    const precedente = this.cronologia.pop();
    if (!precedente) return false;
    const d = JSON.parse(precedente);
    this.squadre = d.squadre;
    this.manche = d.manche;
    this.indiceSquadra = d.indiceSquadra;
    this.indovino = d.indovino;
    this.suggeritori = d.suggeritori;
    this.parola = d.parola;
    this.parole = d.parole;
    this.passiUsati = d.passiUsati;
    this.puntiTurno = d.puntiTurno;
    this.msRimasti = d.msRimasti;
    // Il tempo non riparte da solo dopo un annulla: si riprende col via.
    this.fase = d.fase === FASE.CORSA ? FASE.PAUSA : d.fase;
    this.mazzo = d.mazzo;
    this.registro = d.registro;
    this.emetti();
    return true;
  }

  // --- turno ---

  get squadra() {
    return this.squadre[this.indiceSquadra];
  }

  get finita() {
    return this.fase === FASE.FINE;
  }

  get passiRimasti() {
    return Math.max(0, this.passiPerTurno - this.passiUsati);
  }

  preparaTurno() {
    const squadra = this.squadra;
    // L'indovino cambia a ogni manche: cosi' in tre manche girano tutti.
    const gs = squadra.giocatori;
    this.indovino = gs[(this.manche - 1) % gs.length];
    this.suggeritori = gs.filter((g) => g.id !== this.indovino.id);

    this.parola = null;
    this.parole = []; // { parola, categoria, esito }
    this.passiUsati = 0;
    this.puntiTurno = 0;
    this.msRimasti = this.msTurno;
    this.fase = FASE.ATTESA;
    this.cronologia = [];
    this.nota(`— Manche ${this.manche}: ${squadra.nome}, indovina ${this.indovino.nome} —`);
    this.emetti();
  }

  /** Prossima parola dal mazzo. Se il mazzo e' finito, il turno si chiude. */
  pescaParola() {
    this.parola = this.mazzo.shift() || null;
    if (!this.parola) {
      this.nota('📭 Parole finite.');
      this.chiudiTurno();
      return false;
    }
    return true;
  }

  via() {
    if (this.fase === FASE.ATTESA) {
      this.ricorda();
      if (!this.pescaParola()) return false;
      this.fase = FASE.CORSA;
      this.emetti();
      return true;
    }
    if (this.fase === FASE.PAUSA) {
      this.fase = FASE.CORSA;
      this.emetti();
      return true;
    }
    return false;
  }

  pausa() {
    if (this.fase !== FASE.CORSA) return false;
    this.fase = FASE.PAUSA;
    this.emetti();
    return true;
  }

  viaOPausa() {
    return this.fase === FASE.CORSA ? this.pausa() : this.via();
  }

  /**
   * Avanza di `ms`. Torna 'scaduto' quando il tempo finisce, cosi' main.js sa
   * quando suonare. Durante la corsa non emette: la barra la muove la pagina.
   */
  tic(ms) {
    if (this.fase !== FASE.CORSA) return null;
    this.msRimasti -= ms;
    if (this.msRimasti > 0) return null;

    this.msRimasti = 0;
    this.chiudiTurno();
    return 'scaduto';
  }

  // --- azioni sulla parola ---

  puoGiocare() {
    return this.fase === FASE.CORSA || this.fase === FASE.PAUSA;
  }

  /** Il terzo l'ha detta: punti alla squadra e avanti con la prossima. */
  indovinata() {
    if (!this.puoGiocare() || !this.parola) return false;
    this.ricorda();
    this.parole.push({ ...this.parola, esito: ESITO.PRESA });
    this.puntiTurno += PUNTI_PAROLA;
    this.squadra.indovinate++;
    this.nota(`✅ ${this.parola.parola} (+${PUNTI_PAROLA})`);
    if (this.pescaParola()) this.emetti();
    return true;
  }

  /** Passo: se ne hanno tre per turno, poi la parola te la tieni. */
  passo() {
    if (!this.puoGiocare() || !this.parola) return false;
    if (this.passiRimasti === 0) return false;
    this.ricorda();
    this.parole.push({ ...this.parola, esito: ESITO.PASSATA });
    this.passiUsati++;
    this.nota(`⏭️ Passo su ${this.parola.parola} (ne restano ${this.passiRimasti})`);
    if (this.pescaParola()) this.emetti();
    return true;
  }

  /**
   * Parola bruciata: il suggeritore ha detto la parola, un pezzo di parola o
   * l'ha mimata. Non vale niente, ma non costa un passo — costa solo tempo.
   */
  annullaParola() {
    if (!this.puoGiocare() || !this.parola) return false;
    this.ricorda();
    this.parole.push({ ...this.parola, esito: ESITO.ANNULLATA });
    this.nota(`❌ ${this.parola.parola} bruciata: niente punti.`);
    if (this.pescaParola()) this.emetti();
    return true;
  }

  /** Comando host: chiude il turno prima del tempo. */
  chiudiTurno() {
    if (this.fase === FASE.TEMPO || this.finita) return false;
    if (this.parola) {
      this.parole.push({ ...this.parola, esito: ESITO.TEMPO });
      this.parola = null;
    }
    this.squadra.totale += this.puntiTurno;
    this.nota(
      `🏁 ${this.squadra.nome}: ${this.parole.filter((p) => p.esito === ESITO.PRESA).length} parole, +${this.puntiTurno}`
    );
    this.fase = FASE.TEMPO;
    this.emetti();
    return true;
  }

  prossimoTurno() {
    if (this.fase !== FASE.TEMPO) return false;

    this.indiceSquadra++;
    if (this.indiceSquadra >= this.squadre.length) {
      this.indiceSquadra = 0;
      this.manche++;
    }
    if (this.manche > this.manches || !this.mazzo.length) {
      this.fase = FASE.FINE;
      this.emetti();
      return true;
    }
    this.preparaTurno();
    return true;
  }

  /** Vero quando quello appena finito era l'ultimo turno della partita. */
  ultimoTurno() {
    const ultimaSquadra = this.indiceSquadra >= this.squadre.length - 1;
    return (this.manche >= this.manches && ultimaSquadra) || !this.mazzo.length;
  }

  classifica() {
    return [...this.squadre].sort((a, b) => b.totale - a.totale);
  }
}
