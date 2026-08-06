/**
 * Coda del karaoke.
 * Persistita in localStorage: se il browser va giu' a meta' serata la
 * scaletta non sparisce.
 */

const CHIAVE = 'serata-karaoke-coda-v1';

let stato = carica();
const ascoltatori = new Set();

function carica() {
  try {
    const d = JSON.parse(localStorage.getItem(CHIAVE) || 'null');
    if (d && Array.isArray(d.coda)) return { corrente: d.corrente || null, coda: d.coda };
  } catch {
    /* dati rovinati: si riparte pulito */
  }
  return { corrente: null, coda: [] };
}

function salva() {
  try {
    localStorage.setItem(CHIAVE, JSON.stringify(stato));
  } catch {
    /* quota piena: pazienza, la coda resta comunque in memoria */
  }
  ascoltatori.forEach((fn) => fn(stato));
}

export function osserva(fn) {
  ascoltatori.add(fn);
  fn(stato);
  return () => ascoltatori.delete(fn);
}

export const coda = () => stato.coda;
export const corrente = () => stato.corrente;

let contatore = 0;
const nuovoUid = () => `v${Date.now().toString(36)}${(contatore++).toString(36)}`;

export function aggiungi(video, cantante) {
  stato.coda.push({
    uid: nuovoUid(),
    id: video.id,
    titolo: video.titolo,
    canale: video.canale || '',
    durata: video.durata || '',
    thumb: video.thumb || `https://i.ytimg.com/vi/${video.id}/mqdefault.jpg`,
    cantanteId: cantante?.id || null,
    cantanteNome: cantante?.nome || null,
  });
  salva();
}

export function rimuovi(uid) {
  stato.coda = stato.coda.filter((v) => v.uid !== uid);
  salva();
}

export function sposta(uid, delta) {
  const i = stato.coda.findIndex((v) => v.uid === uid);
  const j = i + delta;
  if (i === -1 || j < 0 || j >= stato.coda.length) return;
  [stato.coda[i], stato.coda[j]] = [stato.coda[j], stato.coda[i]];
  salva();
}

export function cambiaCantante(uid, cantante) {
  const v = stato.coda.find((x) => x.uid === uid);
  if (!v) return;
  v.cantanteId = cantante?.id || null;
  v.cantanteNome = cantante?.nome || null;
  salva();
}

/** Toglie il primo della coda e lo rende il brano corrente. */
export function avanza() {
  stato.corrente = stato.coda.shift() || null;
  salva();
  return stato.corrente;
}

/** Porta un brano in cima e lo rende corrente subito. */
export function riproduciOra(uid) {
  const i = stato.coda.findIndex((v) => v.uid === uid);
  if (i === -1) return null;
  stato.corrente = stato.coda.splice(i, 1)[0];
  salva();
  return stato.corrente;
}

/** Rimette in cima alla coda il brano appena finito. */
export function ricanta() {
  if (!stato.corrente) return;
  stato.coda.unshift({ ...stato.corrente, uid: nuovoUid() });
  salva();
}

export function svuota() {
  stato = { corrente: null, coda: [] };
  salva();
}
