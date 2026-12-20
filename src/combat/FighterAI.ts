import type { InputState } from '@/types/GameTypes';
import type { FighterEntity } from '@/combat/FighterFSM';

/**
 * Challenging multi-tier Samurai AI:
 * - Reads directional/combo threats and actively blocks, parries, or rolls away
 * - Mixes neutral combos, lunging thrusts, spinning kicks, sweeps, and thrown kunai
 * - Boss tiers (4-5) aggressively punish mistakes and trigger Special Arts
 */
export class FighterAI {
  private readonly tier: number; // 1..5
  private decisionCooldown = 0;
  private blockHoldTimer = 0;
  private moveGoal = 0;
  private comboStepRemaining = 0;

  constructor(tier: number) {
    this.tier = Math.max(1, Math.min(5, tier));
  }

  public generateInput(ai: FighterEntity, player: FighterEntity, dtSec: number): InputState {
    const input: InputState = {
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

    if (
      ai.state === 'FINISHER_EXECUTION' ||
      ai.state === 'FINISHER_VICTIM' ||
      ai.state === 'INTRO_POSE' ||
      ai.state === 'TAUNT_BOOT' ||
      ai.state === 'TAUNT_FLICK' ||
      ai.state === 'TAUNT_BOW' ||
      ai.state === 'DEFEATED' ||
      ai.state === 'VICTORY'
    ) {
      return input;
    }

    const dx = player.x - ai.x;
    const dist = Math.abs(dx);
    const dirToPlayer = dx >= 0 ? 1 : -1;
    const optimalRange = ai.weapon.reach + 62;

    if (this.blockHoldTimer > 0) {
      this.blockHoldTimer -= dtSec;
      input.blockHeld = true;
      return input;
    }

    // Give player clear breathing room when knocked down or getting up!
    if (player.state === 'KNOCKDOWN' || player.state === 'GET_UP') {
      this.moveGoal = -dirToPlayer;
      this.decisionCooldown = Math.max(this.decisionCooldown, 0.35);
      input.moveX = this.moveGoal;
      return input;
    }

    // Continue active combo string (max 2-3 swings, then fair breather!)
    if (
      this.comboStepRemaining > 0 &&
      (ai.state === 'SLASH_1' || ai.state === 'SLASH_2') &&
      ai.activeMove &&
      ai.stateFrame >= ai.activeMove.startupFrames + ai.activeMove.activeFrames
    ) {
      this.comboStepRemaining -= 1;
      if (this.comboStepRemaining === 0) {
        this.decisionCooldown = Math.max(0.48, 0.88 - this.tier * 0.08);
      }
      input.slashPressed = true;
      return input;
    }

    // Smart reactive defense when player attacks nearby
    const playerSwinging =
      player.state === 'SLASH_1' ||
      player.state === 'SLASH_2' ||
      player.state === 'SLASH_3' ||
      player.state === 'HEAVY_SLASH' ||
      player.state === 'LUNGE_THRUST' ||
      player.state === 'SPIN_CLEAVE' ||
      player.state === 'UPPER_RISER' ||
      player.state === 'LOW_SWEEP_SLASH' ||
      player.state === 'SPECIAL_ART' ||
      player.state === 'KICK' ||
      player.state === 'SPIN_KICK' ||
      player.state === 'SWEEP_KICK';

    if (playerSwinging && dist < player.weapon.reach + 135) {
      const reactChance = 0.22 + this.tier * 0.14;
      if (this.decisionCooldown <= 0 && Math.random() < reactChance) {
        if (Math.random() < 0.52 + this.tier * 0.05) {
          input.blockHeld = true;
          input.blockJustPressed = true;
          this.blockHoldTimer = 0.22 + this.tier * 0.04;
          this.decisionCooldown = Math.max(0.14, 0.34 - this.tier * 0.04);
          return input;
        }
        if (Math.random() < 0.45) {
          input.rollPressed = true;
          input.moveX = -dirToPlayer;
          this.decisionCooldown = 0.34;
          return input;
        }
      }
    }

    // Boss special punish when energy is full
    if (ai.energy >= 100 && dist < optimalRange + 170 && this.decisionCooldown <= 0) {
      const specChance = 0.42 + this.tier * 0.1;
      if (Math.random() < specChance) {
        input.specialPressed = true;
        this.decisionCooldown = 0.45;
        return input;
      }
    }

    this.decisionCooldown -= dtSec;

    if (this.decisionCooldown <= 0) {
      const tempo = Math.max(0.32, 0.72 - this.tier * 0.08);

      if (dist > optimalRange + 42) {
        this.moveGoal = dirToPlayer;
        if (ai.bladeAmmo > 0 && dist > 270 && Math.random() < 0.22 + this.tier * 0.05) {
          input.throwPressed = true;
          this.decisionCooldown = 0.42;
          return input;
        }
        if (Math.random() < 0.22 + this.tier * 0.05) {
          input.rollPressed = true;
          input.moveX = dirToPlayer;
        } else if (Math.random() < 0.16 && dist > 240) {
          // Closing lunge thrust!
          input.moveX = dirToPlayer;
          input.slashPressed = true;
        }
        this.decisionCooldown = 0.14;
      } else if (dist < 110) {
        const roll = Math.random();
        if (roll < 0.28) {
          input.kickPressed = true;
          input.moveY = 0.7; // low sweep!
          this.decisionCooldown = tempo;
        } else if (roll < 0.52) {
          input.kickPressed = true;
          input.moveX = dirToPlayer; // spin kick!
          this.decisionCooldown = tempo;
        } else if (roll < 0.8) {
          input.slashPressed = true;
          input.moveY = Math.random() < 0.45 ? -0.7 : 0; // rising cut or neutral combo
          this.comboStepRemaining = this.tier >= 3 ? 2 : 1;
          this.decisionCooldown = tempo + 0.06;
        } else {
          input.slashPressed = true;
          input.moveX = -dirToPlayer; // retreating spin cleave!
          this.decisionCooldown = tempo + 0.1;
        }
      } else {
        const roll = Math.random();
        const attackBias = 0.58 + this.tier * 0.06;
        if (roll < attackBias) {
          input.slashPressed = true;
          const dirRoll = Math.random();
          if (dirRoll < 0.3) input.moveX = dirToPlayer; // lunge thrust
          else if (dirRoll < 0.48) input.moveY = 0.7; // low sweep slash
          else if (dirRoll < 0.65) input.moveY = -0.7; // rising cut
          this.comboStepRemaining = this.tier >= 3 ? 2 : 1;
          this.decisionCooldown = tempo + 0.08;
        } else if (roll < attackBias + 0.2) {
          input.kickPressed = true;
          input.moveX = dirToPlayer;
          this.decisionCooldown = tempo + 0.06;
        } else if (roll < attackBias + 0.32) {
          input.blockHeld = true;
          this.blockHoldTimer = 0.26;
          this.decisionCooldown = tempo;
        } else {
          this.moveGoal = Math.random() < 0.72 ? dirToPlayer : -dirToPlayer;
          this.decisionCooldown = 0.18;
        }
      }
    }

    if (Math.abs(input.moveX) < 0.01) {
      input.moveX = this.moveGoal;
    }

    return input;
  }
}
