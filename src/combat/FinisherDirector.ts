import Phaser from 'phaser';
import type { FighterEntity } from '@/combat/FighterFSM';
import { VfxPool } from '@/graphics/VfxPool';
import { SoundEngine } from '@/audio/SoundEngine';
import { NativeBridge } from '@/platform/NativeBridge';
import { DISPLAY_CONFIG } from '@/config/GameConfig';

export type FinisherKind =
  | 'decapitation_rush'
  | 'shadow_cross'
  | 'sky_guillotine'
  | 'crimson_lotus';

export class FinisherDirector {
  private active = false;
  private kind: FinisherKind = 'decapitation_rush';
  private timer = 0;
  private duration = 2.65;
  private beat1 = false;
  private beat2 = false;
  private beat3 = false;
  private startX = 0;
  private attacker: FighterEntity | null = null;
  private victim: FighterEntity | null = null;
  private onCompleteCallback?: () => void;

  private readonly overlay: Phaser.GameObjects.Graphics;
  private readonly spotlight: Phaser.GameObjects.Graphics;
  private readonly slashFx: Phaser.GameObjects.Graphics;

  private static counter = 0;

  constructor(scene: Phaser.Scene) {
    this.overlay = scene.add.graphics().setDepth(14).setAlpha(0);
    this.spotlight = scene.add.graphics().setDepth(15).setAlpha(0);
    this.slashFx = scene.add.graphics().setDepth(42).setAlpha(0);
  }

  public isActive(): boolean {
    return this.active;
  }

  public getTimeScale(): number {
    if (!this.active) return 1;
    if (this.timer < 0.55) return 0.65;
    if (this.timer < 1.25) return 0.28;
    if (this.timer < 1.85) return 0.35;
    return 0.72;
  }

  public start(
    attacker: FighterEntity,
    victim: FighterEntity,
    onComplete: () => void,
    forcedKind?: FinisherKind | 'random'
  ): void {
    const order: FinisherKind[] = [
      'decapitation_rush',
      'shadow_cross',
      'sky_guillotine',
      'crimson_lotus'
    ];
    if (forcedKind && forcedKind !== 'random') {
      this.kind = forcedKind;
    } else {
      this.kind = order[FinisherDirector.counter % order.length] ?? 'decapitation_rush';
      FinisherDirector.counter += 1;
    }

    this.active = true;
    this.timer = 0;
    this.duration =
      this.kind === 'shadow_cross' || this.kind === 'crimson_lotus' ? 2.85 : 2.6;
    this.beat1 = false;
    this.beat2 = false;
    this.beat3 = false;
    this.attacker = attacker;
    this.victim = victim;
    this.startX = attacker.x;
    this.onCompleteCallback = onComplete;

    attacker.facing = victim.x >= attacker.x ? 1 : -1;
    victim.facing = -attacker.facing;
    attacker.setState('FINISHER_EXECUTION');
    victim.setState('FINISHER_VICTIM');
    attacker.vx = 0;
    victim.vx = 0;

    // Ensure enough breathing distance so sprint looks awesome!
    const desiredDist = 360;
    const currentDist = Math.abs(victim.x - attacker.x);
    if (currentDist < desiredDist && this.kind === 'decapitation_rush') {
      const pullBackX = Phaser.Math.Clamp(
        victim.x - attacker.facing * desiredDist,
        220,
        DISPLAY_CONFIG.STAGE_WORLD_WIDTH - 220
      );
      attacker.x = pullBackX;
      this.startX = pullBackX;
    }

    SoundEngine.playFinisherStart();
    void NativeBridge.triggerHaptic('heavy');
  }

  public update(
    dtRealSec: number,
    vfx: VfxPool,
    camera: Phaser.Cameras.Scene2D.Camera
  ): void {
    if (!this.active || !this.attacker || !this.victim) return;

    this.timer += dtRealSec;
    const progress = Math.min(1, this.timer / this.duration);
    const a = this.attacker;
    const v = this.victim;
    const midX = (a.x + v.x) * 0.5;
    const fadeIn = Math.min(1, this.timer / 0.2);
    const fadeOut = progress > 0.88 ? (1 - progress) / 0.12 : 1;
    const alpha = fadeIn * fadeOut;

    // Darkened cinema backdrop + overhead spotlight cone
    this.overlay.clear();
    this.overlay.fillStyle(0x030205, 0.86 * alpha);
    this.overlay.fillRect(-450, -250, DISPLAY_CONFIG.STAGE_WORLD_WIDTH + 900, 1400);
    this.overlay.setAlpha(1);

    this.spotlight.clear();
    this.spotlight.fillStyle(0xffe7c2, 0.14 * alpha);
    this.spotlight.beginPath();
    this.spotlight.moveTo(midX - 75, -140);
    this.spotlight.lineTo(midX + 75, -140);
    this.spotlight.lineTo(midX + 340, DISPLAY_CONFIG.ARENA_FLOOR_Y + 40);
    this.spotlight.lineTo(midX - 340, DISPLAY_CONFIG.ARENA_FLOOR_Y + 40);
    this.spotlight.closePath();
    this.spotlight.fillPath();
    this.spotlight.setAlpha(1);

    this.slashFx.clear();

    if (this.kind === 'decapitation_rush') {
      this.updateDecapitationRush(a, v, vfx, camera, progress);
    } else if (this.kind === 'shadow_cross') {
      this.updateShadowCross(a, v, vfx, camera, progress);
    } else if (this.kind === 'crimson_lotus') {
      this.updateCrimsonLotus(a, v, vfx, camera, progress);
    } else {
      this.updateSkyGuillotine(a, v, vfx, camera, progress);
    }

    a.stateFrame = Math.round(progress * 100);
    v.stateFrame = Math.round(progress * 100);

    if (this.timer >= this.duration) {
      this.active = false;
      this.overlay.clear();
      this.spotlight.clear();
      this.slashFx.clear();
      a.setState('VICTORY');
      a.y = DISPLAY_CONFIG.ARENA_FLOOR_Y;
      const cb = this.onCompleteCallback;
      this.onCompleteCallback = undefined;
      cb?.();
    }
  }

  private updateDecapitationRush(
    a: FighterEntity,
    v: FighterEntity,
    vfx: VfxPool,
    camera: Phaser.Cameras.Scene2D.Camera,
    progress: number
  ): void {
    // Beat 0 (0..0.72s): Furious sprint right toward the victim with dust/embers!
    if (this.timer < 0.72) {
      const t = this.timer / 0.72;
      const ease = t * t * (3 - 2 * t);
      const target = v.x - a.facing * 95;
      a.x = Phaser.Math.Linear(this.startX, target, ease);
      a.vx = a.facing * 680;
      if (Math.random() < 0.45) {
        vfx.spawnSparks(a.x - a.facing * 24, DISPLAY_CONFIG.ARENA_FLOOR_Y - 8, 2, 0xffd166);
      }
    }

    // Beat 1 (0.76s): Sprint-through horizontal decapitation strike!
    if (!this.beat1 && this.timer >= 0.76) {
      this.beat1 = true;
      a.x = Phaser.Math.Clamp(v.x + a.facing * 175, 200, DISPLAY_CONFIG.STAGE_WORLD_WIDTH - 200);
      a.vx = a.facing * 220;
      SoundEngine.playSlash(true);
      vfx.spawnCallout(v.x, v.y - 230, 'DECAPITATION!', '#ff2e4c', 48);
      camera.flash(180, 255, 245, 235, true);
      camera.shake(260, 0.022);
      void NativeBridge.triggerHaptic('heavy');
    }

    // Giant razor slash line lingering horizontally across neck level
    if (this.timer >= 0.76 && this.timer < 1.38) {
      const lineAlpha = 1 - (this.timer - 0.76) / 0.62;
      const ny = v.rig.headPos.y + 18;
      this.slashFx.lineStyle(18 * lineAlpha, 0xff1e42, lineAlpha * 0.75);
      this.slashFx.lineBetween(v.x - 420, ny, v.x + 420, ny);
      this.slashFx.lineStyle(6 * lineAlpha, 0xffffff, lineAlpha);
      this.slashFx.lineBetween(v.x - 360, ny, v.x + 360, ny);
      this.slashFx.setAlpha(1);
    }

    // Beat 2 (1.06s): Delayed cinematic head separation + crimson fountain burst!
    if (!this.beat2 && this.timer >= 1.06) {
      this.beat2 = true;
      const neckX = v.rig.headPos.x;
      const neckY = v.rig.headPos.y + 14;
      v.rig.severHead(a.facing);
      v.rig.triggerHitFlash(0.25);
      vfx.spawnInkSplash(neckX, neckY, a.facing, 56, true);
      vfx.spawnInkSplash(neckX, neckY, -a.facing, 28, true);
      vfx.spawnSparks(neckX, neckY, 32, 0xffd166);
      vfx.spawnShockwave(neckX, neckY, 0xff1e42, 260);
      SoundEngine.playFinisherImpact();
      camera.flash(280, 255, 24, 52, true);
      camera.shake(420, 0.032);
      v.hp = 0;
      v.setState('DEFEATED');
      void NativeBridge.triggerHaptic('heavy');
    }

    // Keep slight spray coming out of neck stub for dramatic effect
    if (this.beat2 && progress < 0.78 && Math.random() < 0.42) {
      vfx.spawnInkSplash(v.rig.torsoPos.x, v.rig.torsoPos.y - 45, 0, 3, true);
    }
  }

  private updateShadowCross(
    a: FighterEntity,
    v: FighterEntity,
    vfx: VfxPool,
    camera: Phaser.Cameras.Scene2D.Camera,
    _progress: number
  ): void {
    // 3 lightning zig-zag dashes through victim
    if (!this.beat1 && this.timer >= 0.48) {
      this.beat1 = true;
      a.x = Phaser.Math.Clamp(v.x + a.facing * 165, 200, DISPLAY_CONFIG.STAGE_WORLD_WIDTH - 200);
      SoundEngine.playSlash(true);
      vfx.spawnSparks(v.x, v.y - 140, 18, 0xc77dff);
    }
    if (!this.beat2 && this.timer >= 0.92) {
      this.beat2 = true;
      a.x = Phaser.Math.Clamp(v.x - a.facing * 165, 200, DISPLAY_CONFIG.STAGE_WORLD_WIDTH - 200);
      a.facing = v.x >= a.x ? 1 : -1;
      SoundEngine.playSlash(true);
      vfx.spawnSparks(v.x, v.y - 140, 20, 0xff4d6d);
    }

    // Draw triple glowing cross-cuts suspended in air
    if (this.timer >= 0.48 && this.timer < 1.75) {
      const fade = this.timer > 1.38 ? Math.max(0, 1 - (this.timer - 1.38) / 0.37) : 1;
      const vx = v.x;
      const vy = v.y - 135;
      this.slashFx.lineStyle(10, 0xe0aaff, fade * 0.85);
      this.slashFx.lineBetween(vx - 260, vy - 130, vx + 260, vy + 130);
      if (this.beat2) {
        this.slashFx.lineStyle(10, 0xff2e4c, fade * 0.9);
        this.slashFx.lineBetween(vx - 260, vy + 130, vx + 260, vy - 130);
        this.slashFx.lineStyle(6, 0xffffff, fade);
        this.slashFx.lineBetween(vx - 310, vy, vx + 310, vy);
      }
      this.slashFx.setAlpha(1);
    }

    if (!this.beat3 && this.timer >= 1.38) {
      this.beat3 = true;
      v.rig.severHead(a.facing);
      v.rig.triggerHitFlash(0.26);
      vfx.spawnInkSplash(v.x, v.y - 145, a.facing, 58, true);
      vfx.spawnShockwave(v.x, v.y - 140, 0xc77dff, 280);
      vfx.spawnCallout(v.x, v.y - 250, 'SHADOW CROSS!', '#e0aaff', 46);
      SoundEngine.playFinisherImpact();
      camera.flash(260, 200, 120, 255, true);
      camera.shake(420, 0.03);
      v.hp = 0;
      v.setState('DEFEATED');
      void NativeBridge.triggerHaptic('heavy');
    }
  }

  private updateCrimsonLotus(
    a: FighterEntity,
    v: FighterEntity,
    vfx: VfxPool,
    camera: Phaser.Cameras.Scene2D.Camera,
    progress: number
  ): void {
    // 5-petal blazing radial lotus execution around victim!
    if (this.timer < 1.2) {
      const orbit = this.timer * 10.5;
      a.x = v.x + Math.cos(orbit) * 145;
      a.y = DISPLAY_CONFIG.ARENA_FLOOR_Y - Math.abs(Math.sin(orbit)) * 120;
      a.facing = v.x >= a.x ? 1 : -1;
      if (Math.random() < 0.4) {
        vfx.spawnSparks(v.x, v.y - 135, 3, 0xff4d6d);
      }
    } else {
      a.x = Phaser.Math.Clamp(v.x + a.facing * 170, 200, DISPLAY_CONFIG.STAGE_WORLD_WIDTH - 200);
      a.y = DISPLAY_CONFIG.ARENA_FLOOR_Y;
    }

    if (this.timer >= 0.4 && this.timer < 1.75) {
      const fade = this.timer > 1.35 ? Math.max(0, 1 - (this.timer - 1.35) / 0.4) : 1;
      const vx = v.x;
      const vy = v.y - 130;
      const petals = 5;
      for (let i = 0; i < petals; i += 1) {
        const ang = (i * Math.PI * 2) / petals + progress * 1.4;
        const r = 155;
        this.slashFx.lineStyle(12, i % 2 === 0 ? 0xff2e4c : 0xffb3c1, fade * 0.85);
        this.slashFx.lineBetween(
          vx - Math.cos(ang) * r,
          vy - Math.sin(ang) * r,
          vx + Math.cos(ang) * r,
          vy + Math.sin(ang) * r
        );
      }
      this.slashFx.setAlpha(1);
    }

    if (!this.beat1 && this.timer >= 1.25) {
      this.beat1 = true;
      v.rig.severHead(a.facing);
      v.rig.triggerHitFlash(0.28);
      vfx.spawnInkSplash(v.x, v.y - 140, a.facing, 62, true);
      vfx.spawnShockwave(v.x, v.y - 135, 0xff2e4c, 310);
      vfx.spawnCallout(v.x, v.y - 255, 'CRIMSON LOTUS!', '#ff5d78', 48);
      SoundEngine.playFinisherImpact();
      camera.flash(280, 255, 36, 76, true);
      camera.shake(440, 0.034);
      v.hp = 0;
      v.setState('DEFEATED');
      void NativeBridge.triggerHaptic('heavy');
    }
  }

  private updateSkyGuillotine(
    a: FighterEntity,
    v: FighterEntity,
    vfx: VfxPool,
    camera: Phaser.Cameras.Scene2D.Camera,
    _progress: number
  ): void {
    // Vault sky-high above victim, then meteor-slam guillotine!
    if (this.timer < 0.72) {
      const t = this.timer / 0.72;
      a.x = Phaser.Math.Linear(this.startX, v.x - a.facing * 45, t);
      a.y = DISPLAY_CONFIG.ARENA_FLOOR_Y - Math.sin(t * Math.PI * 0.5) * 310;
    } else if (this.timer < 1.12) {
      const t = (this.timer - 0.72) / 0.4;
      a.y = DISPLAY_CONFIG.ARENA_FLOOR_Y - (1 - t * t) * 310;
      a.x = v.x + a.facing * 35 * t;
    } else {
      a.y = DISPLAY_CONFIG.ARENA_FLOOR_Y;
    }

    if (!this.beat1 && this.timer >= 1.12) {
      this.beat1 = true;
      v.rig.severHead(a.facing);
      v.rig.triggerHitFlash(0.28);
      vfx.spawnInkSplash(v.x, v.y - 120, a.facing, 60, true);
      vfx.spawnSparks(v.x, DISPLAY_CONFIG.ARENA_FLOOR_Y - 10, 42, 0xffd166);
      vfx.spawnShockwave(v.x, DISPLAY_CONFIG.ARENA_FLOOR_Y - 20, 0xffd166, 300);
      vfx.spawnCallout(v.x, v.y - 260, 'GUILLOTINE!', '#ffd166', 48);
      SoundEngine.playFinisherImpact();
      camera.flash(300, 255, 210, 120, true);
      camera.shake(460, 0.036);
      v.hp = 0;
      v.setState('DEFEATED');
      void NativeBridge.triggerHaptic('heavy');
    }

    if (this.timer >= 1.12 && this.timer < 1.65) {
      const fade = 1 - (this.timer - 1.12) / 0.53;
      this.slashFx.lineStyle(22 * fade, 0xffd166, fade * 0.85);
      this.slashFx.lineBetween(v.x, -40, v.x, DISPLAY_CONFIG.ARENA_FLOOR_Y + 20);
      this.slashFx.setAlpha(1);
    }
  }

  public getCameraFocus(): { x: number; y: number; zoom: number } | null {
    if (!this.active || !this.attacker || !this.victim) return null;
    const midX = (this.attacker.x + this.victim.x) * 0.5;
    const midY = DISPLAY_CONFIG.ARENA_FLOOR_Y - 170;
    const zoom = this.timer < 0.72 ? 1.18 : this.timer < 1.45 ? 1.38 : 1.24;
    return { x: midX, y: midY, zoom };
  }

  public destroy(): void {
    this.overlay.destroy();
    this.spotlight.destroy();
    this.slashFx.destroy();
  }
}
