import Phaser from 'phaser';
import { COMBAT_TIMING, computeResponsiveGameSize } from '@/config/GameConfig';
import { BootScene } from '@/scenes/BootScene';
import { StudioSplashScene } from '@/scenes/StudioSplashScene';
import { PreloadScene } from '@/scenes/PreloadScene';
import { StoryIntroScene } from '@/scenes/StoryIntroScene';
import { MainMenuScene } from '@/scenes/MainMenuScene';
import { ChapterSelectScene } from '@/scenes/ChapterSelectScene';
import { ArmoryScene } from '@/scenes/ArmoryScene';
import { QuestsScene } from '@/scenes/QuestsScene';
import { LanLobbyScene } from '@/scenes/LanLobbyScene';
import { LanDuelScene } from '@/scenes/LanDuelScene';
import { DuelScene } from '@/scenes/DuelScene';
import { DuelHudScene } from '@/scenes/DuelHudScene';
import { ResultScene } from '@/scenes/ResultScene';

const initialSize = computeResponsiveGameSize(window.innerWidth, window.innerHeight);

const phaserConfig: Phaser.Types.Core.GameConfig = {
  type: Phaser.AUTO,
  parent: 'game-root',
  width: initialSize.width,
  height: initialSize.height,
  backgroundColor: '#06070a',
  antialias: true,
  roundPixels: false,
  powerPreference: 'high-performance',
  fps: {
    target: COMBAT_TIMING.TARGET_FPS,
    forceSetTimeOut: false,
    deltaHistory: 10
  },
  input: {
    activePointers: 4
  },
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH
  },
  scene: [
    BootScene,
    StudioSplashScene,
    PreloadScene,
    StoryIntroScene,
    MainMenuScene,
    ChapterSelectScene,
    ArmoryScene,
    QuestsScene,
    LanLobbyScene,
    LanDuelScene,
    DuelScene,
    DuelHudScene,
    ResultScene
  ]
};

const game = new Phaser.Game(phaserConfig);

// Prevent Android WebView WebGL context loss from permanently freezing the game
window.addEventListener(
  'webglcontextlost',
  (ev) => {
    ev.preventDefault();
  },
  false
);

window.addEventListener('error', (ev) => {
  console.warn('Redshift recovered error:', ev.message);
});

let resizeRafId: number | null = null;
window.addEventListener('resize', () => {
  if (resizeRafId !== null) {
    window.cancelAnimationFrame(resizeRafId);
  }
  resizeRafId = window.requestAnimationFrame(() => {
    const nextSize = computeResponsiveGameSize(window.innerWidth, window.innerHeight);
    if (
      game.scale.width !== nextSize.width ||
      game.scale.height !== nextSize.height
    ) {
      game.scale.setGameSize(nextSize.width, nextSize.height);
    }
    resizeRafId = null;
  });
});
