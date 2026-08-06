/**
 * Involucro attorno alla IFrame Player API di YouTube.
 *
 * Il caso che rompe davvero la serata non e' la riproduzione ma l'errore:
 * parecchi video (soprattutto quelli musicali ufficiali) hanno
 * l'incorporamento disabilitato e restituiscono 101/150. Qui vengono
 * intercettati e riportati a chi chiama, che decide se saltare.
 */

const CODICI_ERRORE = {
  2: 'Identificativo del video non valido.',
  5: 'Il lettore HTML5 non riesce a riprodurre questo video.',
  100: 'Video rimosso o privato.',
  101: 'Il proprietario ha disattivato la riproduzione fuori da YouTube.',
  150: 'Il proprietario ha disattivato la riproduzione fuori da YouTube.',
};

let apiPronta = null;

function caricaApi() {
  if (apiPronta) return apiPronta;
  apiPronta = new Promise((risolvi) => {
    if (window.YT && window.YT.Player) return risolvi(window.YT);
    window.onYouTubeIframeAPIReady = () => risolvi(window.YT);
    const s = document.createElement('script');
    s.src = 'https://www.youtube.com/iframe_api';
    document.head.append(s);
  });
  return apiPronta;
}

export class Lettore {
  constructor(idContenitore, { suFine, suErrore, suCambioStato } = {}) {
    this.suFine = suFine || (() => {});
    this.suErrore = suErrore || (() => {});
    this.suCambioStato = suCambioStato || (() => {});
    this.yt = null;
    this.pronto = caricaApi().then((YT) => {
      return new Promise((risolvi) => {
        this.yt = new YT.Player(idContenitore, {
          width: '100%',
          height: '100%',
          playerVars: {
            autoplay: 0,
            rel: 0, // niente video consigliati di altri canali a fine brano
            modestbranding: 1,
            playsinline: 1,
            iv_load_policy: 3, // via le annotazioni
            fs: 1,
          },
          events: {
            onReady: () => risolvi(this),
            onStateChange: (e) => {
              this.suCambioStato(e.data);
              if (e.data === YT.PlayerState.ENDED) this.suFine();
            },
            onError: (e) => {
              this.suErrore(
                e.data,
                CODICI_ERRORE[e.data] || `Errore sconosciuto (${e.data}).`
              );
            },
          },
        });
      });
    });
  }

  async carica(videoId) {
    await this.pronto;
    this.yt.loadVideoById(videoId);
  }

  async riproduci() {
    await this.pronto;
    this.yt.playVideo();
  }

  pausa() {
    this.yt?.pauseVideo();
  }

  ferma() {
    this.yt?.stopVideo();
  }

  inRiproduzione() {
    return this.yt?.getPlayerState?.() === 1;
  }

  alterna() {
    if (!this.yt) return;
    this.inRiproduzione() ? this.yt.pauseVideo() : this.yt.playVideo();
  }

  /** Sposta di `secondi` (positivi o negativi) rispetto al punto attuale. */
  sposta(secondi) {
    if (!this.yt?.getCurrentTime) return;
    this.yt.seekTo(Math.max(0, this.yt.getCurrentTime() + secondi), true);
  }

  ricomincia() {
    this.yt?.seekTo(0, true);
    this.yt?.playVideo();
  }

  volume(v) {
    this.yt?.setVolume?.(Math.max(0, Math.min(100, v)));
  }

  /** { corrente, totale } in secondi, per la barra di avanzamento. */
  tempi() {
    if (!this.yt?.getDuration) return { corrente: 0, totale: 0 };
    return {
      corrente: this.yt.getCurrentTime() || 0,
      totale: this.yt.getDuration() || 0,
    };
  }
}

export function mmss(secondi) {
  if (!Number.isFinite(secondi) || secondi < 0) return '0:00';
  const m = Math.floor(secondi / 60);
  const s = Math.floor(secondi % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}
