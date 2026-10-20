interface YouTubePlayer {
  playVideo(): void;
  stopVideo(): void;
  loadPlaylist(value: { playlist: string[]; index: number; startSeconds: number }): void;
  setLoop(value: boolean): void;
  setVolume(value: number): void;
}

interface YouTubeOptions {
  videoId: string;
  playerVars: Record<string, number | string>;
  events: {
    onReady(): void;
    onStateChange(event: { data: number }): void;
    onAutoplayBlocked(): void;
    onError(event: { data: number }): void;
  };
}

export function setupBackgroundMusic(container: HTMLElement, initialVolume: number, status: HTMLElement) {
  const scope = window as typeof window & {
    YT?: { Player: new (container: HTMLElement, options: YouTubeOptions) => YouTubePlayer };
    onYouTubeIframeAPIReady?: () => void;
  };
  let player: YouTubePlayer | undefined;
  let ready = false;
  let requested = false;
  let inGame = false;
  let welcomeEnded = false;
  let volume = initialVolume;

  function startGameTrack() {
    player!.stopVideo();
    player!.loadPlaylist({ playlist: ['LxZrXaBr9zs'], index: 0, startSeconds: 0 });
    player!.setLoop(true);
  }

  function createPlayer() {
    if (!scope.YT || player) return;
    player = new scope.YT.Player(container, {
      videoId: 'GBdGo3YgKdc',
      playerVars: {
        autoplay: 0, controls: 0, loop: 0,
        playsinline: 1, origin: window.location?.origin ?? '',
      },
      events: {
        onReady() {
          ready = true;
          player!.setVolume(Math.round(volume * 100));
          if (inGame) startGameTrack();
          else if (requested && !welcomeEnded) player!.playVideo();
        },
        onStateChange(event) {
          if (event.data === 0 && !inGame) welcomeEnded = true;
          if (event.data === 1) {
            status.textContent = inGame
              ? 'YouTube: reproduciendo el tema de Saw en bucle.'
              : 'YouTube: reproduciendo La Purga en la bienvenida.';
          }
        },
        onAutoplayBlocked() {
          status.textContent = 'Haz clic en la página para activar la música de YouTube.';
        },
        onError(event) {
          status.textContent = `YouTube no permite reproducir este audio (error ${event.data}).`;
        },
      },
    });
  }

  if (scope.YT) {
    createPlayer();
  } else {
    scope.onYouTubeIframeAPIReady = createPlayer;
    const script = document.createElement('script');
    script.src = 'https://www.youtube.com/iframe_api';
    script.async = true;
    script.onerror = () => { status.textContent = 'No se pudo conectar con YouTube. Comprueba la conexión o los bloqueadores.'; };
    document.head.append(script);
  }

  return {
    play() {
      requested = true;
      if (ready && (inGame || !welcomeEnded)) player!.playVideo();
    },
    startGame() {
      if (inGame) return;
      inGame = true;
      requested = true;
      status.textContent = 'Cargando la música de Saw…';
      if (ready) startGameTrack();
    },
    setVolume(value: number) {
      volume = Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0;
      if (ready) player!.setVolume(Math.round(volume * 100));
    },
  };
}
