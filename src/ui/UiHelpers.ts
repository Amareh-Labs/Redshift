import Phaser from 'phaser';
import { FONTS } from '@/config/GameConfig';
import { SoundEngine } from '@/audio/SoundEngine';

export interface ButtonOptions {
  scene: Phaser.Scene;
  x: number;
  y: number;
  width: number;
  height: number;
  label: string;
  sublabel?: string;
  fillColor?: number;
  borderColor?: number;
  textColor?: string;
  fontSize?: number;
  scrollFactor?: number;
  depth?: number;
  onClick: () => void;
}

/**
 * Reliable cross-platform Samurai button (Mouse + Android Touch).
 * IMPORTANT: Applies `scrollFactor` directly to BOTH the container AND the
 * interactive `hitZone` child — fixing Phaser 3's classic bug where calling
 * `.setScrollFactor(0)` only on a Container offsets child hit-testing!
 */
export function createSamuraiButton(opts: ButtonOptions): Phaser.GameObjects.Container {
  const {
    scene,
    x,
    y,
    width,
    height,
    label,
    sublabel,
    fillColor = 0x160a10,
    borderColor = 0xe0b354,
    textColor = '#f2ece1',
    fontSize = 22,
    scrollFactor = 1,
    depth,
    onClick
  } = opts;

  const container = scene.add.container(x, y);
  const bg = scene.add.graphics().setScrollFactor(scrollFactor);

  const drawBg = (fill: number, stroke: number, strokeAlpha: number, fillAlpha: number): void => {
    bg.clear();
    bg.fillStyle(fill, fillAlpha);
    bg.lineStyle(2.4, stroke, strokeAlpha);
    const slant = 12;
    bg.beginPath();
    bg.moveTo(-width * 0.5 + slant, -height * 0.5);
    bg.lineTo(width * 0.5, -height * 0.5);
    bg.lineTo(width * 0.5 - slant, height * 0.5);
    bg.lineTo(-width * 0.5, height * 0.5);
    bg.closePath();
    bg.fillPath();
    bg.strokePath();
  };

  drawBg(fillColor, borderColor, 0.92, 0.9);
  container.add(bg);

  const textY = sublabel ? -8 : 0;
  const labelText = scene.add
    .text(0, textY, label, {
      fontFamily: FONTS.HEADING,
      fontSize: `${fontSize}px`,
      color: textColor,
      stroke: '#06070a',
      strokeThickness: 4
    })
    .setOrigin(0.5)
    .setScrollFactor(scrollFactor);
  container.add(labelText);

  if (sublabel) {
    const sub = scene.add
      .text(0, 16, sublabel, {
        fontFamily: FONTS.UI,
        fontSize: '14px',
        color: '#ffd166',
        letterSpacing: 1
      })
      .setOrigin(0.5)
      .setScrollFactor(scrollFactor);
    container.add(sub);
  }

  // Interactive zone MUST receive the exact same scrollFactor as its parent container!
  const hitZone = scene.add
    .zone(0, 0, width, height)
    .setScrollFactor(scrollFactor)
    .setInteractive({ useHandCursor: true });
  container.add(hitZone);

  let isPressed = false;

  hitZone.on('pointerdown', () => {
    isPressed = true;
    SoundEngine.unlock();
    SoundEngine.playUiClick();
    container.setScale(0.95);
    drawBg(0x3a101d, 0xffd166, 1, 0.98);
  });

  hitZone.on('pointerup', () => {
    const fire = isPressed;
    isPressed = false;
    container.setScale(1);
    drawBg(fillColor, borderColor, 0.92, 0.9);
    if (fire) {
      // Defer callback by 1 tick so scenes can safely destroy/restart UI without mid-dispatch hangs!
      scene.time.delayedCall(0, () => {
        if (scene.sys && scene.sys.isActive()) {
          onClick();
        }
      });
    }
  });

  hitZone.on('pointerout', () => {
    isPressed = false;
    container.setScale(1);
    drawBg(fillColor, borderColor, 0.92, 0.9);
  });

  hitZone.on('pointerover', () => {
    drawBg(0x281018, 0xffd166, 1, 0.96);
  });

  container.setScrollFactor(scrollFactor);
  if (depth !== undefined) {
    container.setDepth(depth);
  }

  return container;
}

export function createCurrencyHeader(
  scene: Phaser.Scene,
  gold: number,
  orbs: number,
  scrollFactor = 1
): Phaser.GameObjects.Container {
  const c = scene.add.container(scene.scale.width - 28, 32).setDepth(50);

  const bg = scene.add.graphics().setScrollFactor(scrollFactor);
  bg.fillStyle(0x0b070c, 0.82);
  bg.lineStyle(1.8, 0xe0b354, 0.65);
  bg.fillRoundedRect(-260, -20, 260, 40, 8);
  bg.strokeRoundedRect(-260, -20, 260, 40, 8);
  c.add(bg);

  const goldText = scene.add
    .text(-195, 0, `GOLD  ${gold.toLocaleString()}`, {
      fontFamily: FONTS.UI,
      fontSize: '17px',
      color: '#ffd166',
      fontStyle: 'bold'
    })
    .setOrigin(0.5)
    .setScrollFactor(scrollFactor);

  const orbText = scene.add
    .text(-64, 0, `ORBS  ${orbs}`, {
      fontFamily: FONTS.UI,
      fontSize: '17px',
      color: '#d7a8ff',
      fontStyle: 'bold'
    })
    .setOrigin(0.5)
    .setScrollFactor(scrollFactor);

  c.add([goldText, orbText]);
  c.setScrollFactor(scrollFactor);
  return c;
}
