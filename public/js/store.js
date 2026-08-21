/**
 * Stato condiviso della serata: un solo elenco di giocatori usato da
 * entrambi i giochi, cosi' karaoke e ruota alimentano la stessa classifica.
 * Persistito in localStorage — il gioco gira tutto su un PC solo.
 */

const CHIAVE = 'serata-giochi-v1';

const vuoto = () => ({
  giocatori: [], // { id, nome, puntiKaraoke, puntiRuota, puntiCatena, puntiIntesa }
  storico: [], // { chi, titolo, voto, quando } — canzoni gia' cantate
});

/**
 * I salvataggi vecchi non hanno i punti dei giochi aggiunti dopo: senza questo
 * un giocatore salvato prima della catena farebbe NaN nella classifica.
 */
function normalizzaGiocatore(g) {
  return {
    ...g,
    puntiKaraoke: Number(g.puntiKaraoke) || 0,
    puntiRuota: Number(g.puntiRuota) || 0,
    puntiCatena: Number(g.puntiCatena) || 0,
    puntiIntesa: Number(g.puntiIntesa) || 0,
  };
}

function carica() {
  try {
    const grezzo = localStorage.getItem(CHIAVE);
    if (!grezzo) return vuoto();
    const dati = JSON.parse(grezzo);
    return {
      giocatori: Array.isArray(dati.giocatori)
        ? dati.giocatori.map(normalizzaGiocatore)
        : [],
      storico: Array.isArray(dati.storico) ? dati.storico : [],
    };
  } catch {
    return vuoto();
  }
}

let stato = carica();

const ascoltatori = new Set();

function salva() {
  try {
    localStorage.setItem(CHIAVE, JSON.stringify(stato));
  } catch (e) {
    console.warn('Salvataggio non riuscito:', e);
  }
  ascoltatori.forEach((fn) => fn(stato));
}

/** Registra una funzione da richiamare a ogni modifica. Torna la disiscrizione. */
export function osserva(fn) {
  ascoltatori.add(fn);
  fn(stato);
  return () => ascoltatori.delete(fn);
}

export function giocatori() {
  return stato.giocatori;
}

export function giocatore(id) {
  return stato.giocatori.find((g) => g.id === id) || null;
}

export function aggiungiGiocatore(nome) {
  const pulito = String(nome || '').trim().slice(0, 22);
  if (!pulito) return null;
  const esiste = stato.giocatori.some(
    (g) => g.nome.toLowerCase() === pulito.toLowerCase()
  );
  if (esiste) return null;

  const g = {
    id: 'g' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    nome: pulito,
    puntiKaraoke: 0,
    puntiRuota: 0,
    puntiCatena: 0,
    puntiIntesa: 0,
  };
  stato.giocatori.push(g);
  salva();
  return g;
}

export function rimuoviGiocatore(id) {
  stato.giocatori = stato.giocatori.filter((g) => g.id !== id);
  salva();
}

export function rinomina(id, nome) {
  const g = giocatore(id);
  const pulito = String(nome || '').trim().slice(0, 22);
  if (!g || !pulito) return;
  g.nome = pulito;
  salva();
}

export function aggiungiPuntiKaraoke(id, punti) {
  const g = giocatore(id);
  if (!g) return;
  g.puntiKaraoke = Math.round((g.puntiKaraoke + punti) * 10) / 10;
  salva();
}

export function aggiungiPuntiRuota(id, punti) {
  const g = giocatore(id);
  if (!g) return;
  g.puntiRuota += punti;
  salva();
}

export function aggiungiPuntiCatena(id, punti) {
  const g = giocatore(id);
  if (!g) return;
  g.puntiCatena += punti;
  salva();
}

/** L'intesa e' a squadre: questi punti arrivano uguali a tutti i compagni. */
export function aggiungiPuntiIntesa(id, punti) {
  const g = giocatore(id);
  if (!g) return;
  g.puntiIntesa += punti;
  salva();
}

export function registraEsibizione(voce) {
  stato.storico.unshift({ ...voce, quando: Date.now() });
  stato.storico = stato.storico.slice(0, 60);
  salva();
}

export function storico() {
  return stato.storico;
}

/**
 * Classifica unica della serata.
 * I punti di ruota, catena e intesa sono migliaia, i voti del karaoke sono
 * decimi: sommarli grezzi farebbe sparire il karaoke. Il karaoke viene quindi
 * scalato a punti "da ruota" (1 stella = 100) cosi' i giochi pesano in modo
 * comparabile.
 */
export const SCALA_KARAOKE = 100;

export function classifica() {
  return [...stato.giocatori]
    .map((g) => ({
      ...g,
      totale: Math.round(
        g.puntiKaraoke * SCALA_KARAOKE + g.puntiRuota + g.puntiCatena + g.puntiIntesa
      ),
    }))
    .sort((a, b) => b.totale - a.totale);
}

export function azzeraPunti() {
  stato.giocatori.forEach((g) => {
    g.puntiKaraoke = 0;
    g.puntiRuota = 0;
    g.puntiCatena = 0;
    g.puntiIntesa = 0;
  });
  stato.storico = [];
  salva();
}

export function azzeraTutto() {
  stato = vuoto();
  salva();
}
