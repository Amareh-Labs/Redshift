import Phaser from 'phaser';
import { DISPLAY_CONFIG, FONTS, SCENE_KEYS } from '@/config/GameConfig';
import { ArenaRenderer } from '@/graphics/ArenaRenderer';
import { getArena, getArmor, getFighter, getHeadgear, getWeapon } from '@/data/GameCatalog';
import { SkeletonRig } from '@/combat/SkeletonRig';
import { SaveManager } from '@/state/SaveManager';
import { SoundEngine } from '@/audio/SoundEngine';
import { NativeBridge } from '@/platform/NativeBridge';
import { createCurrencyHeader, createSamuraiButton } from '@/ui/UiHelpers';
import { showNamePromptOverlay } from '@/ui/NamePromptOverlay';
import { countClaimableQuests } from '@/data/QuestsCatalog';

export class MainMenuScene extends Phaser.Scene {
  private arenaRenderer?: ArenaRenderer;
  private leftRig?: SkeletonRig;
  private rightRig?: SkeletonRig;
  private elapsed = 0;

  constructor() {
    super({ key: SCENE_KEYS.MAIN_MENU });
  }

  public create(): void {
    const w = this.scale.width;
    const h = this.scale.height;
    const save = SaveManager.get();

    const arena = getArena('blood_moon_bridge');
    this.arenaRenderer = new ArenaRenderer(this, arena);
    this.cameras.main.centerOn(DISPLAY_CONFIG.STAGE_WORLD_WIDTH * 0.5, h * 0.5);

    // Dark cinematic gradient veil behind title & buttons
    const veil = this.add.graphics().setScrollFactor(0).setDepth(10);
    veil.fillStyle(0x050308, 0.35);
    veil.fillRect(0, 0, w, h);

    // Live silhouette duelists framed cleanly WIDE of the buttons!
    const centerX = DISPLAY_CONFIG.STAGE_WORLD_WIDTH * 0.5;
    this.leftRig = new SkeletonRig(this, 18);
    this.leftRig.resetCloth(centerX - 420, DISPLAY_CONFIG.ARENA_FLOOR_Y, 1);
    this.rightRig = new SkeletonRig(this, 18);
    this.rightRig.resetCloth(centerX + 420, DISPLAY_CONFIG.ARENA_FLOOR_Y, -1);

    // Top-left Audio & Haptics toggles
    const soundBtn = this.add
      .text(28, 22, save.soundEnabled ? 'SOUND: ON' : 'SOUND: OFF', {
        fontFamily: FONTS.UI,
        fontSize: '14px',
        color: '#f2ece1',
        backgroundColor: '#120a10',
        padding: { x: 12, y: 7 }
      })
      .setScrollFactor(0)
      .setDepth(50)
      .setInteractive({ useHandCursor: true });

    soundBtn.on('pointerdown', () => {
      SoundEngine.unlock();
      const next = SaveManager.toggleSound();
      soundBtn.setText(next ? 'SOUND: ON' : 'SOUND: OFF');
      SoundEngine.playUiClick();
    });

    const hapticBtn = this.add
      .text(154, 22, save.hapticsEnabled ? 'VIBRATE: ON' : 'VIBRATE: OFF', {
        fontFamily: FONTS.UI,
        fontSize: '14px',
        color: '#f2ece1',
        backgroundColor: '#120a10',
        padding: { x: 12, y: 7 }
      })
      .setScrollFactor(0)
      .setDepth(50)
      .setInteractive({ useHandCursor: true });

    hapticBtn.on('pointerdown', () => {
      SoundEngine.unlock();
      const next = SaveManager.toggleHaptics();
      NativeBridge.setHapticsEnabled(next);
      hapticBtn.setText(next ? 'VIBRATE: ON' : 'VIBRATE: OFF');
      SoundEngine.playUiClick();
    });

    const diffBtn = this.add
      .text(286, 22, `DIFF: ${save.difficulty.toUpperCase()}`, {
        fontFamily: FONTS.UI,
        fontSize: '14px',
        color:
          save.difficulty === 'nightmare'
            ? '#ff4d6d'
            : save.difficulty === 'easy'
              ? '#69f0ae'
              : '#ffd166',
        backgroundColor: '#120a10',
        padding: { x: 12, y: 7 }
      })
      .setScrollFactor(0)
      .setDepth(50)
      .setInteractive({ useHandCursor: true });

    diffBtn.on('pointerdown', () => {
      SoundEngine.unlock();
      const next = SaveManager.cycleDifficulty();
      diffBtn.setText(`DIFF: ${next.toUpperCase()}`);
      diffBtn.setColor(
        next === 'nightmare' ? '#ff4d6d' : next === 'easy' ? '#69f0ae' : '#ffd166'
      );
      SoundEngine.playUiClick();
    });

    createCurrencyHeader(this, save.gold, save.shadowOrbs, 0);

    // Main title
    const title = this.add
      .text(w * 0.5, 138, 'REDSHIFT', {
        fontFamily: FONTS.DISPLAY,
        fontSize: '82px',
        color: '#f2ece1',
        stroke: '#06070a',
        strokeThickness: 10
      })
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(40);

    const sub = this.add
      .text(w * 0.5, 210, 'BLADES OF THE BLOOD MOON', {
        fontFamily: FONTS.HEADING,
        fontSize: '20px',
        color: '#ff4d6d',
        letterSpacing: 7,
        stroke: '#06070a',
        strokeThickness: 5
      })
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(40);

    this.tweens.add({
      targets: [title, sub],
      y: '-=6',
      duration: 2400,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut'
    });

    // Menu CTA stack (scrollFactor: 0 passed directly so hitZones align 1:1!)
    const cleared = save.highestClearedStage;
    const claimable = countClaimableQuests(save);
    const btnX = w * 0.5;

    createSamuraiButton({
      scene: this,
      x: btnX,
      y: 298,
      width: 318,
      height: 64,
      label: 'CAMPAIGN',
      sublabel: `STAGE ${Math.min(20, cleared + 1)} / 20`,
      fillColor: 0x3b0c19,
      borderColor: 0xf2c86b,
      fontSize: 25,
      scrollFactor: 0,
      depth: 45,
      onClick: () => this.scene.start(SCENE_KEYS.CHAPTER_SELECT)
    });

    createSamuraiButton({
      scene: this,
      x: btnX - 118,
      y: 374,
      width: 218,
      height: 54,
      label: 'ENDLESS TOWER',
      sublabel: save.bestSurvivalWave > 0 ? `BEST: WAVE ${save.bestSurvivalWave}` : 'SURVIVAL',
      fillColor: 0x260d1e,
      borderColor: 0xff4d6d,
      fontSize: 16,
      scrollFactor: 0,
      depth: 45,
      onClick: () =>
        this.scene.start(SCENE_KEYS.DUEL, {
          mode: 'survival',
          survivalWave: 1
        })
    });

    createSamuraiButton({
      scene: this,
      x: btnX + 118,
      y: 374,
      width: 218,
      height: 54,
      label: 'QUICK DUEL',
      fillColor: 0x160c14,
      borderColor: 0xc91f37,
      fontSize: 18,
      scrollFactor: 0,
      depth: 45,
      onClick: () =>
        this.scene.start(SCENE_KEYS.DUEL, {
          mode: 'quick',
          arenaId: 'sakura_courtyard',
          enemyFighterId: 'crimson_shogun'
        })
    });

    createSamuraiButton({
      scene: this,
      x: btnX - 118,
      y: 444,
      width: 218,
      height: 50,
      label: 'ARMORY',
      sublabel: 'UPGRADE & STYLE',
      fillColor: 0x141016,
      borderColor: 0xe0b354,
      fontSize: 17,
      scrollFactor: 0,
      depth: 45,
      onClick: () => this.scene.start(SCENE_KEYS.ARMORY, { initialTab: 'weapons' })
    });

    createSamuraiButton({
      scene: this,
      x: btnX + 118,
      y: 444,
      width: 218,
      height: 50,
      label: 'QUESTS',
      sublabel: claimable > 0 ? `${claimable} READY TO CLAIM!` : 'REWARDS',
      fillColor: claimable > 0 ? 0x451225 : 0x141016,
      borderColor: claimable > 0 ? 0xffd166 : 0x9b5de5,
      fontSize: 17,
      scrollFactor: 0,
      depth: 45,
      onClick: () => this.scene.start(SCENE_KEYS.QUESTS)
    });

    createSamuraiButton({
      scene: this,
      x: btnX - 118,
      y: 510,
      width: 218,
      height: 46,
      label: '2P VERSUS',
      fillColor: 0x161224,
      borderColor: 0xc77dff,
      fontSize: 16,
      scrollFactor: 0,
      depth: 45,
      onClick: () =>
        this.scene.start(SCENE_KEYS.DUEL, {
          mode: 'versus',
          arenaId: 'blood_moon_bridge',
          enemyFighterId: 'crimson_shogun'
        })
    });

    createSamuraiButton({
      scene: this,
      x: btnX + 118,
      y: 510,
      width: 218,
      height: 46,
      label: 'TRAINING',
      fillColor: 0x10211e,
      borderColor: 0x72efdd,
      fontSize: 16,
      scrollFactor: 0,
      depth: 45,
      onClick: () =>
        this.scene.start(SCENE_KEYS.DUEL, {
          mode: 'training',
          arenaId: 'bamboo_dusk',
          enemyFighterId: 'takeda_iron'
        })
    });

    createSamuraiButton({
      scene: this,
      x: btnX - 118,
      y: 576,
      width: 218,
      height: 46,
      label: 'WI-FI / LAN',
      sublabel: '1V1 & 2V2 BOTS',
      fillColor: 0x0e2a2d,
      borderColor: 0x72efdd,
      fontSize: 15,
      scrollFactor: 0,
      depth: 45,
      onClick: () => this.scene.start(SCENE_KEYS.LAN_LOBBY)
    });

    createSamuraiButton({
      scene: this,
      x: btnX + 118,
      y: 576,
      width: 218,
      height: 46,
      label: 'STORY PROLOGUE',
      fillColor: 0x160f1a,
      borderColor: 0xe0b354,
      fontSize: 15,
      scrollFactor: 0,
      depth: 45,
      onClick: () => this.scene.start(SCENE_KEYS.STORY_INTRO, { slide: 0 })
    });

    this.add
      .text(w * 0.5, h - 24, 'MADE BY AMAREH LABS STUDIO  •  V1.1', {
        fontFamily: FONTS.UI,
        fontSize: '13px',
        color: '#e6c97a',
        letterSpacing: 3
      })
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(40);

    // Ask player's name on first visit and save it directly onto their character!
    if (!save.playerName) {
      showNamePromptOverlay('', (chosenName) => {
        SaveManager.setPlayerName(chosenName);
      });
    }

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.arenaRenderer?.destroy();
      this.leftRig?.graphics.destroy();
      this.leftRig?.trailGraphics.destroy();
      this.rightRig?.graphics.destroy();
      this.rightRig?.trailGraphics.destroy();
    });
  }

  public override update(_time: number, delta: number): void {
    const dt = Math.min(0.05, delta / 1000);
    this.elapsed += dt;
    this.arenaRenderer?.update(dt, this.elapsed);

    const save = SaveManager.get();
    const centerX = DISPLAY_CONFIG.STAGE_WORLD_WIDTH * 0.5;
    const playerFighter = getFighter(save.selectedFighterId);
    const enemyFighter = getFighter('crimson_shogun');

    this.leftRig?.updateAndDraw({
      x: centerX - 420,
      y: DISPLAY_CONFIG.ARENA_FLOOR_Y,
      vx: 0,
      facing: 1,
      state: 'IDLE',
      stateFrame: 0,
      moveProgress: 0,
      floorY: DISPLAY_CONFIG.ARENA_FLOOR_Y,
      timeSec: this.elapsed,
      dtSec: dt,
      rimColorHex: save.selectedAuraColor || '#ffd166',
      shadowOffsetX: 0,
      fighter: playerFighter,
      weapon: getWeapon(save.selectedWeaponId),
      headgear: getHeadgear(save.selectedHeadgearId),
      armor: getArmor(save.selectedArmorId),
      showTrail: false,
      isEnemy: false
    });

    this.rightRig?.updateAndDraw({
      x: centerX + 420,
      y: DISPLAY_CONFIG.ARENA_FLOOR_Y,
      vx: 0,
      facing: -1,
      state: 'IDLE',
      stateFrame: 0,
      moveProgress: 0,
      floorY: DISPLAY_CONFIG.ARENA_FLOOR_Y,
      timeSec: this.elapsed + 1.2,
      dtSec: dt,
      rimColorHex: '#ff4d6d',
      shadowOffsetX: 0,
      fighter: enemyFighter,
      weapon: getWeapon(enemyFighter.defaultWeapon),
      headgear: getHeadgear(enemyFighter.defaultHeadgear),
      armor: getArmor(enemyFighter.defaultArmor),
      showTrail: false,
      isEnemy: true
    });
  }
}
