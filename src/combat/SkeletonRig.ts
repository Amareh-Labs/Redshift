import Phaser from 'phaser';
import type {
  ArmorDef,
  FighterDef,
  FighterState,
  HeadgearDef,
  Vec2,
  WeaponDef
} from '@/types/GameTypes';
import { VerletChain } from '@/combat/VerletChain';
import type { HurtboxCircle } from '@/combat/HitboxSystem';

interface PoseAngles {
  torsoLean: number;
  pelvisDrop: number;
  headTilt: number;
  rShoulder: number;
  rElbow: number;
  lShoulder: number;
  lElbow: number;
  weaponAngle: number;
  rHip: number;
  rKnee: number;
  lHip: number;
  lKnee: number;
}

export interface SeveredHeadState {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vRot: number;
}

const DEFAULT_POSE: PoseAngles = {
  torsoLean: 0.14,
  pelvisDrop: 8,
  headTilt: -0.05,
  rShoulder: -0.45,
  rElbow: -0.9,
  lShoulder: 0.55,
  lElbow: -1.15,
  weaponAngle: -0.45,
  rHip: 0.3,
  rKnee: 0.3,
  lHip: -0.35,
  lKnee: 0.25
};

/** Global visual scale so fighters look heroic & unmistakable on mobile screens. */
export const FIGHTER_SCALE = 1.42;

function lerpAngle(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function hexToNum(hex: string, fallback = 0xffffff): number {
  const cleaned = hex.replace('#', '');
  const parsed = Number.parseInt(cleaned, 16);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export class SkeletonRig {
  public readonly graphics: Phaser.GameObjects.Graphics;
  public readonly trailGraphics: Phaser.GameObjects.Graphics;

  public weaponStart: Vec2 = { x: 0, y: 0 };
  public weaponEnd: Vec2 = { x: 0, y: 0 };
  public kickStart: Vec2 = { x: 0, y: 0 };
  public kickEnd: Vec2 = { x: 0, y: 0 };
  public handPos: Vec2 = { x: 0, y: 0 };
  public headPos: Vec2 = { x: 0, y: 0 };
  public torsoPos: Vec2 = { x: 0, y: 0 };
  public legPos: Vec2 = { x: 0, y: 0 };

  public readonly headbandChain: VerletChain;
  public readonly capeChain: VerletChain;

  public severedHead: SeveredHeadState = {
    active: false,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    rot: 0,
    vRot: 0
  };

  private currentPose: PoseAngles = { ...DEFAULT_POSE };
  private targetPose: PoseAngles = { ...DEFAULT_POSE };
  private readonly trailHistory: Array<{ s: Vec2; e: Vec2; alpha: number }> = [];
  private readonly ghostHistory: Array<{ x: number; y: number; alpha: number; color: number }> = [];
  private hitFlashTimer = 0;

  constructor(scene: Phaser.Scene, depth = 20) {
    this.trailGraphics = scene.add.graphics().setDepth(depth - 1);
    this.graphics = scene.add.graphics().setDepth(depth);
    this.headbandChain = new VerletChain(6, 15, 500, 0.92);
    this.capeChain = new VerletChain(7, 21, 780, 0.93);
  }

  public resetCloth(x: number, y: number, facing: number): void {
    this.headbandChain.reset(x - facing * 10, y - 134 * FIGHTER_SCALE, facing);
    this.capeChain.reset(x - facing * 12, y - 110 * FIGHTER_SCALE, facing);
    this.trailHistory.length = 0;
    this.ghostHistory.length = 0;
    this.severedHead.active = false;
  }

  public severHead(attackerFacing: number): void {
    this.severedHead = {
      active: true,
      x: this.headPos.x,
      y: this.headPos.y,
      vx: attackerFacing * 210 + (Math.random() - 0.5) * 60,
      vy: -560,
      rot: 0,
      vRot: attackerFacing * 11.5
    };
  }

  public triggerHitFlash(duration = 0.09): void {
    this.hitFlashTimer = Math.max(this.hitFlashTimer, duration);
  }

  public getHurtboxes(): HurtboxCircle[] {
    return [
      { x: this.headPos.x, y: this.headPos.y, r: 19 * FIGHTER_SCALE, part: 'head' },
      { x: this.torsoPos.x, y: this.torsoPos.y, r: 25 * FIGHTER_SCALE, part: 'torso' },
      { x: this.legPos.x, y: this.legPos.y, r: 23 * FIGHTER_SCALE, part: 'legs' }
    ];
  }

  public updateAndDraw(params: {
    x: number;
    y: number;
    vx: number;
    facing: number;
    state: FighterState;
    stateFrame: number;
    moveProgress: number;
    floorY: number;
    timeSec: number;
    dtSec: number;
    rimColorHex: string;
    shadowOffsetX: number;
    fighter: FighterDef;
    weapon: WeaponDef;
    headgear: HeadgearDef;
    armor: ArmorDef;
    showTrail: boolean;
    finisherGlow?: number;
    isEnemy?: boolean;
    scaleOverride?: number;
    spawnGhost?: boolean;
    eyeColorOverride?: string;
    capeColorOverride?: string;
    trailColorOverride?: string;
  }): void {
    const {
      x,
      y,
      vx,
      facing,
      state,
      stateFrame,
      moveProgress,
      floorY,
      timeSec,
      dtSec,
      rimColorHex,
      shadowOffsetX,
      fighter,
      weapon,
      headgear,
      armor,
      showTrail,
      finisherGlow = 0,
      isEnemy = false,
      scaleOverride,
      spawnGhost = false,
      eyeColorOverride,
      capeColorOverride,
      trailColorOverride
    } = params;

    const S = scaleOverride ?? FIGHTER_SCALE;

    if (this.hitFlashTimer > 0) {
      this.hitFlashTimer = Math.max(0, this.hitFlashTimer - dtSec);
    }

    // Update severed head physics if active
    if (this.severedHead.active) {
      const sh = this.severedHead;
      sh.vy += 1550 * dtSec;
      sh.x += sh.vx * dtSec;
      sh.y += sh.vy * dtSec;
      sh.rot += sh.vRot * dtSec;
      if (sh.y > floorY - 14 * S) {
        sh.y = floorY - 14 * S;
        sh.vy = -sh.vy * 0.42;
        sh.vx *= 0.68;
        sh.vRot *= 0.64;
        if (Math.abs(sh.vy) < 40) sh.vy = 0;
      }
    }

    this.computeTargetPose(state, stateFrame, moveProgress, timeSec, fighter.stance, weapon.archetype);

    const blend = state === 'HIT_STUN' || state === 'PARRY_STUN' || state === 'FINISHER_VICTIM' ? 0.58 : 0.36;
    this.currentPose.torsoLean = lerpAngle(this.currentPose.torsoLean, this.targetPose.torsoLean, blend);
    this.currentPose.pelvisDrop = lerpAngle(this.currentPose.pelvisDrop, this.targetPose.pelvisDrop, blend);
    this.currentPose.headTilt = lerpAngle(this.currentPose.headTilt, this.targetPose.headTilt, blend);
    this.currentPose.rShoulder = lerpAngle(this.currentPose.rShoulder, this.targetPose.rShoulder, blend);
    this.currentPose.rElbow = lerpAngle(this.currentPose.rElbow, this.targetPose.rElbow, blend);
    this.currentPose.lShoulder = lerpAngle(this.currentPose.lShoulder, this.targetPose.lShoulder, blend);
    this.currentPose.lElbow = lerpAngle(this.currentPose.lElbow, this.targetPose.lElbow, blend);
    this.currentPose.weaponAngle = lerpAngle(this.currentPose.weaponAngle, this.targetPose.weaponAngle, blend);
    this.currentPose.rHip = lerpAngle(this.currentPose.rHip, this.targetPose.rHip, blend);
    this.currentPose.rKnee = lerpAngle(this.currentPose.rKnee, this.targetPose.rKnee, blend);
    this.currentPose.lHip = lerpAngle(this.currentPose.lHip, this.targetPose.lHip, blend);
    this.currentPose.lKnee = lerpAngle(this.currentPose.lKnee, this.targetPose.lKnee, blend);

    // Kinematic joint chain scaled by S
    const p = this.currentPose;
    const pelvisX = x;
    const pelvisY = y - (68 - p.pelvisDrop) * S;

    const spineLen = 46 * S;
    const torsoAngle = -Math.PI / 2 + p.torsoLean * facing;
    const shoulderX = pelvisX + Math.cos(torsoAngle) * spineLen;
    const shoulderY = pelvisY + Math.sin(torsoAngle) * spineLen;

    const neckLen = 19 * S;
    const headAngle = torsoAngle + p.headTilt * facing;
    const headX = shoulderX + Math.cos(headAngle) * neckLen;
    const headY = shoulderY + Math.sin(headAngle) * neckLen;

    // Legs
    const thighLen = 36 * S;
    const shinLen = 35 * S;

    const lThighA = Math.PI / 2 - p.lHip * facing;
    const lKneeX = pelvisX + Math.cos(lThighA) * thighLen;
    const lKneeY = pelvisY + Math.sin(lThighA) * thighLen;
    const lShinA = lThighA + p.lKnee * facing;
    const lFootX = lKneeX + Math.cos(lShinA) * shinLen;
    const lFootY = Math.min(floorY, lKneeY + Math.sin(lShinA) * shinLen);

    const rThighA = Math.PI / 2 - p.rHip * facing;
    const rKneeX = pelvisX + Math.cos(rThighA) * thighLen;
    const rKneeY = pelvisY + Math.sin(rThighA) * thighLen;
    const rShinA = rThighA + p.rKnee * facing;
    const rFootX = rKneeX + Math.cos(rShinA) * shinLen;
    const rFootY = Math.min(floorY, rKneeY + Math.sin(rShinA) * shinLen);

    // Arms
    const upperArmLen = 28 * S;
    const foreArmLen = 26 * S;

    const lArmA = Math.PI / 2 - p.lShoulder * facing;
    const lElbowX = shoulderX + Math.cos(lArmA) * upperArmLen;
    const lElbowY = shoulderY + Math.sin(lArmA) * upperArmLen;
    const lForeA = lArmA - p.lElbow * facing;
    const lHandX = lElbowX + Math.cos(lForeA) * foreArmLen;
    const lHandY = lElbowY + Math.sin(lForeA) * foreArmLen;

    const rArmA = Math.PI / 2 - p.rShoulder * facing;
    const rElbowX = shoulderX + Math.cos(rArmA) * upperArmLen;
    const rElbowY = shoulderY + Math.sin(rArmA) * upperArmLen;
    const rForeA = rArmA - p.rElbow * facing;
    const rHandX = rElbowX + Math.cos(rForeA) * foreArmLen;
    const rHandY = rElbowY + Math.sin(rForeA) * foreArmLen;

    const weaponDir = rForeA - p.weaponAngle * facing;
    const bladeLen = weapon.reach * S * 0.94;
    const wTipX = rHandX + Math.cos(weaponDir) * bladeLen;
    const wTipY = rHandY + Math.sin(weaponDir) * bladeLen;

    this.weaponStart.x = rHandX;
    this.weaponStart.y = rHandY;
    this.weaponEnd.x = wTipX;
    this.weaponEnd.y = wTipY;
    this.kickStart.x = rKneeX;
    this.kickStart.y = rKneeY;
    this.kickEnd.x = rFootX;
    this.kickEnd.y = rFootY;
    this.handPos.x = rHandX;
    this.handPos.y = rHandY;
    if (!this.severedHead.active) {
      this.headPos.x = headX;
      this.headPos.y = headY;
    }
    this.torsoPos.x = (pelvisX + shoulderX) * 0.5;
    this.torsoPos.y = (pelvisY + shoulderY) * 0.5;
    this.legPos.x = pelvisX;
    this.legPos.y = (pelvisY + Math.max(lFootY, rFootY)) * 0.5;

    // Verlet cloth physics
    const windBase = Math.sin(timeSec * 2.5 + x * 0.01) * 210;
    const windX = windBase - vx * 1.75 - facing * 170;
    this.headbandChain.update(headX - facing * 10 * S, headY - 3 * S, windX * 1.4, -45, dtSec, floorY);
    this.capeChain.update(shoulderX - facing * 8 * S, shoulderY + 4 * S, windX * 1.2, 25, dtSec, floorY);

    // Ghost dash afterimages
    const rimColor = this.hitFlashTimer > 0 ? 0xffffff : hexToNum(rimColorHex, hexToNum(fighter.rimColor));
    if (spawnGhost || state === 'SPECIAL_ART' || state === 'ROLL_EVADE') {
      if (stateFrame % 2 === 0) {
        this.ghostHistory.push({ x, y, alpha: 0.42, color: rimColor });
        if (this.ghostHistory.length > 7) this.ghostHistory.shift();
      }
    }
    for (let i = this.ghostHistory.length - 1; i >= 0; i -= 1) {
      const gh = this.ghostHistory[i];
      if (!gh) continue;
      gh.alpha -= dtSec * 1.85;
      if (gh.alpha <= 0) this.ghostHistory.splice(i, 1);
    }

    // Weapon slash trail
    if (showTrail) {
      this.trailHistory.unshift({
        s: { x: rHandX + Math.cos(weaponDir) * 22 * S, y: rHandY + Math.sin(weaponDir) * 22 * S },
        e: { x: wTipX, y: wTipY },
        alpha: 0.98
      });
      if (this.trailHistory.length > 11) {
        this.trailHistory.pop();
      }
    }
    for (let i = this.trailHistory.length - 1; i >= 0; i -= 1) {
      const seg = this.trailHistory[i];
      if (!seg) continue;
      seg.alpha -= dtSec * 4.4;
      if (seg.alpha <= 0) this.trailHistory.splice(i, 1);
    }

    this.drawTrailAndGhosts(weapon, finisherGlow, S, trailColorOverride);

    const g = this.graphics;
    g.clear();

    // Subtle vertical edge-lit aura (no flat circular disc!)
    const auraColor = isEnemy ? 0xff3b5c : rimColor;
    if (finisherGlow > 0.15) {
      g.fillStyle(auraColor, finisherGlow * 0.14);
      g.fillEllipse(this.torsoPos.x, this.torsoPos.y, 46 * S, 95 * S);
    }

    // Ground contact shadow + subtle colored rim halo on floor
    const heightAboveFloor = Math.max(0, floorY - y);
    const shadowScale = Phaser.Math.Clamp(1 - heightAboveFloor / 420, 0.35, 1);
    g.fillStyle(0x000000, 0.62 * shadowScale);
    g.fillEllipse(
      x + shadowOffsetX * (0.4 + heightAboveFloor * 0.004),
      floorY + 5,
      (state === 'KNOCKDOWN' || state === 'DEFEATED' ? 128 : 80) * S * shadowScale,
      16 * shadowScale
    );
    g.lineStyle(2.5, auraColor, 0.38 * shadowScale);
    g.strokeEllipse(x, floorY + 3, 66 * S * shadowScale, 12 * shadowScale);

    // HIGH-CONTRAST sculpted body colors (never pure #000000 black!)
    const flashActive = this.hitFlashTimer > 0;
    const bodyColor = flashActive ? 0xfff5e6 : isEnemy ? 0x1d0e16 : 0x121926;
    const armorColor = flashActive ? 0xf5dcbe : hexToNum(armor.primaryColor, isEnemy ? 0x2b121b : 0x1c2434);
    const armorAccent = hexToNum(armor.accentColor, 0xe0b354);
    const eyeColor = eyeColorOverride
      ? hexToNum(eyeColorOverride, 0xffd166)
      : hexToNum(fighter.eyeColor, isEnemy ? 0xff2e4c : 0xffd166);

    // Flowing cape
    if (armor.hasCape) {
      const capeHex = capeColorOverride || armor.capeColor;
      this.drawCape(g, hexToNum(capeHex, isEnemy ? 0x3b0f1b : 0x1f283b), rimColor, facing, S);
    }

    // Headband tails (hide if decapitated)
    if (!this.severedHead.active) {
      this.drawHeadbandTails(g, hexToNum(fighter.sashColor, 0xc91f37), S);
    }

    // Back limbs with crisp rim outline
    this.drawLimb(g, pelvisX, pelvisY, lKneeX, lKneeY, 13 * S, 10.5 * S, bodyColor, rimColor, 0.72, S);
    this.drawLimb(g, lKneeX, lKneeY, lFootX, lFootY, 10.5 * S, 8 * S, bodyColor, rimColor, 0.68, S);
    this.drawLimb(g, shoulderX, shoulderY, lElbowX, lElbowY, 10.5 * S, 8.5 * S, bodyColor, rimColor, 0.72, S);
    this.drawLimb(g, lElbowX, lElbowY, lHandX, lHandY, 8.5 * S, 6.8 * S, bodyColor, rimColor, 0.72, S);

    if (weapon.archetype === 'dual_sai' || weapon.archetype === 'twin_axes') {
      this.drawWeapon(g, lHandX, lHandY, lForeA - (p.weaponAngle - 0.5) * facing, weapon, facing, 0.85 * S);
    }

    // Torso & Armor
    this.drawArmorTorso(g, pelvisX, pelvisY, shoulderX, shoulderY, facing, armor, armorColor, armorAccent, rimColor, S);

    // Front leg
    this.drawLimb(g, pelvisX, pelvisY, rKneeX, rKneeY, 14 * S, 11 * S, bodyColor, rimColor, 0.96, S);
    this.drawLimb(g, rKneeX, rKneeY, rFootX, rFootY, 11 * S, 8.5 * S, bodyColor, rimColor, 0.95, S);

    // Head + Glowing Eyes + Headgear (OR severed head flying!)
    if (this.severedHead.active) {
      // Neck crimson stub
      g.fillStyle(0xd91c36, 0.95);
      g.fillCircle(shoulderX + Math.cos(torsoAngle) * 5 * S, shoulderY + Math.sin(torsoAngle) * 5 * S, 6 * S);
      // Flying / rolling severed head
      this.drawHeadAndGear(
        g,
        this.severedHead.x,
        this.severedHead.y,
        this.severedHead.rot,
        facing,
        bodyColor,
        rimColor,
        0xff2e4c,
        headgear,
        'DEFEATED',
        0,
        S
      );
    } else {
      this.drawHeadAndGear(g, headX, headY, headAngle, facing, bodyColor, rimColor, eyeColor, headgear, state, finisherGlow, S);
    }

    // Primary weapon
    this.drawWeapon(g, rHandX, rHandY, weaponDir, weapon, facing, S);

    // Front arm
    this.drawLimb(g, shoulderX, shoulderY, rElbowX, rElbowY, 11 * S, 9 * S, bodyColor, rimColor, 0.96, S);
    this.drawLimb(g, rElbowX, rElbowY, rHandX, rHandY, 9 * S, 7 * S, bodyColor, rimColor, 0.96, S);

    // Armored shoulder pauldron
    if (armor.style === 'samurai_plate' || armor.style === 'obsidian_lamellar' || armor.style === 'shadow_regalia') {
      g.fillStyle(armorColor, 1);
      g.lineStyle(2.4, armorAccent, 0.98);
      g.fillRoundedRect(shoulderX - 16 * S, shoulderY - 7 * S, 32 * S, 15 * S, 5);
      g.strokeRoundedRect(shoulderX - 16 * S, shoulderY - 7 * S, 32 * S, 15 * S, 5);
    }

    // Block / Parry shield arc
    if (state === 'BLOCK') {
      const isParry = stateFrame < 11;
      const shieldColor = isParry ? 0xffe599 : hexToNum(weapon.edgeGlow, 0xf2c86b);
      g.lineStyle(isParry ? 7 : 4.5, shieldColor, isParry ? 0.95 : 0.6);
      g.beginPath();
      g.arc(
        shoulderX + facing * 26 * S,
        shoulderY + 12 * S,
        46 * S,
        facing > 0 ? -1.12 : Math.PI - 1.12,
        facing > 0 ? 1.12 : Math.PI + 1.12
      );
      g.strokePath();
    }

    // Finisher glow ring
    if (finisherGlow > 0.05) {
      g.lineStyle(3.5, 0xff2442, finisherGlow * 0.78);
      g.strokeCircle(shoulderX, shoulderY + 18 * S, (58 + Math.sin(timeSec * 14) * 5) * S);
    }
  }

  private drawTrailAndGhosts(
    weapon: WeaponDef,
    finisherGlow: number,
    S: number,
    trailColorOverride?: string
  ): void {
    const tg = this.trailGraphics;
    tg.clear();

    // Ghost afterimage silhouettes
    for (const gh of this.ghostHistory) {
      tg.fillStyle(gh.color, gh.alpha * 0.35);
      tg.fillRoundedRect(gh.x - 16 * S, gh.y - 122 * S, 32 * S, 118 * S, 12 * S);
      tg.fillCircle(gh.x, gh.y - 134 * S, 14 * S);
    }

    if (this.trailHistory.length < 2) return;

    const baseColor =
      finisherGlow > 0.25
        ? 0xff1e42
        : trailColorOverride
          ? hexToNum(trailColorOverride, 0xe0f2ff)
          : hexToNum(weapon.trailColor, 0xe0f2ff);
    const glowColor = trailColorOverride
      ? hexToNum(trailColorOverride, 0xffffff)
      : hexToNum(weapon.edgeGlow, 0xffffff);

    for (let i = 0; i < this.trailHistory.length - 1; i += 1) {
      const curr = this.trailHistory[i];
      const next = this.trailHistory[i + 1];
      if (!curr || !next) continue;
      const a = Math.max(0, curr.alpha) * 0.78;

      tg.fillStyle(baseColor, a * 0.62);
      tg.beginPath();
      tg.moveTo(curr.s.x, curr.s.y);
      tg.lineTo(curr.e.x, curr.e.y);
      tg.lineTo(next.e.x, next.e.y);
      tg.lineTo(next.s.x, next.s.y);
      tg.closePath();
      tg.fillPath();

      tg.lineStyle(Math.max(1.5, (1 - i / this.trailHistory.length) * 6.5), glowColor, a);
      tg.lineBetween(curr.e.x, curr.e.y, next.e.x, next.e.y);
    }
  }

  private drawLimb(
    g: Phaser.GameObjects.Graphics,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    w1: number,
    w2: number,
    bodyColor: number,
    rimColor: number,
    rimAlpha: number,
    S: number
  ): void {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    const pad = 2.6 * S * 0.85;
    // Athletic mid-limb muscle taper (gives real Shadow Fight silhouette instead of flat sticks!)
    const mx = x1 + dx * 0.42;
    const my = y1 + dy * 0.42;
    const wm = Math.max(w1, w2) * 1.18;

    // Bright outer rim silhouette
    g.fillStyle(rimColor, rimAlpha);
    g.beginPath();
    g.moveTo(x1 + nx * (w1 * 0.5 + pad), y1 + ny * (w1 * 0.5 + pad));
    g.lineTo(mx + nx * (wm * 0.5 + pad), my + ny * (wm * 0.5 + pad));
    g.lineTo(x2 + nx * (w2 * 0.5 + pad), y2 + ny * (w2 * 0.5 + pad));
    g.lineTo(x2 - nx * (w2 * 0.5 + pad * 0.55), y2 - ny * (w2 * 0.5 + pad * 0.55));
    g.lineTo(mx - nx * (wm * 0.5 + pad * 0.55), my - ny * (wm * 0.5 + pad * 0.55));
    g.lineTo(x1 - nx * (w1 * 0.5 + pad * 0.55), y1 - ny * (w1 * 0.5 + pad * 0.55));
    g.closePath();
    g.fillPath();

    // Sculpted body contour
    g.fillStyle(bodyColor, 1);
    g.beginPath();
    g.moveTo(x1 + nx * (w1 * 0.5), y1 + ny * (w1 * 0.5));
    g.lineTo(mx + nx * (wm * 0.5), my + ny * (wm * 0.5));
    g.lineTo(x2 + nx * (w2 * 0.5), y2 + ny * (w2 * 0.5));
    g.lineTo(x2 - nx * (w2 * 0.5), y2 - ny * (w2 * 0.5));
    g.lineTo(mx - nx * (wm * 0.5), my - ny * (wm * 0.5));
    g.lineTo(x1 - nx * (w1 * 0.5), y1 - ny * (w1 * 0.5));
    g.closePath();
    g.fillPath();

    g.fillCircle(x1, y1, w1 * 0.5);
    g.fillCircle(x2, y2, w2 * 0.5);
  }

  private drawCape(
    g: Phaser.GameObjects.Graphics,
    capeColor: number,
    rimColor: number,
    facing: number,
    S: number
  ): void {
    const nodes = this.capeChain.nodes;
    if (nodes.length < 2) return;

    g.fillStyle(capeColor, 0.96);
    g.beginPath();
    const first = nodes[0]!;
    g.moveTo(first.x, first.y);
    for (let i = 1; i < nodes.length; i += 1) {
      const n = nodes[i]!;
      g.lineTo(n.x + facing * (2 + i * 1.2) * S, n.y);
    }
    for (let i = nodes.length - 1; i >= 0; i -= 1) {
      const n = nodes[i]!;
      const width = (11 + i * 5.6) * S;
      g.lineTo(n.x - facing * width, n.y + 4 * S);
    }
    g.closePath();
    g.fillPath();

    g.lineStyle(2.4, rimColor, 0.78);
    g.beginPath();
    g.moveTo(first.x, first.y);
    for (let i = 1; i < nodes.length; i += 1) {
      const n = nodes[i]!;
      g.lineTo(n.x - facing * (11 + i * 5.6) * S, n.y + 4 * S);
    }
    g.strokePath();
  }

  private drawHeadbandTails(g: Phaser.GameObjects.Graphics, color: number, S: number): void {
    const nodes = this.headbandChain.nodes;
    if (nodes.length < 2) return;

    g.lineStyle(5.5 * S, color, 0.98);
    g.beginPath();
    g.moveTo(nodes[0]!.x, nodes[0]!.y);
    for (let i = 1; i < nodes.length; i += 1) {
      g.lineTo(nodes[i]!.x, nodes[i]!.y);
    }
    g.strokePath();
  }

  private drawArmorTorso(
    g: Phaser.GameObjects.Graphics,
    pelvisX: number,
    pelvisY: number,
    shoulderX: number,
    shoulderY: number,
    facing: number,
    armor: ArmorDef,
    armorColor: number,
    accentColor: number,
    rimColor: number,
    S: number
  ): void {
    const dx = shoulderX - pelvisX;
    const dy = shoulderY - pelvisY;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;

    const topW = (armor.style === 'samurai_plate' || armor.style === 'obsidian_lamellar' ? 15 : 12) * S;
    const botW = (armor.style === 'shinobi_robes' ? 12 : 11) * S;

    g.fillStyle(rimColor, 0.9);
    g.beginPath();
    g.moveTo(shoulderX + nx * (topW + 3), shoulderY + ny * (topW + 3));
    g.lineTo(shoulderX - nx * (topW + 3), shoulderY - ny * (topW + 3));
    g.lineTo(pelvisX - nx * (botW + 2.5), pelvisY - ny * (botW + 2.5));
    g.lineTo(pelvisX + nx * (botW + 2.5), pelvisY + ny * (botW + 2.5));
    g.closePath();
    g.fillPath();

    g.fillStyle(armorColor, 1);
    g.beginPath();
    g.moveTo(shoulderX + nx * topW, shoulderY + ny * topW);
    g.lineTo(shoulderX - nx * topW, shoulderY - ny * topW);
    g.lineTo(pelvisX - nx * botW, pelvisY - ny * botW);
    g.lineTo(pelvisX + nx * botW, pelvisY + ny * botW);
    g.closePath();
    g.fillPath();

    if (armor.style === 'samurai_plate' || armor.style === 'obsidian_lamellar' || armor.style === 'shadow_regalia') {
      g.lineStyle(2.8, accentColor, 0.95);
      for (let i = 1; i <= 3; i += 1) {
        const t = i / 4;
        const cx = pelvisX + dx * t;
        const cy = pelvisY + dy * t;
        g.lineBetween(cx - nx * 11 * S, cy - ny * 11 * S, cx + nx * 11 * S, cy + ny * 11 * S);
      }
      g.fillStyle(armorColor, 1);
      g.lineStyle(2.2, accentColor, 0.95);
      g.fillRect(pelvisX - 14 * S, pelvisY - 2 * S, 28 * S, 18 * S);
      g.strokeRect(pelvisX - 14 * S, pelvisY - 2 * S, 28 * S, 18 * S);
    } else {
      // Sculpted obi sash + flowing flared Samurai hakama skirt
      g.fillStyle(accentColor, 0.98);
      g.fillRect(pelvisX - 14 * S, pelvisY - 5 * S, 28 * S, 11 * S);
      g.fillStyle(armorColor, 0.97);
      g.lineStyle(1.9, rimColor, 0.55);
      g.beginPath();
      g.moveTo(pelvisX - 12 * S, pelvisY + 3 * S);
      g.lineTo(pelvisX + 12 * S, pelvisY + 3 * S);
      g.lineTo(pelvisX + facing * 19 * S, pelvisY + 32 * S);
      g.lineTo(pelvisX - facing * 22 * S, pelvisY + 34 * S);
      g.closePath();
      g.fillPath();
      g.strokePath();
    }

    // Slung katana scabbard (saya) tucked into waist with gold kojiri tip!
    const sayaEndX = pelvisX - facing * 42 * S;
    const sayaEndY = pelvisY + 24 * S;
    g.lineStyle(5 * S, 0x16141a, 0.95);
    g.lineBetween(pelvisX + facing * 6 * S, pelvisY - 4 * S, sayaEndX, sayaEndY);
    g.lineStyle(2.2 * S, 0xf2c86b, 0.95);
    g.lineBetween(sayaEndX + facing * 6 * S, sayaEndY - 3.5 * S, sayaEndX, sayaEndY);
  }

  private drawHeadAndGear(
    g: Phaser.GameObjects.Graphics,
    hx: number,
    hy: number,
    headAngle: number,
    facing: number,
    bodyColor: number,
    rimColor: number,
    eyeColor: number,
    headgear: HeadgearDef,
    state: FighterState,
    finisherGlow: number,
    S: number
  ): void {
    const accent = hexToNum(headgear.accentColor, 0xe0b354);

    // Bright rim outline around head
    g.fillStyle(rimColor, 0.95);
    g.fillCircle(hx, hy, 14.8 * S);
    g.fillStyle(bodyColor, 1);
    g.fillCircle(hx, hy, 12.8 * S);

    // Vivid glowing eye
    const eyeAlpha = state === 'DEFEATED' ? 0.35 : Math.min(1, 0.96 + finisherGlow * 0.2);
    const eyeX = hx + facing * 6 * S;
    const eyeY = hy - 1.5 * S;
    g.fillStyle(eyeColor, eyeAlpha * 0.42);
    g.fillCircle(eyeX, eyeY, 8 * S);
    g.fillStyle(eyeColor, eyeAlpha);
    g.fillEllipse(eyeX, eyeY, 7.6 * S, 3.4 * S);
    g.fillStyle(0xffffff, eyeAlpha);
    g.fillEllipse(eyeX + facing * 0.8 * S, eyeY, 3.4 * S, 1.6 * S);

    switch (headgear.style) {
      case 'ronin_kasa': {
        g.fillStyle(0x211b14, 1);
        g.lineStyle(2.8, accent, 0.98);
        g.beginPath();
        g.moveTo(hx - 35 * S, hy - 3 * S);
        g.lineTo(hx, hy - 23 * S);
        g.lineTo(hx + 35 * S, hy - 3 * S);
        g.closePath();
        g.fillPath();
        g.strokePath();
        break;
      }
      case 'samurai_kabuto':
      case 'dragon_kabuto': {
        g.fillStyle(0x1b202e, 1);
        g.lineStyle(2.6, accent, 0.98);
        g.beginPath();
        g.arc(hx, hy - 2 * S, 15 * S, Math.PI, 0, false);
        g.lineTo(hx - facing * 20 * S, hy + 8 * S);
        g.lineTo(hx - facing * 14 * S, hy - 2 * S);
        g.closePath();
        g.fillPath();
        g.strokePath();
        g.lineStyle(3.8, accent, 1);
        g.beginPath();
        g.moveTo(hx + facing * 4 * S, hy - 13 * S);
        g.lineTo(hx + facing * 16 * S, hy - 30 * S);
        g.moveTo(hx + facing * 4 * S, hy - 13 * S);
        g.lineTo(hx - facing * 11 * S, hy - (headgear.style === 'dragon_kabuto' ? 34 : 27) * S);
        g.strokePath();
        break;
      }
      case 'oni_mask': {
        g.fillStyle(accent, 0.98);
        g.lineStyle(2, 0xffffff, 0.5);
        g.beginPath();
        g.moveTo(hx + facing * 2 * S, hy + 1 * S);
        g.lineTo(hx + facing * 14 * S, hy + 1 * S);
        g.lineTo(hx + facing * 11 * S, hy + 13 * S);
        g.lineTo(hx + facing * 2 * S, hy + 11 * S);
        g.closePath();
        g.fillPath();
        g.strokePath();
        g.fillStyle(0xf2ece1, 1);
        g.fillTriangle(hx - 2 * S, hy - 10 * S, hx + facing * 5 * S, hy - 26 * S, hx + facing * 7 * S, hy - 10 * S);
        break;
      }
      case 'shinobi_hood': {
        g.fillStyle(0x181f2b, 1);
        g.lineStyle(2.4, accent, 0.92);
        g.beginPath();
        g.arc(hx, hy - 1 * S, 14.5 * S, Math.PI * 0.9, Math.PI * 2.1, false);
        g.lineTo(hx + facing * 12 * S, hy + 12 * S);
        g.lineTo(hx - facing * 12 * S, hy + 12 * S);
        g.closePath();
        g.fillPath();
        g.strokePath();
        g.fillStyle(eyeColor, eyeAlpha);
        g.fillEllipse(eyeX, eyeY, 7.6 * S, 3.2 * S);
        break;
      }
      case 'horned_helm': {
        g.fillStyle(0x1c1c24, 1);
        g.lineStyle(2.6, accent, 1);
        g.fillCircle(hx, hy - 2 * S, 14.2 * S);
        g.strokeCircle(hx, hy - 2 * S, 14.2 * S);
        g.lineStyle(4.8, accent, 1);
        g.beginPath();
        g.moveTo(hx - 4 * S, hy - 12 * S);
        g.lineTo(hx - facing * 19 * S, hy - 30 * S);
        g.moveTo(hx + 5 * S, hy - 12 * S);
        g.lineTo(hx + facing * 21 * S, hy - 28 * S);
        g.strokePath();
        g.fillStyle(eyeColor, eyeAlpha);
        g.fillEllipse(eyeX, eyeY, 7.6 * S, 3.4 * S);
        break;
      }
      case 'void_mask': {
        g.fillStyle(0x171026, 1);
        g.lineStyle(2.8, accent, 1);
        g.fillEllipse(hx + facing * 3 * S, hy + 1 * S, 21 * S, 26 * S);
        g.strokeEllipse(hx + facing * 3 * S, hy + 1 * S, 21 * S, 26 * S);
        g.lineStyle(3, eyeColor, eyeAlpha);
        g.lineBetween(hx + facing * 8 * S, hy - 8 * S, hx + facing * 8 * S, hy + 8 * S);
        break;
      }
      case 'none':
      default: {
        g.lineStyle(4.5 * S, accent, 0.98);
        g.lineBetween(hx - 12 * S, hy - 4 * S, hx + 12 * S, hy - 4 * S + Math.sin(headAngle) * 1.4);
        break;
      }
    }
  }

  private drawWeapon(
    g: Phaser.GameObjects.Graphics,
    hx: number,
    hy: number,
    angle: number,
    weapon: WeaponDef,
    facing: number,
    scale: number
  ): void {
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const nx = -sin;
    const ny = cos;
    const len = weapon.reach * scale * 0.94;
    const bladeCol = hexToNum(weapon.bladeColor, 0xe6f0f7);
    const glowCol = hexToNum(weapon.edgeGlow, 0xffffff);

    // Handle grip
    g.lineStyle(5 * scale, 0x26211d, 1);
    g.lineBetween(hx - cos * 16 * scale, hy - sin * 16 * scale, hx + cos * 6 * scale, hy + sin * 6 * scale);
    // Gold tsuba guard
    g.lineStyle(4 * scale, 0xf2c86b, 1);
    g.lineBetween(
      hx + cos * 5 * scale - nx * 8.5 * scale,
      hy + sin * 5 * scale - ny * 8.5 * scale,
      hx + cos * 5 * scale + nx * 8.5 * scale,
      hy + sin * 5 * scale + ny * 8.5 * scale
    );

    const tipX = hx + cos * len;
    const tipY = hy + sin * len;

    switch (weapon.archetype) {
      case 'katana':
      case 'odachi': {
        const curve = (weapon.archetype === 'odachi' ? 9 : 6) * facing * scale;
        const w = (weapon.archetype === 'odachi' ? 6 : 4.6) * scale;
        g.lineStyle(w + 4, glowCol, 0.35);
        g.beginPath();
        g.moveTo(hx + cos * 5 * scale, hy + sin * 5 * scale);
        g.lineTo(hx + cos * len * 0.5 + nx * curve * 0.6, hy + sin * len * 0.5 + ny * curve * 0.6);
        g.lineTo(tipX + nx * curve, tipY + ny * curve);
        g.strokePath();

        g.lineStyle(w, bladeCol, 1);
        g.beginPath();
        g.moveTo(hx + cos * 5 * scale, hy + sin * 5 * scale);
        g.lineTo(hx + cos * len * 0.5 + nx * curve * 0.6, hy + sin * len * 0.5 + ny * curve * 0.6);
        g.lineTo(tipX + nx * curve, tipY + ny * curve);
        g.strokePath();
        break;
      }
      case 'dual_sai': {
        g.lineStyle(4 * scale, bladeCol, 1);
        g.lineBetween(hx + cos * 5 * scale, hy + sin * 5 * scale, tipX, tipY);
        g.lineStyle(3 * scale, glowCol, 1);
        g.lineBetween(hx + cos * 7 * scale + nx * 7 * scale, hy + sin * 7 * scale + ny * 7 * scale, hx + cos * 22 * scale + nx * 9 * scale, hy + sin * 22 * scale + ny * 9 * scale);
        g.lineBetween(hx + cos * 7 * scale - nx * 7 * scale, hy + sin * 7 * scale - ny * 7 * scale, hx + cos * 22 * scale - nx * 9 * scale, hy + sin * 22 * scale - ny * 9 * scale);
        break;
      }
      case 'naginata': {
        g.lineStyle(5.5 * scale, 0x3b2c22, 1);
        g.lineBetween(hx - cos * 38 * scale, hy - sin * 38 * scale, hx + cos * (len * 0.68), hy + sin * (len * 0.68));
        g.fillStyle(bladeCol, 1);
        g.beginPath();
        g.moveTo(hx + cos * (len * 0.64), hy + sin * (len * 0.64));
        g.lineTo(hx + cos * (len * 0.86) + nx * 11 * facing * scale, hy + sin * (len * 0.86) + ny * 11 * facing * scale);
        g.lineTo(tipX, tipY);
        g.lineTo(hx + cos * (len * 0.68) - nx * 4 * facing * scale, hy + sin * (len * 0.68) - ny * 4 * facing * scale);
        g.closePath();
        g.fillPath();
        g.lineStyle(2.5, glowCol, 0.9);
        g.lineBetween(hx + cos * (len * 0.66), hy + sin * (len * 0.66), tipX, tipY);
        break;
      }
      case 'kusarigama': {
        g.lineStyle(2.8, 0xbcc5d4, 0.95);
        g.lineBetween(hx + cos * 8 * scale, hy + sin * 8 * scale, hx + cos * (len * 0.72), hy + sin * (len * 0.72));
        const sx = hx + cos * (len * 0.72);
        const sy = hy + sin * (len * 0.72);
        g.lineStyle(5.5 * scale, bladeCol, 1);
        g.beginPath();
        g.moveTo(sx, sy);
        g.lineTo(sx + nx * 24 * facing * scale + cos * 12 * scale, sy + ny * 24 * facing * scale + sin * 12 * scale);
        g.lineTo(tipX + nx * 14 * facing * scale, tipY + ny * 14 * facing * scale);
        g.strokePath();
        g.fillStyle(glowCol, 1);
        g.fillCircle(hx + cos * (len * 0.25), hy + sin * (len * 0.25), 5.5 * scale);
        break;
      }
      case 'twin_axes': {
        g.lineStyle(5 * scale, 0x4f3b2c, 1);
        g.lineBetween(hx - cos * 10 * scale, hy - sin * 10 * scale, tipX, tipY);
        g.fillStyle(bladeCol, 1);
        g.lineStyle(2.6, glowCol, 0.95);
        g.beginPath();
        g.moveTo(hx + cos * (len * 0.62), hy + sin * (len * 0.62));
        g.lineTo(hx + cos * (len * 0.96) + nx * 20 * facing * scale, hy + sin * (len * 0.96) + ny * 20 * facing * scale);
        g.lineTo(hx + cos * (len * 0.56) + nx * 18 * facing * scale, hy + sin * (len * 0.56) + ny * 18 * facing * scale);
        g.closePath();
        g.fillPath();
        g.strokePath();
        break;
      }
      case 'shadow_scythe': {
        g.lineStyle(6 * scale, 0x261d36, 1);
        g.lineBetween(hx - cos * 38 * scale, hy - sin * 38 * scale, tipX, tipY);
        g.fillStyle(bladeCol, 1);
        g.lineStyle(3, glowCol, 1);
        g.beginPath();
        g.moveTo(tipX, tipY);
        g.lineTo(tipX - cos * 18 * scale + nx * 30 * facing * scale, tipY - sin * 18 * scale + ny * 30 * facing * scale);
        g.lineTo(tipX - cos * 46 * scale + nx * 48 * facing * scale, tipY - sin * 46 * scale + ny * 48 * facing * scale);
        g.lineTo(tipX - cos * 22 * scale + nx * 14 * facing * scale, tipY - sin * 22 * scale + ny * 14 * facing * scale);
        g.closePath();
        g.fillPath();
        g.strokePath();
        break;
      }
      case 'broadsword': {
        g.fillStyle(bladeCol, 1);
        g.lineStyle(2.6, glowCol, 0.92);
        g.beginPath();
        g.moveTo(hx + cos * 6 * scale + nx * 6 * scale, hy + sin * 6 * scale + ny * 6 * scale);
        g.lineTo(hx + cos * (len * 0.88) + nx * 9 * scale, hy + sin * (len * 0.88) + ny * 9 * scale);
        g.lineTo(tipX, tipY);
        g.lineTo(hx + cos * (len * 0.88) - nx * 9 * scale, hy + sin * (len * 0.88) - ny * 9 * scale);
        g.lineTo(hx + cos * 6 * scale - nx * 6 * scale, hy + sin * 6 * scale - ny * 6 * scale);
        g.closePath();
        g.fillPath();
        g.strokePath();
        break;
      }
    }
  }

  private computeTargetPose(
    state: FighterState,
    frame: number,
    progress: number,
    timeSec: number,
    stance: FighterDef['stance'],
    archetype: WeaponDef['archetype']
  ): void {
    const breath = Math.sin(timeSec * 3.8);
    const tp = this.targetPose;
    const isHeavy = archetype === 'odachi' || archetype === 'broadsword' || archetype === 'shadow_scythe';

    switch (state) {
      case 'IDLE': {
        const lowStance = stance === 'agile' ? 14 : stance === 'iron' ? 6 : 9;
        tp.torsoLean = (stance === 'aggressive' ? 0.22 : stance === 'phantom' ? 0.05 : 0.14) + breath * 0.035;
        tp.pelvisDrop = lowStance + breath * 2.5;
        tp.headTilt = -0.06;
        tp.rShoulder = isHeavy ? -1.05 : -0.45;
        tp.rElbow = isHeavy ? -0.75 : -0.98;
        tp.lShoulder = 0.6;
        tp.lElbow = -1.12;
        tp.weaponAngle = isHeavy ? -1.42 : -0.38 + breath * 0.05;
        tp.rHip = 0.36;
        tp.rKnee = 0.32;
        tp.lHip = -0.4;
        tp.lKnee = 0.28;
        break;
      }
      case 'WALK': {
        const c = Math.sin(timeSec * 14);
        tp.torsoLean = 0.26;
        tp.pelvisDrop = 12 + Math.abs(c) * 4;
        tp.headTilt = -0.14;
        tp.rShoulder = -0.45 + c * 0.3;
        tp.rElbow = -0.82;
        tp.lShoulder = 0.4 - c * 0.35;
        tp.lElbow = -0.95;
        tp.weaponAngle = -0.5;
        tp.rHip = c * 0.68;
        tp.rKnee = Math.max(0.16, -c * 0.48 + 0.25);
        tp.lHip = -c * 0.68;
        tp.lKnee = Math.max(0.16, c * 0.48 + 0.25);
        break;
      }
      case 'CROUCH': {
        tp.torsoLean = 0.42;
        tp.pelvisDrop = 28;
        tp.headTilt = -0.25;
        tp.rShoulder = -0.2;
        tp.rElbow = -1.25;
        tp.lShoulder = 0.5;
        tp.lElbow = -1.3;
        tp.weaponAngle = -0.2;
        tp.rHip = 0.92;
        tp.rKnee = 1.22;
        tp.lHip = -0.52;
        tp.lKnee = 1.12;
        break;
      }
      case 'JUMP': {
        tp.torsoLean = 0.2;
        tp.pelvisDrop = -5;
        tp.headTilt = -0.08;
        tp.rShoulder = -1.25;
        tp.rElbow = -0.6;
        tp.lShoulder = 0.72;
        tp.lElbow = -0.85;
        tp.weaponAngle = -0.95;
        tp.rHip = 0.82;
        tp.rKnee = 0.98;
        tp.lHip = -0.48;
        tp.lKnee = 0.88;
        break;
      }
      case 'ROLL_EVADE': {
        const spin = progress * Math.PI * 2;
        tp.torsoLean = 0.9 + Math.sin(spin) * 0.4;
        tp.pelvisDrop = 34;
        tp.headTilt = 0.42;
        tp.rShoulder = 0.85;
        tp.rElbow = -1.6;
        tp.lShoulder = 0.62;
        tp.lElbow = -1.5;
        tp.weaponAngle = 0.85;
        tp.rHip = 1.15;
        tp.rKnee = 1.48;
        tp.lHip = 0.88;
        tp.lKnee = 1.38;
        break;
      }
      case 'THROW_BLADE': {
        const flick = progress > 0.3;
        tp.torsoLean = flick ? 0.4 : -0.18;
        tp.pelvisDrop = 14;
        tp.headTilt = -0.14;
        tp.rShoulder = flick ? 1.52 : -0.8;
        tp.rElbow = flick ? -0.05 : -1.1;
        tp.lShoulder = flick ? -0.5 : 0.75;
        tp.lElbow = -0.6;
        tp.weaponAngle = -0.85;
        tp.rHip = 0.56;
        tp.rKnee = 0.3;
        tp.lHip = -0.52;
        tp.lKnee = 0.25;
        break;
      }
      case 'SLASH_1': {
        const swing = progress < 0.28 ? -1 : progress < 0.62 ? 1.18 : 0.78;
        tp.torsoLean = swing * 0.42;
        tp.pelvisDrop = 16;
        tp.headTilt = -0.18;
        tp.rShoulder = swing < 0 ? 2.15 : 1.32;
        tp.rElbow = swing < 0 ? -1.15 : -0.08;
        tp.lShoulder = -0.55;
        tp.lElbow = -0.85;
        tp.weaponAngle = swing < 0 ? -1.25 : 0.32;
        tp.rHip = 0.66;
        tp.rKnee = 0.3;
        tp.lHip = -0.6;
        tp.lKnee = 0.25;
        break;
      }
      case 'SLASH_2': {
        const swing = progress < 0.28 ? 1 : -1;
        tp.torsoLean = swing < 0 ? 0.46 : -0.08;
        tp.pelvisDrop = 18;
        tp.headTilt = -0.14;
        tp.rShoulder = swing > 0 ? 0.3 : 2.18;
        tp.rElbow = swing > 0 ? -1.25 : -0.05;
        tp.lShoulder = 0.75;
        tp.lElbow = -0.7;
        tp.weaponAngle = swing > 0 ? -0.95 : 0.48;
        tp.rHip = 0.68;
        tp.rKnee = 0.28;
        tp.lHip = -0.64;
        tp.lKnee = 0.32;
        break;
      }
      case 'SLASH_3':
      case 'HEAVY_SLASH': {
        const windup = progress < 0.34;
        tp.torsoLean = windup ? -0.32 : 0.62;
        tp.pelvisDrop = windup ? 8 : 22;
        tp.headTilt = windup ? 0.12 : -0.28;
        tp.rShoulder = windup ? 2.75 : 1.0;
        tp.rElbow = windup ? -0.95 : -0.02;
        tp.lShoulder = windup ? 2.1 : 0.4;
        tp.lElbow = -0.4;
        tp.weaponAngle = windup ? -1.15 : 0.42;
        tp.rHip = windup ? 0.2 : 0.86;
        tp.rKnee = 0.35;
        tp.lHip = -0.7;
        tp.lKnee = 0.22;
        break;
      }
      case 'LUNGE_THRUST': {
        const stab = progress >= 0.2 && progress <= 0.72;
        tp.torsoLean = stab ? 0.78 : -0.2;
        tp.pelvisDrop = stab ? 26 : 12;
        tp.headTilt = -0.24;
        tp.rShoulder = stab ? 1.56 : 0.25;
        tp.rElbow = stab ? 0.0 : -1.35;
        tp.lShoulder = stab ? -0.95 : 0.6;
        tp.lElbow = -0.45;
        tp.weaponAngle = stab ? 0.02 : -0.15;
        tp.rHip = stab ? 0.96 : 0.3;
        tp.rKnee = stab ? 0.35 : 0.35;
        tp.lHip = stab ? -0.92 : -0.35;
        tp.lKnee = 0.15;
        break;
      }
      case 'SPIN_CLEAVE': {
        const spin = progress * Math.PI * 2;
        tp.torsoLean = Math.sin(spin) * 0.48;
        tp.pelvisDrop = 18;
        tp.headTilt = -0.15;
        tp.rShoulder = 1.4 + Math.cos(spin) * 0.95;
        tp.rElbow = -0.08;
        tp.lShoulder = -0.6;
        tp.lElbow = -0.8;
        tp.weaponAngle = 0.35;
        tp.rHip = 0.62;
        tp.rKnee = 0.36;
        tp.lHip = -0.58;
        tp.lKnee = 0.32;
        break;
      }
      case 'UPPER_RISER': {
        const rise = progress >= 0.24;
        tp.torsoLean = rise ? -0.32 : 0.5;
        tp.pelvisDrop = rise ? -8 : 28;
        tp.headTilt = rise ? -0.28 : 0.2;
        tp.rShoulder = rise ? 2.85 : 0.25;
        tp.rElbow = rise ? -0.12 : -0.9;
        tp.lShoulder = rise ? -0.5 : 0.6;
        tp.lElbow = -0.7;
        tp.weaponAngle = rise ? -0.12 : 0.6;
        tp.rHip = rise ? 0.68 : 0.85;
        tp.rKnee = rise ? 0.78 : 1.05;
        tp.lHip = rise ? -0.32 : -0.55;
        tp.lKnee = rise ? 0.6 : 0.85;
        break;
      }
      case 'LOW_SWEEP_SLASH': {
        const slash = progress >= 0.24 && progress <= 0.72;
        tp.torsoLean = slash ? 0.58 : 0.15;
        tp.pelvisDrop = 34;
        tp.headTilt = -0.2;
        tp.rShoulder = slash ? 0.78 : -0.25;
        tp.rElbow = slash ? -0.05 : -1.1;
        tp.lShoulder = -0.45;
        tp.lElbow = -0.8;
        tp.weaponAngle = slash ? 0.55 : -0.4;
        tp.rHip = 0.96;
        tp.rKnee = 0.65;
        tp.lHip = -0.85;
        tp.lKnee = 1.05;
        break;
      }
      case 'KICK': {
        const ext = progress >= 0.22 && progress <= 0.72;
        tp.torsoLean = ext ? -0.44 : -0.14;
        tp.pelvisDrop = 8;
        tp.headTilt = 0.18;
        tp.rShoulder = -0.7;
        tp.rElbow = -0.9;
        tp.lShoulder = 0.75;
        tp.lElbow = -1.0;
        tp.weaponAngle = -0.5;
        tp.rHip = ext ? 1.72 : 0.88;
        tp.rKnee = ext ? 0.02 : 1.0;
        tp.lHip = -0.22;
        tp.lKnee = 0.18;
        break;
      }
      case 'SPIN_KICK': {
        const ext = progress >= 0.22 && progress <= 0.76;
        tp.torsoLean = ext ? -0.68 : 0.35;
        tp.pelvisDrop = ext ? -2 : 14;
        tp.headTilt = 0.22;
        tp.rShoulder = -1.1;
        tp.rElbow = -0.6;
        tp.lShoulder = 0.8;
        tp.lElbow = -0.7;
        tp.weaponAngle = -0.9;
        tp.rHip = ext ? 2.02 : 0.9;
        tp.rKnee = ext ? 0.0 : 1.1;
        tp.lHip = -0.45;
        tp.lKnee = 0.5;
        break;
      }
      case 'SWEEP_KICK': {
        const ext = progress >= 0.2 && progress <= 0.72;
        tp.torsoLean = ext ? -0.52 : 0.2;
        tp.pelvisDrop = 36;
        tp.headTilt = 0.18;
        tp.rShoulder = -0.6;
        tp.rElbow = -1.0;
        tp.lShoulder = 0.9;
        tp.lElbow = -0.35;
        tp.weaponAngle = -0.8;
        tp.rHip = ext ? 1.38 : 0.85;
        tp.rKnee = ext ? 0.0 : 1.25;
        tp.lHip = -0.85;
        tp.lKnee = 1.45;
        break;
      }
      case 'INTRO_POSE': {
        const draw = Math.sin(timeSec * 2.4) * 0.1;
        tp.torsoLean = 0.08;
        tp.pelvisDrop = 10;
        tp.headTilt = -0.06;
        tp.rShoulder = 1.45 + draw;
        tp.rElbow = -0.55;
        tp.lShoulder = 0.35;
        tp.lElbow = -1.15;
        tp.weaponAngle = -0.65;
        tp.rHip = 0.34;
        tp.rKnee = 0.26;
        tp.lHip = -0.36;
        tp.lKnee = 0.24;
        break;
      }
      case 'TAUNT_BOOT': {
        const stomp = Math.sin(timeSec * 8.5) > 0.2;
        tp.torsoLean = -0.18;
        tp.pelvisDrop = 6;
        tp.headTilt = 0.2;
        tp.rShoulder = -0.8;
        tp.rElbow = -1.35;
        tp.lShoulder = 0.6;
        tp.lElbow = -1.35;
        tp.weaponAngle = -1.25;
        tp.rHip = stomp ? 1.2 : 0.55;
        tp.rKnee = stomp ? 0.25 : 0.55;
        tp.lHip = -0.2;
        tp.lKnee = 0.12;
        break;
      }
      case 'TAUNT_FLICK': {
        const flick = Math.sin(timeSec * 6.5) > 0;
        tp.torsoLean = -0.08;
        tp.pelvisDrop = 5;
        tp.headTilt = 0.14;
        tp.rShoulder = flick ? 2.1 : 0.9;
        tp.rElbow = flick ? -0.2 : -1.25;
        tp.lShoulder = -0.35;
        tp.lElbow = -1.35;
        tp.weaponAngle = flick ? 0.6 : -1.0;
        tp.rHip = 0.25;
        tp.rKnee = 0.14;
        tp.lHip = -0.3;
        tp.lKnee = 0.12;
        break;
      }
      case 'TAUNT_BOW': {
        const dip = Math.sin(timeSec * 4.5);
        tp.torsoLean = 0.55 + dip * 0.28;
        tp.pelvisDrop = 10;
        tp.headTilt = 0.25;
        tp.rShoulder = 0.55;
        tp.rElbow = -0.15;
        tp.lShoulder = 0.45;
        tp.lElbow = -1.25;
        tp.weaponAngle = 1.15; // blade planted into floor next to loser!
        tp.rHip = 0.28;
        tp.rKnee = 0.2;
        tp.lHip = -0.28;
        tp.lKnee = 0.18;
        break;
      }
      case 'AIR_STRIKE': {
        const strike = progress > 0.22;
        tp.torsoLean = strike ? 0.56 : -0.26;
        tp.pelvisDrop = -4;
        tp.headTilt = -0.18;
        tp.rShoulder = strike ? 1.1 : 2.65;
        tp.rElbow = strike ? -0.04 : -0.8;
        tp.lShoulder = -0.6;
        tp.lElbow = -0.7;
        tp.weaponAngle = strike ? 0.45 : -1.05;
        tp.rHip = 0.88;
        tp.rKnee = 0.92;
        tp.lHip = -0.52;
        tp.lKnee = 0.78;
        break;
      }
      case 'SPECIAL_ART': {
        const dash = progress >= 0.2 && progress <= 0.75;
        tp.torsoLean = dash ? 0.72 : -0.22;
        tp.pelvisDrop = dash ? 24 : 16;
        tp.headTilt = -0.28;
        tp.rShoulder = dash ? 1.52 : -1.2;
        tp.rElbow = dash ? 0 : -1.35;
        tp.lShoulder = dash ? -0.7 : 0.95;
        tp.lElbow = -0.6;
        tp.weaponAngle = dash ? 0.18 : -0.85;
        tp.rHip = dash ? 0.92 : 0.5;
        tp.rKnee = 0.4;
        tp.lHip = dash ? -0.82 : -0.45;
        tp.lKnee = 0.25;
        break;
      }
      case 'BLOCK': {
        tp.torsoLean = -0.1;
        tp.pelvisDrop = 16;
        tp.headTilt = 0.05;
        tp.rShoulder = 1.28;
        tp.rElbow = -1.25;
        tp.lShoulder = 0.95;
        tp.lElbow = -1.35;
        tp.weaponAngle = -1.55;
        tp.rHip = 0.44;
        tp.rKnee = 0.4;
        tp.lHip = -0.44;
        tp.lKnee = 0.35;
        break;
      }
      case 'PARRY_STUN': {
        tp.torsoLean = -0.48;
        tp.pelvisDrop = 14;
        tp.headTilt = -0.35;
        tp.rShoulder = -0.92;
        tp.rElbow = -0.4;
        tp.lShoulder = 1.25;
        tp.lElbow = -0.5;
        tp.weaponAngle = -1.3;
        tp.rHip = 0.35;
        tp.rKnee = 0.3;
        tp.lHip = -0.58;
        tp.lKnee = 0.4;
        break;
      }
      case 'HIT_STUN': {
        tp.torsoLean = -0.4;
        tp.pelvisDrop = 12;
        tp.headTilt = -0.42;
        tp.rShoulder = -0.5;
        tp.rElbow = -0.8;
        tp.lShoulder = 0.3;
        tp.lElbow = -0.6;
        tp.weaponAngle = -0.9;
        tp.rHip = 0.2;
        tp.rKnee = 0.32;
        tp.lHip = -0.38;
        tp.lKnee = 0.3;
        break;
      }
      case 'KNOCKDOWN':
      case 'DEFEATED': {
        tp.torsoLean = -1.42;
        tp.pelvisDrop = 54;
        tp.headTilt = -0.2;
        tp.rShoulder = -0.6;
        tp.rElbow = -0.35;
        tp.lShoulder = 0.4;
        tp.lElbow = -0.3;
        tp.weaponAngle = -0.8;
        tp.rHip = -0.2;
        tp.rKnee = 0.15;
        tp.lHip = -0.1;
        tp.lKnee = 0.1;
        break;
      }
      case 'GET_UP': {
        tp.torsoLean = 0.32;
        tp.pelvisDrop = 24;
        tp.headTilt = -0.1;
        tp.rShoulder = -0.2;
        tp.rElbow = -0.8;
        tp.lShoulder = 0.4;
        tp.lElbow = -0.9;
        tp.weaponAngle = -0.5;
        tp.rHip = 0.85;
        tp.rKnee = 1.05;
        tp.lHip = -0.25;
        tp.lKnee = 0.55;
        break;
      }
      case 'FINISHER_EXECUTION': {
        const beat = progress;
        if (beat < 0.35) {
          // Sprint crouch dash posture
          tp.torsoLean = 0.68;
          tp.pelvisDrop = 22;
          tp.rShoulder = -0.95;
          tp.rElbow = -0.5;
          tp.lShoulder = 0.7;
          tp.lElbow = -0.9;
          tp.weaponAngle = -1.2;
          tp.rHip = Math.sin(timeSec * 28) * 0.75;
          tp.rKnee = 0.45;
          tp.lHip = -tp.rHip;
          tp.lKnee = 0.45;
        } else if (beat < 0.65) {
          // Razor horizontal decapitation cleave
          tp.torsoLean = 0.7;
          tp.pelvisDrop = 20;
          tp.rShoulder = 1.5;
          tp.rElbow = 0;
          tp.lShoulder = -0.6;
          tp.lElbow = -0.5;
          tp.weaponAngle = 0.08;
          tp.rHip = 0.82;
          tp.rKnee = 0.32;
          tp.lHip = -0.78;
          tp.lKnee = 0.25;
        } else {
          // Cold Samurai sheathing stance
          tp.torsoLean = 0.06;
          tp.pelvisDrop = 10;
          tp.rShoulder = 0.25;
          tp.rElbow = -1.5;
          tp.lShoulder = 0.45;
          tp.lElbow = -1.2;
          tp.weaponAngle = -1.15;
          tp.rHip = 0.3;
          tp.rKnee = 0.2;
          tp.lHip = -0.32;
          tp.lKnee = 0.18;
        }
        tp.headTilt = -0.14;
        break;
      }
      case 'FINISHER_VICTIM': {
        const kneel = progress > 0.62;
        tp.torsoLean = kneel ? -1.1 : -0.2;
        tp.pelvisDrop = kneel ? 44 : 26;
        tp.headTilt = -0.25;
        tp.rShoulder = -0.6;
        tp.rElbow = -0.4;
        tp.lShoulder = 0.3;
        tp.lElbow = -0.5;
        tp.weaponAngle = -1.1;
        tp.rHip = kneel ? 0.85 : 0.4;
        tp.rKnee = kneel ? 1.2 : 0.85;
        tp.lHip = kneel ? -0.45 : -0.3;
        tp.lKnee = kneel ? 1.0 : 0.8;
        break;
      }
      case 'VICTORY': {
        tp.torsoLean = -0.05;
        tp.pelvisDrop = 4 + breath * 1.5;
        tp.headTilt = -0.1;
        tp.rShoulder = 1.95;
        tp.rElbow = -0.35;
        tp.lShoulder = 0.2;
        tp.lElbow = -1.2;
        tp.weaponAngle = -0.5;
        tp.rHip = 0.22;
        tp.rKnee = 0.14;
        tp.lHip = -0.26;
        tp.lKnee = 0.12;
        break;
      }
    }
    void frame;
  }
}
