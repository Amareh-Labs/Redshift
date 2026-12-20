import Phaser from 'phaser';
import { FONTS, SCENE_KEYS } from '@/config/GameConfig';
import { SoundEngine } from '@/audio/SoundEngine';

export class StudioSplashScene extends Phaser.Scene {
  private transitioned = false;

  constructor() {
    super({ key: SCENE_KEYS.STUDIO_SPLASH });
  }

  public preload(): void {
    this.load.image('amareh_logo', './assets/amareh-logo-mark.png');
    this.load.image('game_logo', './assets/game-logo.png');
  }

  public create(): void {
    const w = this.scale.width;
    const h = this.scale.height;

    this.cameras.main.setBackgroundColor('#070609');
    this.cameras.main.fadeIn(420, 0, 0, 0);

    // Subtle warm gold studio aura matching Amareh Labs brand (#ffd21f)
    const outerGlow = this.add.circle(w * 0.5, h * 0.42, 230, 0xffd21f, 0.08);
    this.tweens.add({
      targets: outerGlow,
      scale: { from: 0.92, to: 1.12 },
      alpha: { from: 0.06, to: 0.14 },
      duration: 1400,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut'
    });

    // Iconic Amareh Labs gold circular emblem backing (black mark shines brightly on #ffd21f!)
    const badge = this.add
      .circle(w * 0.5, h * 0.41, 108, 0xffd21f, 1)
      .setStrokeStyle(4, 0xfff0a3, 0.92)
      .setScale(0.7)
      .setAlpha(0);

    if (this.textures.exists('amareh_logo')) {
      const logo = this.add
        .image(w * 0.5, h * 0.41, 'amareh_logo')
        .setDisplaySize(102, 102)
        .setAlpha(0);
      this.tweens.add({
        targets: logo,
        displayWidth: 146,
        displayHeight: 146,
        alpha: 1,
        duration: 580,
        ease: 'Back.easeOut'
      });
    }

    const madeBy = this.add
      .text(w * 0.5, h * 0.63, 'MADE BY', {
        fontFamily: FONTS.UI,
        fontSize: '18px',
        color: '#d9c58c',
        letterSpacing: 8
      })
      .setOrigin(0.5)
      .setAlpha(0);

    const studioName = this.add
      .text(w * 0.5, h * 0.70, 'AMAREH LABS STUDIO', {
        fontFamily: FONTS.HEADING,
        fontSize: '42px',
        color: '#ffd21f',
        stroke: '#06070a',
        strokeThickness: 6
      })
      .setOrigin(0.5)
      .setAlpha(0);

    const sub = this.add
      .text(w * 0.5, h * 0.77, 'SOFTWARE & AUTOMATION STUDIO', {
        fontFamily: FONTS.UI,
        fontSize: '15px',
        color: '#b8b2a6',
        letterSpacing: 5
      })
      .setOrigin(0.5)
      .setAlpha(0);

    // Smooth cinematic reveal
    this.tweens.add({
      targets: badge,
      scale: 1,
      alpha: 1,
      duration: 580,
      ease: 'Back.easeOut'
    });
    this.tweens.add({
      targets: [madeBy, studioName, sub],
      alpha: 1,
      y: '-=8',
      delay: 260,
      duration: 520,
      ease: 'Cubic.easeOut'
    });

    // Tap anywhere to skip forward immediately
    this.input.once('pointerdown', () => {
      SoundEngine.unlock();
      this.goNext();
    });

    // Auto-transition to Game Loading Screen
    this.time.delayedCall(2500, () => this.goNext());
  }

  private goNext(): void {
    if (this.transitioned) return;
    this.transitioned = true;
    let moved = false;
    const finish = (): void => {
      if (moved) return;
      moved = true;
      if (this.scene.isActive(SCENE_KEYS.STUDIO_SPLASH)) {
        this.scene.start(SCENE_KEYS.PRELOAD);
      }
    };
    this.cameras.main.fadeOut(320, 4, 2, 6);
    this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, finish);
    // Safety fallback so WebView never stalls on fadeOut!
    this.time.delayedCall(420, finish);
  }
}
