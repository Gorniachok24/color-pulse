import Phaser from 'phaser';
import './style.css';
import { BACKGROUND_CSS } from './core/palette';
import { computeCanvasSize } from './core/viewport';
import { GameScene } from './scenes/GameScene';
import { loadBalance, type FetchLike } from './config/loadBalance';

const parent = document.getElementById('game');
if (!parent) throw new Error('#game container missing');

installMobileGuards();

// Balance profile (public/config/<profile>.json) is loaded once, before the
// game exists, so the whole session — and every PLAY AGAIN — uses one
// immutable config. Failures fall back to bundled Classic (never blocks).
void boot(parent);

async function boot(parent: HTMLElement): Promise<void> {
  const loading = showLoading(parent);
  const balance = await loadBalance({
    profileParam: new URLSearchParams(window.location.search).get('profile'),
    baseUrl: import.meta.env.BASE_URL,
    fetchFn: window.fetch.bind(window) as FetchLike,
  });
  loading.remove();

  const initial = measure(parent);

  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent,
    backgroundColor: BACKGROUND_CSS,
    banner: false,
    disableContextMenu: true,
    scale: {
      // We size the backing store ourselves (CSS size × dpr) for crisp
      // Retina rendering; see src/core/viewport.ts and docs/TECH.md.
      mode: Phaser.Scale.NONE,
      width: initial.width,
      height: initial.height,
      zoom: initial.zoom,
      autoRound: false,
    },
    render: {
      antialias: true,
      powerPreference: 'high-performance',
    },
    input: {
      activePointers: 2,
    },
    // Phaser's sound system is unused; our Web Audio feedback manages its own
    // context (created only on a user gesture, as iOS requires).
    audio: {
      noAudio: true,
    },
    scene: [new GameScene(balance)],
  });

  let pending = 0;
  function scheduleResize(): void {
    cancelAnimationFrame(pending);
    pending = requestAnimationFrame(() => {
      if (!parent) return;
      const size = measure(parent);
      if (size.width === game.scale.width && size.height === game.scale.height) {
        game.scale.updateBounds();
        return;
      }
      game.scale.setZoom(size.zoom);
      game.scale.resize(size.width, size.height);
    });
  }

  window.addEventListener('resize', scheduleResize);
  window.addEventListener('orientationchange', scheduleResize);
  window.visualViewport?.addEventListener('resize', scheduleResize);
}

/** Minimal text shown only if loading the config takes longer than 250 ms. */
function showLoading(el: HTMLElement): { remove(): void } {
  const div = document.createElement('div');
  div.className = 'boot-loading';
  div.textContent = 'LOADING…';
  const t = window.setTimeout(() => el.appendChild(div), 250);
  return {
    remove() {
      window.clearTimeout(t);
      div.remove();
    },
  };
}

function measure(el: HTMLElement) {
  const rect = el.getBoundingClientRect();
  return computeCanvasSize(rect.width, rect.height, window.devicePixelRatio || 1);
}

/** Blocks page scroll, pinch-zoom and double-tap zoom in mobile Safari. */
function installMobileGuards(): void {
  const prevent = (e: Event) => e.preventDefault();
  // iOS ignores user-scalable=no; gesture* events are WebKit-only pinch events.
  document.addEventListener('gesturestart', prevent, { passive: false });
  document.addEventListener('gesturechange', prevent, { passive: false });
  document.addEventListener('touchmove', prevent, { passive: false });
  document.addEventListener('dblclick', prevent, { passive: false });
  document.addEventListener('contextmenu', prevent);
}
