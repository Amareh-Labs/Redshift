import Phaser from 'phaser';
import { FONTS, SCENE_KEYS } from '@/config/GameConfig';
import type { GameMode, InputState } from '@/types/GameTypes';
import { SaveManager } from '@/state/SaveManager';
import { SoundEngine } from '@/audio/SoundEngine';
import { createSamuraiButton } from '@/ui/UiHelpers';

export interface HudSnapshot {
  playerName: string;
  enemyName: string;
  stageLabel: string;
  playerHpRatio: number;
  enemyHpRatio: number;
  playerEnergyRatio: number;
  enemyEnergyRatio: number;
  playerBlades: number;
  maxBlades: number;
  playerRoundWins: number;
  enemyRoundWins: number;
  roundNumber: number;
  timeRemaining: number;
  comboCount: number;
  finisherReady: boolean;
  specialReady: boolean;
}

export class DuelHudScene extends Phaser.Scene {
  private playerHpTrail = 1;
  private enemyHpTrail = 1;

  private pBarGfx?: Phaser.GameObjects.Graphics;
  private eBarGfx?: Phaser.GameObjects.Graphics;
  private pNameText?: Phaser.GameObjects.Text;
  private eNameText?: Phaser.GameObjects.Text;
  private stageText?: Phaser.GameObjects.Text;
  private timerText?: Phaser.GameObjects.Text;
  private comboText?: Phaser.GameObjects.Text;
  private bladeAmmoText?: Phaser.GameObjects.Text;
  private pRoundsText?: Phaser.GameObjects.Text;
  private eRoundsText?: Phaser.GameObjects.Text;
  private finisherBanner?: Phaser.GameObjects.Text;
  private centerBanner?: Phaser.GameObjects.Text;

  // Virtual joystick state
  private joyPointerId: number | null = null;
  private joyBaseX = 148;
  private joyBaseY = 568;
  private joyMaxR = 66;
  private joyVecX = 0;
  private joyVecY = 0;
  private joyJumpLatched = false;
  private joyBase?: Phaser.GameObjects.Arc;
  private joyKnob?: Phaser.GameObjects.Arc;

  // Arena swipe-up jump tracking (drag mouse / finger up anywhere outside buttons)
  private swipePointerId: number | null = null;
  private swipeStartY = 0;

  // Action button states
  private pendingSlash = false;
  private pendingKick = false;
  private pendingJump = false;
  private pendingRoll = false;
  private pendingThrow = false;
  private pendingSpecial = false;
  private pendingFinisher = false;
  private blockHeld = false;
  private blockJustPressed = false;
  private blockPointerIds = new Set<number>();

  private specialBtnBg?: Phaser.GameObjects.Arc;
  private throwBtnBg?: Phaser.GameObjects.Arc;
  private finisherBtn?: Phaser.GameObjects.Container;
  private pauseOverlay?: Phaser.GameObjects.Container;
  private paused = false;

  // Keyboard fallback
  private keys?: {
    a: Phaser.Input.Keyboard.Key;
    d: Phaser.Input.Keyboard.Key;
    w: Phaser.Input.Keyboard.Key;
    s: Phaser.Input.Keyboard.Key;
    left: Phaser.Input.Keyboard.Key;
    right: Phaser.Input.Keyboard.Key;
    up: Phaser.Input.Keyboard.Key;
    down: Phaser.Input.Keyboard.Key;
    j: Phaser.Input.Keyboard.Key;
    k: Phaser.Input.Keyboard.Key;
    l: Phaser.Input.Keyboard.Key;
    u: Phaser.Input.Keyboard.Key;
    e: Phaser.Input.Keyboard.Key;
    f: Phaser.Input.Keyboard.Key;
    space: Phaser.Input.Keyboard.Key;
    shift: Phaser.Input.Keyboard.Key;
  };

  private onPauseToggle?: (paused: boolean) => void;
  private onRestart?: () => void;
  private onQuit?: () => void;
  private onDummyToggle?: () => boolean;
  private gameMode: GameMode = 'quick';
  private initialBanner?: { text: string; color: string; durationMs: number };

  private p2Keys?: {
    left: Phaser.Input.Keyboard.Key;
    right: Phaser.Input.Keyboard.Key;
    up: Phaser.Input.Keyboard.Key;
    down: Phaser.Input.Keyboard.Key;
    slash: Phaser.Input.Keyboard.Key;
    kick: Phaser.Input.Keyboard.Key;
    block: Phaser.Input.Keyboard.Key;
    kunai: Phaser.Input.Keyboard.Key;
    special: Phaser.Input.Keyboard.Key;
    roll: Phaser.Input.Keyboard.Key;
  };

  constructor() {
    super({ key: SCENE_KEYS.DUEL_HUD });
  }

  public init(data: {
    mode?: GameMode;
    onPauseToggle?: (paused: boolean) => void;
    onRestart?: () => void;
    onQuit?: () => void;
    onDummyToggle?: () => boolean;
    initialBanner?: { text: string; color: string; durationMs: number };
  }): void {
    this.gameMode = data.mode ?? 'quick';
    this.onPauseToggle = data.onPauseToggle;
    this.onRestart = data.onRestart;
    this.onQuit = data.onQuit;
    this.onDummyToggle = data.onDummyToggle;
    this.initialBanner = data.initialBanner;
    this.paused = false;
    this.playerHpTrail = 1;
    this.enemyHpTrail = 1;
    this.joyPointerId = null;
    this.swipePointerId = null;
    this.joyVecX = 0;
    this.joyVecY = 0;
    this.joyJumpLatched = false;
    this.blockHeld = false;
    this.blockJustPressed = false;
    this.blockPointerIds.clear();
    this.clearUiRefs();
  }

  private clearUiRefs(): void {
    this.pBarGfx = undefined;
    this.eBarGfx = undefined;
    this.pNameText = undefined;
    this.eNameText = undefined;
    this.stageText = undefined;
    this.timerText = undefined;
    this.comboText = undefined;
    this.bladeAmmoText = undefined;
    this.pRoundsText = undefined;
    this.eRoundsText = undefined;
    this.finisherBanner = undefined;
    this.centerBanner = undefined;
    this.joyBase = undefined;
    this.joyKnob = undefined;
    this.specialBtnBg = undefined;
    this.throwBtnBg = undefined;
    this.finisherBtn = undefined;
    this.pauseOverlay = undefined;
  }

  public create(): void {
    const w = this.scale.width;
    const h = this.scale.height;

    this.pBarGfx = this.add.graphics();
    this.eBarGfx = this.add.graphics();

    this.pNameText = this.add
      .text(36, 14, 'RONIN', {
        fontFamily: FONTS.HEADING,
        fontSize: '23px',
        color: '#f2ece1',
        stroke: '#06070a',
        strokeThickness: 5
      })
      .setOrigin(0, 0);

    this.eNameText = this.add
      .text(w - 36, 14, 'FOE', {
        fontFamily: FONTS.HEADING,
        fontSize: '23px',
        color: '#ff6b81',
        stroke: '#06070a',
        strokeThickness: 5
      })
      .setOrigin(1, 0);

    this.stageText = this.add
      .text(w * 0.5, 14, '', {
        fontFamily: FONTS.UI,
        fontSize: '15px',
        color: '#f2c86b',
        letterSpacing: 2,
        stroke: '#06070a',
        strokeThickness: 3
      })
      .setOrigin(0.5, 0);

    this.timerText = this.add
      .text(w * 0.5, 62, '99', {
        fontFamily: FONTS.DISPLAY,
        fontSize: '44px',
        color: '#f2ece1',
        stroke: '#06070a',
        strokeThickness: 7
      })
      .setOrigin(0.5);

    this.comboText = this.add
      .text(44, 166, '', {
        fontFamily: FONTS.DISPLAY,
        fontSize: '40px',
        color: '#ffd166',
        stroke: '#06070a',
        strokeThickness: 7
      })
      .setOrigin(0, 0.5);

    this.bladeAmmoText = this.add
      .text(36, 102, '◆ ◆ ◆', {
        fontFamily: FONTS.UI,
        fontSize: '19px',
        color: '#72efdd',
        stroke: '#06070a',
        strokeThickness: 4
      })
      .setOrigin(0, 0);

    // Best-of-3 Round Win Seals (first to 2 wins!)
    this.pRoundsText = this.add
      .text(124, 102, '○ ○', {
        fontFamily: FONTS.UI,
        fontSize: '21px',
        color: '#ffd166',
        stroke: '#06070a',
        strokeThickness: 4
      })
      .setOrigin(0, 0);

    this.eRoundsText = this.add
      .text(w - 36, 102, '○ ○', {
        fontFamily: FONTS.UI,
        fontSize: '21px',
        color: '#ff4d6d',
        stroke: '#06070a',
        strokeThickness: 4
      })
      .setOrigin(1, 0);

    this.finisherBanner = this.add
      .text(w * 0.5, 160, 'FINISHER READY', {
        fontFamily: FONTS.DISPLAY,
        fontSize: '42px',
        color: '#ff2e4c',
        stroke: '#06070a',
        strokeThickness: 8
      })
      .setOrigin(0.5)
      .setVisible(false);

    this.tweens.add({
      targets: this.finisherBanner,
      scale: { from: 0.94, to: 1.09 },
      alpha: { from: 0.78, to: 1 },
      duration: 360,
      yoyo: true,
      repeat: -1
    });

    this.centerBanner = this.add
      .text(w * 0.5, h * 0.35, '', {
        fontFamily: FONTS.DISPLAY,
        fontSize: '78px',
        color: '#ffd166',
        stroke: '#06070a',
        strokeThickness: 12
      })
      .setOrigin(0.5)
      .setAlpha(0);

    const pauseBtn = this.add
      .text(w * 0.5, 112, 'II', {
        fontFamily: FONTS.HEADING,
        fontSize: '19px',
        color: '#f2ece1',
        backgroundColor: '#1a0e18',
        padding: { x: 14, y: 5 }
      })
      .setOrigin(0.5)
      .setAlpha(0.86)
      .setInteractive({ useHandCursor: true });

    pauseBtn.on('pointerdown', () => {
      SoundEngine.unlock();
      SoundEngine.playUiClick();
      this.togglePause();
    });

    if (this.gameMode !== 'versus') {
      this.buildTouchControls(w, h);
    } else {
      // Clean arena in 2P local keyboard Versus (no floating touch cluster)
      this.finisherBtn = createSamuraiButton({
        scene: this,
        x: w * 0.5,
        y: h - 106,
        width: 280,
        height: 68,
        label: 'FINISHER',
        sublabel: 'EXECUTE NOW',
        fillColor: 0x9e0f27,
        borderColor: 0xffd166,
        textColor: '#fff5e6',
        fontSize: 27,
        onClick: () => {
          this.pendingFinisher = true;
        }
      }).setVisible(false);
    }
    this.setupKeyboard();

    // Training Dojo move list + dummy toggle overlay
    if (this.gameMode === 'training') {
      this.add
        .text(
          36,
          140,
          'MOVES: ↑+SLASH RISER • →+SLASH THRUST • ←+SLASH CLEAVE • ↓+SLASH REAP\n→+KICK SPIN • ↓+KICK SWEEP • E KUNAI • U SPECIAL',
          {
            fontFamily: FONTS.UI,
            fontSize: '12px',
            color: '#c9f2e8',
            backgroundColor: '#0c1c19',
            padding: { x: 10, y: 6 }
          }
        )
        .setDepth(50);

      const dummyBtn = this.add
        .text(w - 36, 146, 'DUMMY: SPAR', {
          fontFamily: FONTS.HEADING,
          fontSize: '13px',
          color: '#ffd166',
          backgroundColor: '#1f1629',
          padding: { x: 12, y: 6 }
        })
        .setOrigin(1, 0)
        .setDepth(50)
        .setInteractive({ useHandCursor: true });

      dummyBtn.on('pointerdown', () => {
        SoundEngine.unlock();
        SoundEngine.playUiClick();
        const isSpar = this.onDummyToggle?.() ?? true;
        dummyBtn.setText(isSpar ? 'DUMMY: SPAR' : 'DUMMY: IDLE');
      });
    }

    // Local 2P Versus keyboard legend
    if (this.gameMode === 'versus') {
      this.add
        .text(
          w * 0.5,
          h - 22,
          'P1: WASD + J(Slash) K(Kick) L(Block) E(Kunai) U(Art)    |    P2: Arrows + I(Slash) O(Kick) P(Block) ; (Kunai) \' (Art)',
          {
            fontFamily: FONTS.UI,
            fontSize: '12px',
            color: '#f2e8d5',
            backgroundColor: '#120b14',
            padding: { x: 12, y: 5 }
          }
        )
        .setOrigin(0.5)
        .setDepth(50);
    }

    if (this.initialBanner) {
      const b = this.initialBanner;
      this.initialBanner = undefined;
      this.showBanner(b.text, b.color, b.durationMs);
    }

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.tweens.killAll();
      this.time.removeAllEvents();
      this.input.off('pointerdown', this.handlePointerDown, this);
      this.input.off('pointermove', this.handlePointerMove, this);
      this.input.off('pointerup', this.handlePointerUp, this);
      this.input.off('pointerupoutside', this.handlePointerUp, this);
      this.clearUiRefs();
    });
  }

  private buildTouchControls(w: number, h: number): void {
    // Left-side virtual joystick (drag UP to jump too!)
    this.joyBaseX = 142;
    this.joyBaseY = h - 134;
    this.joyBase = this.add
      .circle(this.joyBaseX, this.joyBaseY, this.joyMaxR, 0x0b080e, 0.42)
      .setStrokeStyle(3, 0xf2c86b, 0.65);
    this.joyKnob = this.add
      .circle(this.joyBaseX, this.joyBaseY, 28, 0xf2ece1, 0.55)
      .setStrokeStyle(2.5, 0xffd166, 0.92);

    this.input.on('pointerdown', this.handlePointerDown, this);
    this.input.on('pointermove', this.handlePointerMove, this);
    this.input.on('pointerup', this.handlePointerUp, this);
    this.input.on('pointerupoutside', this.handlePointerUp, this);

    // Apply player's custom Button Size preference!
    const btnScaleSetting = SaveManager.get().buttonScale;
    const bs = btnScaleSetting === 'small' ? 0.84 : btnScaleSetting === 'large' ? 1.14 : 1.0;

    // Right-side tactile action buttons — LARGE thumb-friendly targets with WIDE spacing!
    const rx = w - Math.round(92 * bs);
    const ry = h - Math.round(98 * bs);

    // Primary Slash (big ergonomic thumb anchor)
    this.createActionButton(rx, ry, Math.round(54 * bs), 'SLASH', 0x6b1126, 0xff5d78, () => {
      this.pendingSlash = true;
    });

    // Kick (clear gap left-down from Slash)
    this.createActionButton(rx - Math.round(132 * bs), ry + Math.round(18 * bs), Math.round(44 * bs), 'KICK', 0x2b121c, 0xf2c86b, () => {
      this.pendingKick = true;
    });

    // Jump (clear gap straight above Slash)
    this.createActionButton(rx + 2, ry - Math.round(128 * bs), Math.round(42 * bs), 'JUMP', 0x161d2e, 0x90e0ef, () => {
      this.pendingJump = true;
    });

    // Roll / Evade (wide diagonal gap between Kick/Block and Jump)
    this.createActionButton(rx - Math.round(126 * bs), ry - Math.round(98 * bs), Math.round(40 * bs), 'ROLL', 0x152424, 0x72efdd, () => {
      this.pendingRoll = true;
    });

    // Throwing Blade (Kunai / Shuriken — crisp roomy spot above Jump)
    this.throwBtnBg = this.add
      .circle(rx + 2, ry - Math.round(236 * bs), Math.round(38 * bs), 0x142b29, 0.62)
      .setStrokeStyle(2.8, 0x72efdd, 0.9)
      .setInteractive({ useHandCursor: true });
    this.add
      .text(rx + 2, ry - Math.round(236 * bs), 'KUNAI', {
        fontFamily: FONTS.HEADING,
        fontSize: `${Math.round(13 * bs)}px`,
        color: '#e8fffb',
        stroke: '#06070a',
        strokeThickness: 3
      })
      .setOrigin(0.5);
    this.throwBtnBg.on('pointerdown', () => {
      SoundEngine.unlock();
      this.pendingThrow = true;
      this.throwBtnBg?.setScale(0.88);
    });
    const resetThrow = (): void => {
      this.throwBtnBg?.setScale(1);
    };
    this.throwBtnBg.on('pointerup', resetThrow);
    this.throwBtnBg.on('pointerout', resetThrow);

    // Block / Parry (holdable — roomy left anchor beside Kick)
    const blockBtn = this.add
      .circle(rx - Math.round(248 * bs), ry + Math.round(8 * bs), Math.round(44 * bs), 0x14182b, 0.62)
      .setStrokeStyle(2.8, 0xf2c86b, 0.88)
      .setInteractive({ useHandCursor: true });
    this.add
      .text(rx - Math.round(248 * bs), ry + Math.round(8 * bs), 'BLOCK', {
        fontFamily: FONTS.HEADING,
        fontSize: `${Math.round(14 * bs)}px`,
        color: '#f2ece1',
        stroke: '#06070a',
        strokeThickness: 3
      })
      .setOrigin(0.5);

    blockBtn.on('pointerdown', (ptr: Phaser.Input.Pointer) => {
      SoundEngine.unlock();
      if (!this.blockHeld) this.blockJustPressed = true;
      this.blockPointerIds.add(ptr.id);
      this.blockHeld = true;
      blockBtn.setFillStyle(0x2a3154, 0.92);
    });
    const releaseBlock = (ptr: Phaser.Input.Pointer): void => {
      this.blockPointerIds.delete(ptr.id);
      if (this.blockPointerIds.size === 0) {
        this.blockHeld = false;
        blockBtn.setFillStyle(0x14182b, 0.62);
      }
    };
    blockBtn.on('pointerup', releaseBlock);
    blockBtn.on('pointerout', releaseBlock);

    // Special Art button (roomy slot above Block)
    this.specialBtnBg = this.add
      .circle(rx - Math.round(246 * bs), ry - Math.round(110 * bs), Math.round(41 * bs), 0x2a1440, 0.62)
      .setStrokeStyle(2.8, 0xc77dff, 0.84)
      .setInteractive({ useHandCursor: true });
    this.add
      .text(rx - Math.round(246 * bs), ry - Math.round(110 * bs), 'ART', {
        fontFamily: FONTS.HEADING,
        fontSize: `${Math.round(16 * bs)}px`,
        color: '#f7ecff',
        stroke: '#06070a',
        strokeThickness: 3
      })
      .setOrigin(0.5);
    this.specialBtnBg.on('pointerdown', () => {
      SoundEngine.unlock();
      this.pendingSpecial = true;
    });

    // Contextual FINISHER button (big & pulsing when opponent < 15% HP)
    this.finisherBtn = createSamuraiButton({
      scene: this,
      x: w * 0.5,
      y: h - 106,
      width: 280,
      height: 68,
      label: 'FINISHER',
      sublabel: 'EXECUTE NOW',
      fillColor: 0x9e0f27,
      borderColor: 0xffd166,
      textColor: '#fff5e6',
      fontSize: 27,
      onClick: () => {
        this.pendingFinisher = true;
      }
    }).setVisible(false);
  }

  private createActionButton(
    x: number,
    y: number,
    radius: number,
    label: string,
    fill: number,
    stroke: number,
    onPress: () => void
  ): void {
    const circle = this.add
      .circle(x, y, radius, fill, 0.72)
      .setStrokeStyle(3, stroke, 0.92)
      .setInteractive({ useHandCursor: true });
    this.add
      .text(x, y, label, {
        fontFamily: FONTS.HEADING,
        fontSize: radius > 48 ? '19px' : '14px',
        color: '#f2ece1',
        stroke: '#06070a',
        strokeThickness: 4
      })
      .setOrigin(0.5);

    circle.on('pointerdown', () => {
      SoundEngine.unlock();
      circle.setScale(0.9);
      circle.setAlpha(0.98);
      onPress();
    });
    const reset = (): void => {
      circle.setScale(1);
      circle.setAlpha(0.72);
    };
    circle.on('pointerup', reset);
    circle.on('pointerout', reset);
  }

  private handlePointerDown(pointer: Phaser.Input.Pointer): void {
    SoundEngine.unlock();
    if (this.paused) return;
    if (pointer.x < this.scale.width * 0.42 && this.joyPointerId === null) {
      this.joyPointerId = pointer.id;
      this.updateJoystick(pointer.x, pointer.y);
    } else if (
      pointer.x >= this.scale.width * 0.42 &&
      pointer.x < this.scale.width * 0.68 &&
      this.swipePointerId === null
    ) {
      // Arena drag/swipe UP triggers jump!
      this.swipePointerId = pointer.id;
      this.swipeStartY = pointer.y;
    }
  }

  private handlePointerMove(pointer: Phaser.Input.Pointer): void {
    if (pointer.id === this.joyPointerId) {
      this.updateJoystick(pointer.x, pointer.y);
    } else if (pointer.id === this.swipePointerId) {
      if (this.swipeStartY - pointer.y > 46) {
        this.pendingJump = true;
        this.swipePointerId = null;
      }
    }
  }

  private handlePointerUp(pointer: Phaser.Input.Pointer): void {
    if (pointer.id === this.joyPointerId) {
      this.joyPointerId = null;
      this.joyVecX = 0;
      this.joyVecY = 0;
      this.joyJumpLatched = false;
      this.joyKnob?.setPosition(this.joyBaseX, this.joyBaseY);
    }
    if (pointer.id === this.swipePointerId) {
      this.swipePointerId = null;
    }
  }

  private updateJoystick(px: number, py: number): void {
    const dx = px - this.joyBaseX;
    const dy = py - this.joyBaseY;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(this.joyMaxR, dist);
    const nx = dist > 0.01 ? dx / dist : 0;
    const ny = dist > 0.01 ? dy / dist : 0;
    this.joyVecX = (nx * clamped) / this.joyMaxR;
    this.joyVecY = (ny * clamped) / this.joyMaxR;
    this.joyKnob?.setPosition(this.joyBaseX + nx * clamped, this.joyBaseY + ny * clamped);

    // Dragging joystick UP triggers Jump cleanly (latched until released)
    if (this.joyVecY < -0.58 && !this.joyJumpLatched) {
      this.pendingJump = true;
      this.joyJumpLatched = true;
    } else if (this.joyVecY > -0.35) {
      this.joyJumpLatched = false;
    }

    void this.joyBase;
  }

  private setupKeyboard(): void {
    if (!this.input.keyboard) return;
    this.keys = {
      a: this.input.keyboard.addKey('A'),
      d: this.input.keyboard.addKey('D'),
      w: this.input.keyboard.addKey('W'),
      s: this.input.keyboard.addKey('S'),
      left: this.input.keyboard.addKey('LEFT'),
      right: this.input.keyboard.addKey('RIGHT'),
      up: this.input.keyboard.addKey('UP'),
      down: this.input.keyboard.addKey('DOWN'),
      j: this.input.keyboard.addKey('J'),
      k: this.input.keyboard.addKey('K'),
      l: this.input.keyboard.addKey('L'),
      u: this.input.keyboard.addKey('U'),
      e: this.input.keyboard.addKey('E'),
      f: this.input.keyboard.addKey('F'),
      space: this.input.keyboard.addKey('SPACE'),
      shift: this.input.keyboard.addKey('SHIFT')
    };
    this.p2Keys = {
      left: this.input.keyboard.addKey('LEFT'),
      right: this.input.keyboard.addKey('RIGHT'),
      up: this.input.keyboard.addKey('UP'),
      down: this.input.keyboard.addKey('DOWN'),
      slash: this.input.keyboard.addKey('I'),
      kick: this.input.keyboard.addKey('O'),
      block: this.input.keyboard.addKey('P'),
      kunai: this.input.keyboard.addKey('SEMICOLON'),
      special: this.input.keyboard.addKey('QUOTES'),
      roll: this.input.keyboard.addKey('OPEN_BRACKET')
    };
    this.input.keyboard.on('keydown-ESC', () => this.togglePause());
    if (this.gameMode !== 'versus') {
      this.input.keyboard.on('keydown-P', () => this.togglePause());
    }
  }

  public consumePlayer2Input(): InputState {
    const empty: InputState = {
      moveX: 0,
      moveY: 0,
      slashPressed: false,
      kickPressed: false,
      jumpPressed: false,
      rollPressed: false,
      throwPressed: false,
      blockHeld: false,
      blockJustPressed: false,
      specialPressed: false,
      finisherPressed: false
    };
    if (!this.p2Keys) return empty;
    const k = this.p2Keys;
    return {
      moveX: k.left.isDown ? -1 : k.right.isDown ? 1 : 0,
      moveY: k.down.isDown ? 1 : k.up.isDown ? -1 : 0,
      slashPressed: Phaser.Input.Keyboard.JustDown(k.slash),
      kickPressed: Phaser.Input.Keyboard.JustDown(k.kick),
      jumpPressed: Phaser.Input.Keyboard.JustDown(k.up),
      rollPressed: Phaser.Input.Keyboard.JustDown(k.roll),
      throwPressed: Phaser.Input.Keyboard.JustDown(k.kunai),
      blockHeld: k.block.isDown,
      blockJustPressed: Phaser.Input.Keyboard.JustDown(k.block),
      specialPressed: Phaser.Input.Keyboard.JustDown(k.special),
      finisherPressed: false
    };
  }

  public consumeInput(): InputState {
    let moveX = this.joyVecX;
    let moveY = this.joyVecY;
    let blockHeld = this.blockHeld;
    let blockJustPressed = this.blockJustPressed;
    let slashPressed = this.pendingSlash;
    let kickPressed = this.pendingKick;
    let jumpPressed = this.pendingJump;
    let rollPressed = this.pendingRoll;
    let throwPressed = this.pendingThrow;
    let specialPressed = this.pendingSpecial;
    let finisherPressed = this.pendingFinisher;

    if (this.keys) {
      if (this.keys.a.isDown || (this.gameMode !== 'versus' && this.keys.left.isDown)) moveX = -1;
      if (this.keys.d.isDown || (this.gameMode !== 'versus' && this.keys.right.isDown)) moveX = 1;
      if (this.keys.s.isDown || (this.gameMode !== 'versus' && this.keys.down.isDown)) moveY = 1;
      if (
        Phaser.Input.Keyboard.JustDown(this.keys.w) ||
        (this.gameMode !== 'versus' && Phaser.Input.Keyboard.JustDown(this.keys.up)) ||
        Phaser.Input.Keyboard.JustDown(this.keys.space)
      ) {
        jumpPressed = true;
      }
      if (Phaser.Input.Keyboard.JustDown(this.keys.j)) slashPressed = true;
      if (Phaser.Input.Keyboard.JustDown(this.keys.k)) kickPressed = true;
      if (Phaser.Input.Keyboard.JustDown(this.keys.shift)) rollPressed = true;
      if (Phaser.Input.Keyboard.JustDown(this.keys.e)) throwPressed = true;
      if (Phaser.Input.Keyboard.JustDown(this.keys.u)) specialPressed = true;
      if (Phaser.Input.Keyboard.JustDown(this.keys.f)) finisherPressed = true;
      if (this.keys.l.isDown) {
        if (Phaser.Input.Keyboard.JustDown(this.keys.l)) blockJustPressed = true;
        blockHeld = true;
      }
    }

    this.pendingSlash = false;
    this.pendingKick = false;
    this.pendingJump = false;
    this.pendingRoll = false;
    this.pendingThrow = false;
    this.pendingSpecial = false;
    this.pendingFinisher = false;
    this.blockJustPressed = false;

    return {
      moveX: Phaser.Math.Clamp(moveX, -1, 1),
      moveY: Phaser.Math.Clamp(moveY, -1, 1),
      slashPressed,
      kickPressed,
      jumpPressed,
      rollPressed,
      throwPressed,
      blockHeld,
      blockJustPressed,
      specialPressed,
      finisherPressed
    };
  }

  public showBanner(text: string, color = '#ffd166', durationMs = 950): void {
    // CRITICAL guard: never call setText() on a destroyed Text object (causes Phaser drawImage crash!)
    if (!this.sys?.isActive() || !this.centerBanner || !this.centerBanner.scene || !this.centerBanner.active) {
      return;
    }
    const banner = this.centerBanner;
    this.tweens.killTweensOf(banner);
    banner.setText(text).setColor(color).setScale(1.45).setAlpha(1);
    this.tweens.add({
      targets: banner,
      scale: 1,
      duration: 240,
      ease: 'Back.easeOut',
      onComplete: () => {
        if (!this.sys?.isActive() || !banner.scene || !banner.active) return;
        this.tweens.add({
          targets: banner,
          alpha: 0,
          delay: durationMs,
          duration: 300
        });
      }
    });
  }

  public syncSnapshot(snap: HudSnapshot, dtSec: number): void {
    if (!this.sys?.isActive() || !this.pBarGfx?.scene || !this.eBarGfx?.scene) {
      return;
    }
    const w = this.scale.width;
    const barW = Math.min(440, w * 0.36);
    const barH = 26;
    const topY = 48;

    this.playerHpTrail = Phaser.Math.Linear(this.playerHpTrail, snap.playerHpRatio, dtSec * 3.8);
    this.enemyHpTrail = Phaser.Math.Linear(this.enemyHpTrail, snap.enemyHpRatio, dtSec * 3.8);

    const pg = this.pBarGfx;
    if (pg) {
      pg.clear();
      pg.fillStyle(0x0b080d, 0.88);
      pg.lineStyle(2.5, 0xf2c86b, 0.92);
      pg.fillRect(32, topY, barW, barH);
      pg.fillStyle(0xc91f37, 0.72);
      pg.fillRect(34, topY + 2, (barW - 4) * Math.max(0, this.playerHpTrail), barH - 4);
      pg.fillStyle(snap.playerHpRatio < 0.25 ? 0xff2e4c : 0xf2c86b, 1);
      pg.fillRect(34, topY + 2, (barW - 4) * Math.max(0, snap.playerHpRatio), barH - 4);
      pg.strokeRect(32, topY, barW, barH);

      const eW = barW * 0.78;
      pg.fillStyle(0x0b080d, 0.88);
      pg.fillRect(32, topY + barH + 8, eW, 11);
      pg.fillStyle(snap.specialReady ? 0xe0aaff : 0x9b5de5, 1);
      pg.fillRect(33, topY + barH + 9, (eW - 2) * snap.playerEnergyRatio, 9);
    }

    const eg = this.eBarGfx;
    if (eg) {
      const ex = w - 32 - barW;
      eg.clear();
      eg.fillStyle(0x0b080d, 0.88);
      eg.lineStyle(2.5, 0xff4d6d, 0.92);
      eg.fillRect(ex, topY, barW, barH);
      const tW = (barW - 4) * Math.max(0, this.enemyHpTrail);
      eg.fillStyle(0x6e0f1f, 0.82);
      eg.fillRect(w - 34 - tW, topY + 2, tW, barH - 4);
      const cW = (barW - 4) * Math.max(0, snap.enemyHpRatio);
      eg.fillStyle(0xe62441, 1);
      eg.fillRect(w - 34 - cW, topY + 2, cW, barH - 4);
      eg.strokeRect(ex, topY, barW, barH);

      const eW = barW * 0.78;
      const eBarX = w - 32 - eW;
      const enFill = (eW - 2) * snap.enemyEnergyRatio;
      eg.fillStyle(0x0b080d, 0.88);
      eg.fillRect(eBarX, topY + barH + 8, eW, 11);
      eg.fillStyle(0x9b5de5, 1);
      eg.fillRect(w - 33 - enFill, topY + barH + 9, enFill, 9);
    }

    this.pNameText?.setText(snap.playerName.toUpperCase());
    this.eNameText?.setText(snap.enemyName.toUpperCase());
    this.stageText?.setText(snap.stageLabel.toUpperCase());
    this.timerText?.setText(String(Math.max(0, Math.ceil(snap.timeRemaining))));

    // Kunai blade ammo pips & Best-of-3 round win seals
    const filled = '◆ '.repeat(snap.playerBlades);
    const empty = '◇ '.repeat(Math.max(0, snap.maxBlades - snap.playerBlades));
    this.bladeAmmoText?.setText(`${filled}${empty}`.trim());

    this.pRoundsText?.setText(
      '● '.repeat(Math.min(2, snap.playerRoundWins)) + '○ '.repeat(Math.max(0, 2 - snap.playerRoundWins))
    );
    this.eRoundsText?.setText(
      '○ '.repeat(Math.max(0, 2 - snap.enemyRoundWins)) + '● '.repeat(Math.min(2, snap.enemyRoundWins))
    );

    this.comboText?.setText(snap.comboCount >= 2 ? `${snap.comboCount} HITS!` : '');

    this.throwBtnBg?.setAlpha(snap.playerBlades > 0 ? 0.88 : 0.32);

    this.specialBtnBg?.setFillStyle(
      snap.specialReady ? 0x7b2cbf : 0x2a1440,
      snap.specialReady ? 0.96 : 0.48
    );
    this.specialBtnBg?.setStrokeStyle(
      snap.specialReady ? 4 : 2.5,
      snap.specialReady ? 0xffd166 : 0xc77dff,
      snap.specialReady ? 1 : 0.6
    );

    this.finisherBanner?.setVisible(snap.finisherReady);
    this.finisherBtn?.setVisible(snap.finisherReady);
  }

  private togglePause(): void {
    this.paused = !this.paused;
    this.onPauseToggle?.(this.paused);

    this.joyPointerId = null;
    this.swipePointerId = null;
    this.joyVecX = 0;
    this.joyVecY = 0;
    this.joyJumpLatched = false;
    this.joyKnob?.setPosition(this.joyBaseX, this.joyBaseY);
    this.blockHeld = false;
    this.blockJustPressed = false;
    this.blockPointerIds.clear();

    if (this.paused) {
      const w = this.scale.width;
      const h = this.scale.height;
      const c = this.add.container(0, 0).setDepth(120);
      const dim = this.add.rectangle(w * 0.5, h * 0.5, w, h, 0x050308, 0.76).setInteractive();
      const title = this.add
        .text(w * 0.5, h * 0.28, 'PAUSED', {
          fontFamily: FONTS.DISPLAY,
          fontSize: '64px',
          color: '#ffd166',
          stroke: '#06070a',
          strokeThickness: 9
        })
        .setOrigin(0.5);

      const resume = createSamuraiButton({
        scene: this,
        x: w * 0.5,
        y: h * 0.48,
        width: 260,
        height: 58,
        label: 'RESUME',
        fillColor: 0x3b0c19,
        borderColor: 0xffd166,
        fontSize: 22,
        onClick: () => this.togglePause()
      });
      const restart = createSamuraiButton({
        scene: this,
        x: w * 0.5,
        y: h * 0.61,
        width: 260,
        height: 54,
        label: 'RESTART',
        fontSize: 20,
        onClick: () => {
          this.paused = false;
          this.onRestart?.();
        }
      });
      const quit = createSamuraiButton({
        scene: this,
        x: w * 0.5,
        y: h * 0.74,
        width: 260,
        height: 54,
        label: 'QUIT',
        fontSize: 20,
        onClick: () => {
          this.paused = false;
          this.onQuit?.();
        }
      });
      c.add([dim, title, resume, restart, quit]);
      this.pauseOverlay = c;
    } else {
      this.pauseOverlay?.destroy();
      this.pauseOverlay = undefined;
    }
  }
}
