import Phaser from 'phaser';
import type {
  ArmorDef,
  FighterDef,
  FighterState,
  HeadgearDef,
  InputState,
  MoveId,
  WeaponDef
} from '@/types/GameTypes';
import { getMoveData, getTotalFrames, type MoveData } from '@/combat/MoveSet';
import { SkeletonRig } from '@/combat/SkeletonRig';
import { COMBAT_TIMING, DISPLAY_CONFIG } from '@/config/GameConfig';

export interface FighterCallbacks {
  onAttackSwing: (fighter: FighterEntity, move: MoveData) => void;
  onJump: (fighter: FighterEntity) => void;
  onRoll: (fighter: FighterEntity) => void;
  onThrowBlade: (fighter: FighterEntity) => void;
  onSpecialStart: (fighter: FighterEntity) => void;
  onFinisherStart: (fighter: FighterEntity) => void;
}

const GRAVITY = 2150;
const JUMP_VELOCITY = -820;
const BASE_MOVE_SPEED = 310;
const ROLL_SPEED = 560;
const ROLL_FRAMES = 22;
const KNOCKDOWN_FRAMES = 34;
const GET_UP_FRAMES = 14;
const PARRY_STUN_FRAMES = 36;
const BASE_PARRY_WINDOW = 11;

export class FighterEntity {
  public readonly id: 'player' | 'enemy';
  public readonly def: FighterDef;
  public readonly weapon: WeaponDef;
  public readonly headgear: HeadgearDef;
  public readonly armor: ArmorDef;
  public readonly rig: SkeletonRig;

  public x: number;
  public y: number;
  public vx = 0;
  public vy = 0;
  public facing: number;

  public maxHp: number;
  public hp: number;
  public energy = 45; // 0..100 for Special Art
  public bladeAmmo = 3; // regenerating throwing blades!
  public maxBladeAmmo = 3;
  private bladeRechargeTimer = 0;
  public comboCount = 0;
  public comboTimer = 0;

  public state: FighterState = 'IDLE';
  public stateFrame = 0;
  public activeMove: MoveData | null = null;
  public hitAppliedThisSwing = false;
  public damageMult: number;
  public moveSpeed: number;
  public defense: number;
  public parryWindowFrames: number;
  public critChance: number;
  public energyGainMult: number;
  public weaponLevel: number;
  public burnTimer = 0;
  public chillTimer = 0;
  public poisonTimer = 0;
  public dotTickTimer = 0;
  private consecutiveHitsTaken = 0;
  private hitDecayTimer = 0;
  private wakeupIframes = 0;

  private stunDurationFrames = 0;
  private slashBufferFrames = 0;
  private kickBufferFrames = 0;
  private specialBufferFrames = 0;

  constructor(params: {
    scene: Phaser.Scene;
    id: 'player' | 'enemy';
    x: number;
    facing: number;
    def: FighterDef;
    weapon: WeaponDef;
    headgear: HeadgearDef;
    armor: ArmorDef;
    hpOverride?: number;
    damageMultOverride?: number;
    weaponLevel?: number;
  }) {
    this.id = params.id;
    this.def = params.def;
    this.weaponLevel = Math.max(1, Math.min(5, params.weaponLevel ?? 1));
    const lvBonus = this.weaponLevel - 1;
    // Apply Blacksmith upgrade scaling cleanly without mutating shared catalog!
    this.weapon = {
      ...params.weapon,
      damage: Math.round(params.weapon.damage * (1 + lvBonus * 0.1)),
      speed: params.weapon.speed * (1 + lvBonus * 0.03),
      critChance: params.weapon.critChance + lvBonus * 0.02
    };
    this.headgear = params.headgear;
    this.armor = params.armor;
    this.x = params.x;
    this.y = DISPLAY_CONFIG.ARENA_FLOOR_Y;
    this.facing = params.facing;

    const passive = params.def.passiveBonus;
    this.maxHp =
      params.hpOverride ??
      Math.round(
        1000 +
          params.armor.maxHpBonus +
          params.headgear.maxHpBonus +
          (passive.hpBonus ?? 0)
      );
    this.hp = this.maxHp;

    this.damageMult = (passive.damageMult ?? 1) * (params.damageMultOverride ?? 1);
    this.moveSpeed =
      BASE_MOVE_SPEED *
      (1 + params.armor.moveSpeedBonus) *
      (passive.speedMult ?? 1);
    this.defense = params.armor.defense + params.headgear.defense;
    this.parryWindowFrames =
      BASE_PARRY_WINDOW +
      params.headgear.parryBonus +
      (passive.parryFramesBonus ?? 0);
    this.critChance = this.weapon.critChance + (passive.critBonus ?? 0);
    this.energyGainMult =
      this.weapon.energyGain *
      (1 + params.armor.energyGainBonus) *
      (passive.energyMult ?? 1);

    this.rig = new SkeletonRig(params.scene, params.id === 'player' ? 22 : 20);
    this.rig.resetCloth(this.x, this.y, this.facing);
  }

  public isGrounded(): boolean {
    return this.y >= DISPLAY_CONFIG.ARENA_FLOOR_Y - 1;
  }

  public isInvulnerable(): boolean {
    return (
      this.wakeupIframes > 0 ||
      (this.state === 'ROLL_EVADE' && this.stateFrame >= 1 && this.stateFrame <= 18) ||
      this.state === 'KNOCKDOWN' ||
      this.state === 'GET_UP' ||
      this.state === 'FINISHER_EXECUTION' ||
      this.state === 'DEFEATED'
    );
  }

  public isInParryWindow(): boolean {
    return this.state === 'BLOCK' && this.stateFrame < this.parryWindowFrames;
  }

  public isAttackActive(): boolean {
    if (!this.activeMove) return false;
    return (
      this.stateFrame >= this.activeMove.startupFrames &&
      this.stateFrame < this.activeMove.startupFrames + this.activeMove.activeFrames
    );
  }

  public getMoveProgress(): number {
    if (this.state === 'ROLL_EVADE') return Math.min(1, this.stateFrame / ROLL_FRAMES);
    if (!this.activeMove) return 0;
    return Math.min(1, this.stateFrame / getTotalFrames(this.activeMove));
  }

  public setState(next: FighterState, moveId?: MoveId): void {
    this.state = next;
    this.stateFrame = 0;
    this.hitAppliedThisSwing = false;
    if (moveId) {
      this.activeMove = getMoveData(this.weapon.archetype, moveId);
      // Apply weapon speed stat
      const spd = Math.max(0.72, Math.min(1.38, this.weapon.speed));
      this.activeMove = {
        ...this.activeMove,
        startupFrames: Math.max(3, Math.round(this.activeMove.startupFrames / spd)),
        recoveryFrames: Math.max(5, Math.round(this.activeMove.recoveryFrames / spd))
      };
    } else if (
      next !== 'FINISHER_EXECUTION' &&
      next !== 'FINISHER_VICTIM'
    ) {
      this.activeMove = null;
    }
  }

  public applyHitReaction(
    damage: number,
    knockbackX: number,
    knockbackY: number,
    hitStunFrames: number,
    attackerFacing: number,
    isHeavy: boolean
  ): void {
    const mitigation = 1 - Math.min(0.45, this.defense / 120);
    const finalDmg = Math.max(4, Math.round(damage * mitigation));
    this.hp = Math.max(0, this.hp - finalDmg);
    this.rig.triggerHitFlash(isHeavy ? 0.14 : 0.08);
    this.gainEnergy(6);

    if (this.hp <= 0) {
      this.vx = attackerFacing * Math.max(240, knockbackX * 0.9);
      this.vy = -220;
      this.setState('DEFEATED');
      return;
    }

    this.consecutiveHitsTaken += 1;
    this.hitDecayTimer = 1.65;

    // Auto-break infinite stunlock: 3rd consecutive hit pushes defender safely clear!
    const pushScale = this.consecutiveHitsTaken >= 3 ? 1.65 : this.consecutiveHitsTaken === 2 ? 1.25 : 1.0;
    this.vx = attackerFacing * Math.max(knockbackX * pushScale, this.consecutiveHitsTaken >= 3 ? 420 : 0);

    if (this.consecutiveHitsTaken >= 3 && this.isGrounded()) {
      this.vy = -195;
      this.consecutiveHitsTaken = 0;
      this.setState('KNOCKDOWN');
      return;
    }

    if (knockbackY < -100 && isHeavy) {
      this.vy = knockbackY;
      this.consecutiveHitsTaken = 0;
      this.setState('KNOCKDOWN');
    } else {
      // Fair decaying hitstun so player always gets a clear block/roll escape window!
      const maxStun = this.id === 'player' ? 12 : 16;
      const decayed = Math.max(5, hitStunFrames - (this.consecutiveHitsTaken - 1) * 4);
      this.stunDurationFrames = Math.min(maxStun, decayed);
      this.setState('HIT_STUN');
    }
  }

  public applyParried(): void {
    this.vx = -this.facing * 240;
    this.stunDurationFrames = PARRY_STUN_FRAMES;
    this.rig.triggerHitFlash(0.12);
    this.setState('PARRY_STUN');
  }

  public gainEnergy(amount: number): void {
    this.energy = Phaser.Math.Clamp(this.energy + amount, 0, 100);
  }

  public fixedUpdate(
    input: InputState,
    opponent: FighterEntity,
    arenaMinX: number,
    arenaMaxX: number,
    callbacks: FighterCallbacks
  ): void {
    const dt = COMBAT_TIMING.FIXED_DT_MS / 1000;
    this.stateFrame += 1;

    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) {
        this.comboCount = 0;
      }
    }

    // Regenerate throwing blades steadily
    if (this.bladeAmmo < this.maxBladeAmmo) {
      this.bladeRechargeTimer += dt;
      if (this.bladeRechargeTimer >= 3.2) {
        this.bladeRechargeTimer = 0;
        this.bladeAmmo += 1;
      }
    }

    // Decay hitstun combo counter & wakeup mercy i-frames
    if (this.wakeupIframes > 0) this.wakeupIframes -= 1;
    if (this.hitDecayTimer > 0) {
      this.hitDecayTimer -= dt;
      if (this.hitDecayTimer <= 0) this.consecutiveHitsTaken = 0;
    }

    // Elemental status effect timers (Chill slows movement)
    if (this.chillTimer > 0) this.chillTimer = Math.max(0, this.chillTimer - dt);
    if (this.burnTimer > 0) this.burnTimer = Math.max(0, this.burnTimer - dt);
    if (this.poisonTimer > 0) this.poisonTimer = Math.max(0, this.poisonTimer - dt);

    const speedFactor = this.chillTimer > 0 ? 0.66 : 1.0;

    // 8-frame input buffering for responsive touchscreen combos
    if (input.slashPressed) this.slashBufferFrames = 8;
    else if (this.slashBufferFrames > 0) this.slashBufferFrames -= 1;
    if (input.kickPressed) this.kickBufferFrames = 8;
    else if (this.kickBufferFrames > 0) this.kickBufferFrames -= 1;
    if (input.specialPressed) this.specialBufferFrames = 8;
    else if (this.specialBufferFrames > 0) this.specialBufferFrames -= 1;

    const wantSlash = this.slashBufferFrames > 0;
    const wantKick = this.kickBufferFrames > 0;
    const wantSpecial = this.specialBufferFrames > 0;

    // Auto-face opponent when neutral
    if (
      this.state === 'IDLE' ||
      this.state === 'WALK' ||
      this.state === 'CROUCH' ||
      this.state === 'BLOCK'
    ) {
      this.facing = opponent.x >= this.x ? 1 : -1;
    }

    // Handle Finisher / Intro / Taunt / Victory / Defeat lock states
    if (
      this.state === 'FINISHER_EXECUTION' ||
      this.state === 'FINISHER_VICTIM' ||
      this.state === 'INTRO_POSE' ||
      this.state === 'TAUNT_BOOT' ||
      this.state === 'TAUNT_FLICK' ||
      this.state === 'TAUNT_BOW' ||
      this.state === 'VICTORY' ||
      this.state === 'DEFEATED'
    ) {
      this.vx *= 0.86;
      this.integratePhysics(dt, arenaMinX, arenaMaxX);
      return;
    }

    // Handle Finisher launch from neutral
    const canStartNeutral =
      this.state === 'IDLE' ||
      this.state === 'WALK' ||
      this.state === 'CROUCH' ||
      this.state === 'BLOCK';

    if (input.finisherPressed && canStartNeutral && opponent.hp / opponent.maxHp <= COMBAT_TIMING.FINISHER_HP_THRESHOLD && opponent.hp > 0) {
      callbacks.onFinisherStart(this);
      this.clearBuffers();
      return;
    }

    // State-specific logic
    switch (this.state) {
      case 'IDLE':
      case 'WALK':
      case 'CROUCH': {
        if (wantSpecial && this.energy >= 100) {
          this.energy = 0;
          this.setState('SPECIAL_ART', 'SPECIAL_ART');
          this.vx = this.facing * (this.activeMove?.forwardStepVel ?? 420);
          callbacks.onSpecialStart(this);
          this.clearBuffers();
        } else if (wantSlash) {
          // Directional Slash Moves (Shadow Fight style!)
          const relX = input.moveX * this.facing;
          let moveId: MoveId = 'SLASH_1';
          if (input.moveY < -0.35) moveId = 'UPPER_RISER';
          else if (input.moveY > 0.35) moveId = 'LOW_SWEEP_SLASH';
          else if (relX > 0.35) moveId = 'LUNGE_THRUST';
          else if (relX < -0.35) moveId = 'SPIN_CLEAVE';
          this.setState(moveId, moveId);
          this.vx = this.facing * (this.activeMove?.forwardStepVel ?? 140);
          if (this.activeMove) callbacks.onAttackSwing(this, this.activeMove);
          this.clearBuffers();
        } else if (wantKick) {
          // Directional Kick Moves!
          const relX = input.moveX * this.facing;
          let moveId: MoveId = 'KICK';
          if (input.moveY > 0.35) moveId = 'SWEEP_KICK';
          else if (relX > 0.35) moveId = 'SPIN_KICK';
          this.setState(moveId, moveId);
          this.vx = this.facing * (this.activeMove?.forwardStepVel ?? 170);
          if (this.activeMove) callbacks.onAttackSwing(this, this.activeMove);
          this.clearBuffers();
        } else if (input.throwPressed && this.bladeAmmo > 0) {
          this.bladeAmmo -= 1;
          this.setState('THROW_BLADE');
          this.vx = -this.facing * 90;
          callbacks.onThrowBlade(this);
        } else if (input.blockHeld) {
          this.setState('BLOCK');
          this.vx *= 0.55;
        } else if (input.rollPressed) {
          this.setState('ROLL_EVADE');
          const dir = Math.abs(input.moveX) > 0.2 ? Math.sign(input.moveX) : this.facing;
          this.vx = dir * ROLL_SPEED;
          callbacks.onRoll(this);
        } else if (input.jumpPressed && this.isGrounded()) {
          this.vy = JUMP_VELOCITY;
          this.vx = input.moveX * this.moveSpeed * 1.1;
          this.setState('JUMP');
          callbacks.onJump(this);
        } else if (input.moveY > 0.55) {
          this.setState('CROUCH');
          this.vx *= 0.65;
        } else if (Math.abs(input.moveX) > 0.14) {
          this.setState('WALK');
          this.vx = input.moveX * this.moveSpeed * speedFactor;
        } else {
          if (this.state !== 'IDLE') this.setState('IDLE');
          this.vx *= 0.7;
        }
        break;
      }

      case 'BLOCK': {
        this.vx *= 0.68;
        if (!input.blockHeld) {
          this.setState('IDLE');
        } else if (wantSlash) {
          this.setState('SLASH_1', 'SLASH_1');
          this.vx = this.facing * (this.activeMove?.forwardStepVel ?? 140);
          if (this.activeMove) callbacks.onAttackSwing(this, this.activeMove);
          this.clearBuffers();
        }
        break;
      }

      case 'JUMP': {
        this.vx += input.moveX * 9;
        this.vx = Phaser.Math.Clamp(this.vx, -this.moveSpeed * 1.15, this.moveSpeed * 1.15);
        if (wantSlash) {
          this.setState('AIR_STRIKE', 'AIR_STRIKE');
          this.vx = this.facing * (this.activeMove?.forwardStepVel ?? 220);
          if (this.activeMove) callbacks.onAttackSwing(this, this.activeMove);
          this.clearBuffers();
        } else if (this.isGrounded() && this.vy >= 0) {
          this.setState('IDLE');
        }
        break;
      }

      case 'ROLL_EVADE': {
        this.vx *= 0.94;
        if (this.stateFrame >= ROLL_FRAMES) {
          this.setState('IDLE');
        }
        break;
      }

      case 'THROW_BLADE': {
        this.vx *= 0.85;
        if (this.stateFrame >= 16) {
          this.setState('IDLE');
        }
        break;
      }

      case 'SLASH_1':
      case 'SLASH_2':
      case 'SLASH_3':
      case 'HEAVY_SLASH':
      case 'LUNGE_THRUST':
      case 'SPIN_CLEAVE':
      case 'UPPER_RISER':
      case 'LOW_SWEEP_SLASH':
      case 'KICK':
      case 'SPIN_KICK':
      case 'SWEEP_KICK':
      case 'AIR_STRIKE':
      case 'SPECIAL_ART': {
        const move = this.activeMove;
        if (!move) {
          this.setState('IDLE');
          break;
        }

        if (this.stateFrame === move.startupFrames) {
          this.vx = this.facing * move.forwardStepVel * 0.65;
        } else {
          this.vx *= this.state === 'AIR_STRIKE' ? 0.96 : 0.84;
        }

        // Combo cancel window during late active / early recovery
        if (
          move.cancelToNext &&
          wantSlash &&
          this.stateFrame >= move.startupFrames + move.activeFrames - 1 &&
          this.stateFrame <= move.startupFrames + move.activeFrames + 10
        ) {
          this.setState(move.cancelToNext, move.cancelToNext);
          this.vx = this.facing * (this.activeMove?.forwardStepVel ?? 185);
          if (this.activeMove) callbacks.onAttackSwing(this, this.activeMove);
          this.clearBuffers();
          break;
        }

        if (this.stateFrame >= getTotalFrames(move)) {
          this.setState(this.isGrounded() ? 'IDLE' : 'JUMP');
          this.clearBuffers();
        }
        break;
      }

      case 'HIT_STUN':
      case 'PARRY_STUN': {
        this.vx *= 0.86;
        // Player ESCAPE / COMBO BREAKER: roll or raise block cleanly to escape enemy pressure!
        if (this.state === 'HIT_STUN' && this.stateFrame >= 4) {
          if (input.rollPressed) {
            this.consecutiveHitsTaken = 0;
            this.setState('ROLL_EVADE');
            const dir = Math.abs(input.moveX) > 0.2 ? Math.sign(input.moveX) : -this.facing;
            this.vx = dir * (ROLL_SPEED * 1.15);
            callbacks.onRoll(this);
            this.clearBuffers();
            break;
          }
          if (input.blockHeld && this.stateFrame >= 6) {
            this.consecutiveHitsTaken = 0;
            this.setState('BLOCK');
            this.vx *= 0.4;
            this.clearBuffers();
            break;
          }
        }
        if (this.stateFrame >= this.stunDurationFrames) {
          this.setState('IDLE');
          this.clearBuffers();
        }
        break;
      }

      case 'KNOCKDOWN': {
        this.vx *= 0.9;
        if (this.isGrounded() && this.stateFrame >= KNOCKDOWN_FRAMES) {
          this.setState('GET_UP');
        }
        break;
      }

      case 'GET_UP': {
        this.vx *= 0.8;
        if (this.stateFrame >= GET_UP_FRAMES) {
          this.wakeupIframes = 18; // mercy i-frames on wakeup so AI can't loop-hit you!
          this.consecutiveHitsTaken = 0;
          this.setState('IDLE');
          this.clearBuffers();
        }
        break;
      }
    }

    this.integratePhysics(dt, arenaMinX, arenaMaxX);
  }

  private clearBuffers(): void {
    this.slashBufferFrames = 0;
    this.kickBufferFrames = 0;
    this.specialBufferFrames = 0;
  }

  private integratePhysics(dt: number, arenaMinX: number, arenaMaxX: number): void {
    if (!this.isGrounded() || this.vy < 0) {
      this.vy += GRAVITY * dt;
    }

    this.x += this.vx * dt;
    this.y += this.vy * dt;

    if (this.y >= DISPLAY_CONFIG.ARENA_FLOOR_Y) {
      this.y = DISPLAY_CONFIG.ARENA_FLOOR_Y;
      this.vy = 0;
    }

    this.x = Phaser.Math.Clamp(this.x, arenaMinX, arenaMaxX);
  }

  public destroy(): void {
    this.rig.graphics.destroy();
    this.rig.trailGraphics.destroy();
  }
}
