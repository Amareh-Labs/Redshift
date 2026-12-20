import Phaser from 'phaser';
import { FONTS, SCENE_KEYS } from '@/config/GameConfig';
import { SaveManager } from '@/state/SaveManager';

export class PreloadScene extends Phaser.Scene {
  constructor() {
    super({ key: SCENE_KEYS.PRELOAD });
  }

  public create(): void {
    const w = this.scale.width;
    const h = this.scale.height;

    this.cameras.main.setBackgroundColor('#060408');
    this.cameras.main.fadeIn(400, 0, 0, 0);

    // Dramatic crimson pulse glow behind the real Shadow Ronin logo
    const glow = this.add.circle(w * 0.5, h * 0.36, 178, 0xc91f37, 0.22);
    this.tweens.add({
      targets: glow,
      scale: { from: 0.92, to: 1.12 },
      alpha: { from: 0.16, to: 0.3 },
      duration: 1200,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut'
    });

    if (this.textures.exists('game_logo')) {
      const logoR = 116;
      const maskGfx = this.make.graphics({ x: 0, y: 0 });
      maskGfx.fillStyle(0xffffff);
      maskGfx.fillCircle(w * 0.5, h * 0.34, logoR);
      const mask = maskGfx.createGeometryMask();

      const emblem = this.add
        .image(w * 0.5, h * 0.34, 'game_logo')
        .setDisplaySize(205, 205)
        .setAlpha(0)
        .setMask(mask);

      this.add
        .circle(w * 0.5, h * 0.34, logoR + 3, 0x000000, 0)
        .setStrokeStyle(4, 0xffd166, 0.9);

      this.tweens.add({
        targets: emblem,
        displayWidth: 250,
        displayHeight: 250,
        alpha: 1,
        duration: 500,
        ease: 'Back.easeOut'
      });
    }

    this.add
      .text(w * 0.5, h * 0.59, 'REDSHIFT', {
        fontFamily: FONTS.DISPLAY,
        fontSize: '64px',
        color: '#f2ece1',
        stroke: '#06070a',
        strokeThickness: 9
      })
      .setOrigin(0.5);

    this.add
      .text(w * 0.5, h * 0.67, 'BLADES OF THE ECLIPSE', {
        fontFamily: FONTS.HEADING,
        fontSize: '20px',
        color: '#ffd166',
        letterSpacing: 6
      })
      .setOrigin(0.5);

    const barW = 420;
    this.add.rectangle(w * 0.5, h * 0.77, barW, 10, 0x221721).setOrigin(0.5);
    const barFill = this.add
      .rectangle(w * 0.5 - barW * 0.5, h * 0.77, 16, 10, 0xd92140)
      .setOrigin(0, 0.5);

    this.add
      .text(w * 0.5, h * 0.83, 'LOADING ARENAS & BLADES...', {
        fontFamily: FONTS.UI,
        fontSize: '14px',
        color: '#c2b9c7',
        letterSpacing: 3
      })
      .setOrigin(0.5);

    this.tweens.add({
      targets: barFill,
      width: barW,
      duration: 1350,
      ease: 'Cubic.easeOut'
    });

    let moved = false;
    const proceed = (): void => {
      if (moved || !this.scene.isActive(SCENE_KEYS.PRELOAD)) return;
      moved = true;
      const targetScene = SaveManager.get().hasSeenStory
        ? SCENE_KEYS.MAIN_MENU
        : SCENE_KEYS.STORY_INTRO;
      let started = false;
      const startNext = (): void => {
        if (started) return;
        started = true;
        if (this.scene.isActive(SCENE_KEYS.PRELOAD)) {
          this.scene.start(targetScene, targetScene === SCENE_KEYS.STORY_INTRO ? { slide: 0 } : undefined);
        }
      };
      this.cameras.main.fadeOut(300, 0, 0, 0);
      this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, startNext);
      this.time.delayedCall(400, startNext);
    };

    if (typeof document !== 'undefined' && 'fonts' in document) {
      Promise.race([
        document.fonts.ready,
        new Promise((resolve) => window.setTimeout(resolve, 1200))
      ]).finally(() => {
        this.time.delayedCall(1250, proceed);
      });
    } else {
      this.time.delayedCall(1450, proceed);
    }
  }
}
