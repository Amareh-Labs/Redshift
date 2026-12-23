import Phaser from 'phaser';

export const SCENE_KEYS = {
  BOOT: 'BootScene',
  STUDIO_SPLASH: 'StudioSplashScene',
  PRELOAD: 'PreloadScene',
  STORY_INTRO: 'StoryIntroScene',
  MAIN_MENU: 'MainMenuScene',
  CHAPTER_SELECT: 'ChapterSelectScene',
  ARMORY: 'ArmoryScene',
  QUESTS: 'QuestsScene',
  LAN_LOBBY: 'LanLobbyScene',
  LAN_DUEL: 'LanDuelScene',
  DUEL: 'DuelScene',
  DUEL_HUD: 'DuelHudScene',
  RESULT: 'ResultScene'
} as const;

export const DISPLAY_CONFIG = {
  LOGICAL_HEIGHT: 720,
  MIN_LOGICAL_WIDTH: 1280, // 16:9
  MAX_LOGICAL_WIDTH: 1680, // ~21:9
  ARENA_FLOOR_Y: 585,
  ARENA_PLAYABLE_WIDTH: 1440,
  STAGE_WORLD_WIDTH: 1920
} as const;

export const COMBAT_TIMING = {
  TARGET_FPS: 60,
  FIXED_DT_MS: 1000 / 60,
  MAX_FRAME_DELTA_MS: 50,
  FINISHER_HP_THRESHOLD: 0.15
} as const;

export const FONTS = {
  DISPLAY: '"Shojumaru", "Cinzel Decorative", Georgia, serif',
  HEADING: '"Cinzel Decorative", "Cinzel", Georgia, serif',
  UI: '"Cinzel", Georgia, serif'
} as const;

export function computeResponsiveGameSize(viewportWidth: number, viewportHeight: number): {
  width: number;
  height: number;
} {
  const safeHeight = Math.max(1, viewportHeight);
  const safeWidth = Math.max(1, viewportWidth);
  const aspect = safeWidth / safeHeight;
  const computedWidth = Math.round(DISPLAY_CONFIG.LOGICAL_HEIGHT * aspect);

  return {
    width: Phaser.Math.Clamp(
      computedWidth,
      DISPLAY_CONFIG.MIN_LOGICAL_WIDTH,
      DISPLAY_CONFIG.MAX_LOGICAL_WIDTH
    ),
    height: DISPLAY_CONFIG.LOGICAL_HEIGHT
  };
}
