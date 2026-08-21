/**
 * Regole della Reazione a Catena.
 *
 * Una partita e' fatta di catene; ogni catena e' fatta di anelli, e ogni anello
 * e' una parola nascosta che si scopre una lettera alla volta mentre il tempo
 * scende. Chi la indovina a voce prende l'anello: piu' lettere sono ancora
 * coperte, piu' vale.
 *
 * Come in ruota/game.js, qui dentro c'e' solo lo stato: main.js disegna e
 * chiama i metodi.
 */

/** Quante parole compongono una catena. */
export const ANELLI = 8;

/** Valore di una parola ancora tutta coperta, e quanto perde per ogni lettera. */
export const VALORE_PIENO = 200;
export const PASSO_LETTERA = 25;
export const VALORE_MINIMO = 25;

/** Ogni quanto si scopre una lettera da sola. */
export const MS_PER_LETTERA = 4000;

/** Anelli di fila dello stesso giocatore: e' la reazione a catena vera. */
export const MOLTIPLICATORI = [1, 1.5, 2, 2.5, 3];

/** Premio di fine catena a chi ha preso piu' anelli. */
export const BONUS_CATENA = 500;

/**
 * Riduce un carattere alla sua lettera base: È e É diventano E, À diventa A.
 * Stessa regola della ruota: chi scopre la E vede anche la É di PERCHÉ.
 */
export function letteraBase(carattere) {
  return carattere
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase();
}

/** True se il carattere e' una lettera da scoprire (accenti inclusi). */
export function eLettera(carattere) {
  return /^[A-Z]$/.test(letteraBase(carattere));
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

export const FASE = {
  PRONTI: 'pronti', // parola caricata, il tempo non e' ancora partito
  CORSA: 'corsa', // il tempo scorre e le lettere si scoprono
  PAUSA: 'pausa',
  PRESA: 'presa', // qualcuno l'ha detta: anello assegnato
  SCADUTA: 'scaduta', // tempo finito senza che nessuno l'abbia detta
  RIEPILOGO: 'riepilogo', // catena finita
  FINE: 'fine',
};

export class Partita {
  /**
   * @param giocatori [{ id, nome }]
   * @param mazzo     parole gia' mescolate: { parola, categoria, tag }
   * @param opzioni   { catene, secondiParola }
   */
  constructor(giocatori, mazzo, { catene = 3, secondiParola = 30 } = {}) {
    this.giocatori = giocatori.map((g) => ({
      ...g,
      totale: 0,
      presi: 0, // anelli presi in tutta la partita
      presiCatena: 0, // anelli presi nella catena in corso
    }));
    this.mazzo = [...mazzo];
    this.catene = catene;
    this.msParola = secondiParola * 1000;

    this.catena = 0;
    this.ascoltatori = new Set();
    this.cronologia = [];
    this.registro = [];
    this.iniziaCatena();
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

  /** Fotografia dello stato, per il tasto "annulla". */
  istantanea() {
    return JSON.stringify({
      giocatori: this.giocatori,
      catena: this.catena,
      anelli: this.anelli,
      parola: this.parola,
      ordine: this.ordine,
      scoperte: [...this.scoperte],
      fase: this.fase,
      msRimasti: this.msRimasti,
      msProssimaLettera: this.msProssimaLettera,
      serie: this.serie,
      ultimoVincitore: this.ultimoVincitore,
      presaDa: this.presaDa,
      ultimiPunti: this.ultimiPunti,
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
    this.catena = d.catena;
    this.anelli = d.anelli;
    this.parola = d.parola;
    this.ordine = d.ordine;
    this.scoperte = new Set(d.scoperte);
    this.fase = d.fase === FASE.CORSA ? FASE.PAUSA : d.fase;
    this.msRimasti = d.msRimasti;
    this.msProssimaLettera = d.msProssimaLettera;
    this.serie = d.serie;
    this.ultimoVincitore = d.ultimoVincitore;
    this.presaDa = d.presaDa;
    this.ultimiPunti = d.ultimiPunti;
    this.mazzo = d.mazzo;
    this.registro = d.registro;
    this.emetti();
    return true;
  }

  // --- catena ---

  iniziaCatena() {
    this.catena++;
    this.anelli = []; // { parola, categoria, chi, punti }
    this.serie = 0;
    this.ultimoVincitore = null;
    this.ultimoBonus = null;
    this.giocatori.forEach((g) => (g.presiCatena = 0));
    this.cronologia = [];
    this.nota(`— Catena ${this.catena} —`);
    this.caricaParola();
  }

  caricaParola() {
    this.parola = this.mazzo.shift() || null;
    if (!this.parola) {
      this.fase = FASE.FINE;
      this.emetti();
      return;
    }

    const posizioni = [...this.parola.parola]
      .map((c, i) => (eLettera(c) ? i : -1))
      .filter((i) => i !== -1);

    // La prima lettera esce subito dopo: da' l'attacco senza svelare troppo.
    // Le altre in ordine sparso, cosi' non si legge la parola da sinistra.
    this.ordine = [posizioni[0], ...mescola(posizioni.slice(1))];
    this.scoperte = new Set();
    this.presaDa = null;
    this.ultimiPunti = 0;
    this.msRimasti = this.msParola;
    this.msProssimaLettera = MS_PER_LETTERA;
    this.fase = FASE.PRONTI;
    this.emetti();
  }

  // --- accessori ---

  get finita() {
    return this.fase === FASE.FINE;
  }

  /** Quante lettere restano da scoprire. L'ultima non si scopre mai da sola. */
  restanoLettere() {
    return this.ordine ? this.scoperte.size < this.ordine.length - 1 : false;
  }

  /** Quanto vale adesso la parola: ogni lettera scoperta la sgonfia. */
  valoreAttuale() {
    return Math.max(VALORE_MINIMO, VALORE_PIENO - this.scoperte.size * PASSO_LETTERA);
  }

  /** Moltiplicatore che spetterebbe a questo giocatore se prendesse l'anello. */
  moltiplicatoreDi(id) {
    const consecutivi = this.ultimoVincitore === id ? this.serie + 1 : 1;
    return MOLTIPLICATORI[Math.min(consecutivi - 1, MOLTIPLICATORI.length - 1)];
  }

  /** La parola spezzata in caratteri, con lo stato di ognuno. */
  tabellone() {
    if (!this.parola) return [];
    const tutta = this.fase === FASE.PRESA || this.fase === FASE.SCADUTA;
    return [...this.parola.parola].map((carattere, i) => {
      const lettera = eLettera(carattere);
      return {
        carattere,
        lettera,
        visibile: !lettera || tutta || this.scoperte.has(i),
      };
    });
  }

  // --- tempo ---

  /**
   * Avanza di `ms`. Torna 'lettera' o 'scaduta' quando succede qualcosa, cosi'
   * main.js sa quando fare un suono. Emette solo se lo stato e' cambiato: il
   * tic arriva dieci volte al secondo e ridisegnare ogni volta romperebbe le
   * animazioni.
   */
  tic(ms) {
    if (this.fase !== FASE.CORSA) return null;

    this.msRimasti -= ms;
    if (this.msRimasti <= 0) {
      this.msRimasti = 0;
      this.fase = FASE.SCADUTA;
      this.nota(`⏱️ Tempo scaduto: era ${this.parola.parola}.`);
      this.emetti();
      return 'scaduta';
    }

    this.msProssimaLettera -= ms;
    let scoperta = false;
    while (this.msProssimaLettera <= 0) {
      if (!this.restanoLettere()) {
        this.msProssimaLettera = MS_PER_LETTERA;
        break;
      }
      this.scopriLettera();
      this.msProssimaLettera += MS_PER_LETTERA;
      scoperta = true;
    }
    if (scoperta) {
      this.emetti();
      return 'lettera';
    }
    return null;
  }

  scopriLettera() {
    const posizione = this.ordine[this.scoperte.size];
    if (posizione === undefined) return false;
    this.scoperte.add(posizione);
    return true;
  }

  via() {
    if (this.fase !== FASE.PRONTI && this.fase !== FASE.PAUSA) return false;
    this.fase = FASE.CORSA;
    this.emetti();
    return true;
  }

  pausa() {
    if (this.fase !== FASE.CORSA) return false;
    this.fase = FASE.PAUSA;
    this.emetti();
    return true;
  }

  /** Un solo tasto per via/pausa: e' quello che si preme di corsa. */
  viaOPausa() {
    return this.fase === FASE.CORSA ? this.pausa() : this.via();
  }

  // --- azioni ---

  /** Aperta finche' l'anello e' in ballo: anche a tempo scaduto l'host arriva tardi. */
  puoAssegnare() {
    return (
      this.fase === FASE.CORSA || this.fase === FASE.PAUSA || this.fase === FASE.SCADUTA
    );
  }

  /** Assegna l'anello a chi l'ha detta. Torna il resoconto, o null. */
  assegna(id) {
    if (!this.puoAssegnare()) return null;
    const g = this.giocatori.find((x) => x.id === id);
    if (!g) return null;

    this.ricorda();
    const valore = this.valoreAttuale();
    const moltiplicatore = this.moltiplicatoreDi(id);
    const punti = Math.round(valore * moltiplicatore);
    const consecutivi = this.ultimoVincitore === id ? this.serie + 1 : 1;

    g.totale += punti;
    g.presi++;
    g.presiCatena++;
    this.serie = consecutivi;
    this.ultimoVincitore = id;
    this.presaDa = id;
    this.ultimiPunti = punti;
    this.fase = FASE.PRESA;

    this.nota(
      `🔗 ${g.nome}: ${this.parola.parola} +${punti}` +
        (moltiplicatore > 1 ? ` (catena ×${moltiplicatore})` : '')
    );
    this.emetti();
    return { chi: g, punti, moltiplicatore, consecutivi };
  }

  /** Nessuno l'ha detta: si scopre e si va avanti. */
  nessuno() {
    if (this.fase === FASE.PRESA || this.fase === FASE.RIEPILOGO || this.finita) {
      return false;
    }
    this.ricorda();
    this.presaDa = null;
    this.fase = FASE.SCADUTA;
    this.nota(`⏱️ Nessuno: era ${this.parola.parola}.`);
    this.emetti();
    return true;
  }

  /** Comando host: scopre subito una lettera in piu' (e sgonfia il valore). */
  rivelaLettera() {
    if (this.fase !== FASE.CORSA && this.fase !== FASE.PAUSA && this.fase !== FASE.PRONTI) {
      return false;
    }
    if (!this.restanoLettere()) return false;
    this.ricorda();
    this.scopriLettera();
    this.msProssimaLettera = MS_PER_LETTERA;
    this.nota('👁️ Lettera scoperta dall’host.');
    this.emetti();
    return true;
  }

  /** Comando host: parola buttata via, non diventa un anello. */
  saltaParola() {
    if (this.finita || this.fase === FASE.RIEPILOGO) return false;
    this.nota(`⏭️ Parola saltata: ${this.parola.parola}.`);
    this.caricaParola();
    return true;
  }

  /** Chiude l'anello in corso e passa al prossimo, o alla fine della catena. */
  prossimaParola() {
    if (this.fase !== FASE.PRESA && this.fase !== FASE.SCADUTA) return false;

    const chi = this.presaDa
      ? this.giocatori.find((g) => g.id === this.presaDa)
      : null;
    this.anelli.push({
      parola: this.parola.parola,
      categoria: this.parola.categoria,
      chi: chi ? chi.nome : null,
      idChi: chi ? chi.id : null,
      punti: chi ? this.ultimiPunti : 0,
    });

    // Anello saltato da tutti: la reazione a catena si interrompe.
    if (!chi) {
      this.serie = 0;
      this.ultimoVincitore = null;
    }

    if (this.anelli.length >= ANELLI || !this.mazzo.length) {
      this.chiudiCatena();
      return true;
    }
    this.caricaParola();
    return true;
  }

  chiudiCatena() {
    // Il bonus va a chi ha preso piu' anelli, e solo se e' uno solo a guidare.
    const massimo = Math.max(...this.giocatori.map((g) => g.presiCatena));
    const primi = this.giocatori.filter((g) => g.presiCatena === massimo);
    if (massimo > 0 && primi.length === 1) {
      primi[0].totale += BONUS_CATENA;
      this.ultimoBonus = { nome: primi[0].nome, punti: BONUS_CATENA };
      this.nota(`🏆 ${primi[0].nome} chiude la catena: +${BONUS_CATENA}`);
    } else {
      this.ultimoBonus = null;
      this.nota('🏁 Catena finita in parità: niente bonus.');
    }
    this.fase = FASE.RIEPILOGO;
    this.emetti();
  }

  prossimaCatena() {
    if (this.catena >= this.catene || this.mazzo.length < ANELLI) {
      this.fase = FASE.FINE;
      this.emetti();
      return;
    }
    this.iniziaCatena();
  }

  classifica() {
    return [...this.giocatori].sort((a, b) => b.totale - a.totale);
  }
}
