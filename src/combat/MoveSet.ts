import type { MoveId, WeaponType } from '@/types/GameTypes';

export interface MoveData {
  id: MoveId;
  startupFrames: number;
  activeFrames: number;
  recoveryFrames: number;
  damageMult: number;
  knockbackX: number;
  knockbackY: number;
  hitStunFrames: number;
  blockStunFrames: number;
  energyGain: number;
  forwardStepVel: number;
  hitRadius: number;
  calloutLabel?: string;
  isKick?: boolean;
  isHeavy?: boolean;
  isSpecial?: boolean;
  cancelToNext?: MoveId;
  hitStopFrames: number;
}

type ArchetypeTiming = {
  startupScale: number;
  recoveryScale: number;
  damageScale: number;
  reachRadiusBonus: number;
  stepScale: number;
  specialName: string;
};

const ARCHETYPE_TUNING: Record<WeaponType, ArchetypeTiming> = {
  katana: {
    startupScale: 1.0,
    recoveryScale: 1.0,
    damageScale: 1.0,
    reachRadiusBonus: 0,
    stepScale: 1.0,
    specialName: 'IAIDO CRIMSON DRAW'
  },
  odachi: {
    startupScale: 1.28,
    recoveryScale: 1.2,
    damageScale: 1.26,
    reachRadiusBonus: 8,
    stepScale: 1.08,
    specialName: 'GREAT MOON CLEAVE'
  },
  dual_sai: {
    startupScale: 0.72,
    recoveryScale: 0.75,
    damageScale: 0.85,
    reachRadiusBonus: -4,
    stepScale: 1.2,
    specialName: 'PHANTOM FANG FLURRY'
  },
  naginata: {
    startupScale: 1.1,
    recoveryScale: 1.08,
    damageScale: 1.08,
    reachRadiusBonus: 10,
    stepScale: 1.05,
    specialName: 'GALE HALBERD SWEEP'
  },
  kusarigama: {
    startupScale: 0.9,
    recoveryScale: 0.95,
    damageScale: 0.96,
    reachRadiusBonus: 14,
    stepScale: 1.12,
    specialName: 'CHAINED TEMPEST'
  },
  twin_axes: {
    startupScale: 1.18,
    recoveryScale: 1.15,
    damageScale: 1.22,
    reachRadiusBonus: 4,
    stepScale: 0.98,
    specialName: 'WARLORD BREAKER'
  },
  shadow_scythe: {
    startupScale: 1.08,
    recoveryScale: 1.05,
    damageScale: 1.2,
    reachRadiusBonus: 12,
    stepScale: 1.15,
    specialName: 'ECLIPSE REAP'
  },
  broadsword: {
    startupScale: 1.22,
    recoveryScale: 1.16,
    damageScale: 1.18,
    reachRadiusBonus: 6,
    stepScale: 1.0,
    specialName: 'IRON DRAGON FALL'
  }
};

export function getSpecialName(archetype: WeaponType): string {
  return ARCHETYPE_TUNING[archetype].specialName;
}

export function getMoveData(archetype: WeaponType, moveId: MoveId): MoveData {
  const t = ARCHETYPE_TUNING[archetype];
  const scale = (v: number, f: number): number => Math.max(2, Math.round(v * f));

  switch (moveId) {
    case 'SLASH_1':
      return {
        id: 'SLASH_1',
        startupFrames: scale(6, t.startupScale),
        activeFrames: 5,
        recoveryFrames: scale(10, t.recoveryScale),
        damageMult: 0.85 * t.damageScale,
        knockbackX: 160,
        knockbackY: 0,
        hitStunFrames: 15,
        blockStunFrames: 8,
        energyGain: 10,
        forwardStepVel: 140 * t.stepScale,
        hitRadius: 26 + t.reachRadiusBonus,
        cancelToNext: 'SLASH_2',
        hitStopFrames: 3
      };
    case 'SLASH_2':
      return {
        id: 'SLASH_2',
        startupFrames: scale(5, t.startupScale),
        activeFrames: 5,
        recoveryFrames: scale(11, t.recoveryScale),
        damageMult: 1.0 * t.damageScale,
        knockbackX: 195,
        knockbackY: 0,
        hitStunFrames: 17,
        blockStunFrames: 9,
        energyGain: 12,
        forwardStepVel: 185 * t.stepScale,
        hitRadius: 28 + t.reachRadiusBonus,
        cancelToNext: 'SLASH_3',
        hitStopFrames: 4
      };
    case 'SLASH_3':
      return {
        id: 'SLASH_3',
        startupFrames: scale(8, t.startupScale),
        activeFrames: 7,
        recoveryFrames: scale(15, t.recoveryScale),
        damageMult: 1.4 * t.damageScale,
        knockbackX: 390,
        knockbackY: -180,
        hitStunFrames: 24,
        blockStunFrames: 12,
        energyGain: 16,
        forwardStepVel: 250 * t.stepScale,
        hitRadius: 32 + t.reachRadiusBonus,
        isHeavy: true,
        hitStopFrames: 6
      };
    case 'HEAVY_SLASH':
      return {
        id: 'HEAVY_SLASH',
        startupFrames: scale(12, t.startupScale),
        activeFrames: 7,
        recoveryFrames: scale(17, t.recoveryScale),
        damageMult: 1.65 * t.damageScale,
        knockbackX: 460,
        knockbackY: -220,
        hitStunFrames: 28,
        blockStunFrames: 14,
        energyGain: 18,
        forwardStepVel: 280 * t.stepScale,
        hitRadius: 34 + t.reachRadiusBonus,
        isHeavy: true,
        hitStopFrames: 7
      };
    case 'LUNGE_THRUST':
      return {
        id: 'LUNGE_THRUST',
        startupFrames: scale(7, t.startupScale),
        activeFrames: 6,
        recoveryFrames: scale(12, t.recoveryScale),
        damageMult: 1.28 * t.damageScale,
        knockbackX: 340,
        knockbackY: -80,
        hitStunFrames: 22,
        blockStunFrames: 11,
        energyGain: 14,
        forwardStepVel: 460 * t.stepScale,
        hitRadius: 34 + t.reachRadiusBonus,
        calloutLabel: 'THRUST!',
        isHeavy: true,
        hitStopFrames: 5
      };
    case 'SPIN_CLEAVE':
      return {
        id: 'SPIN_CLEAVE',
        startupFrames: scale(8, t.startupScale),
        activeFrames: 7,
        recoveryFrames: scale(13, t.recoveryScale),
        damageMult: 1.22 * t.damageScale,
        knockbackX: 420,
        knockbackY: -130,
        hitStunFrames: 22,
        blockStunFrames: 11,
        energyGain: 15,
        forwardStepVel: -160,
        hitRadius: 36 + t.reachRadiusBonus,
        calloutLabel: 'SPIN CLEAVE!',
        isHeavy: true,
        hitStopFrames: 5
      };
    case 'UPPER_RISER':
      return {
        id: 'UPPER_RISER',
        startupFrames: scale(7, t.startupScale),
        activeFrames: 7,
        recoveryFrames: scale(14, t.recoveryScale),
        damageMult: 1.32 * t.damageScale,
        knockbackX: 200,
        knockbackY: -420,
        hitStunFrames: 26,
        blockStunFrames: 12,
        energyGain: 16,
        forwardStepVel: 185 * t.stepScale,
        hitRadius: 34 + t.reachRadiusBonus,
        calloutLabel: 'RISING CUT!',
        isHeavy: true,
        hitStopFrames: 6
      };
    case 'LOW_SWEEP_SLASH':
      return {
        id: 'LOW_SWEEP_SLASH',
        startupFrames: scale(6, t.startupScale),
        activeFrames: 6,
        recoveryFrames: scale(12, t.recoveryScale),
        damageMult: 1.15 * t.damageScale,
        knockbackX: 260,
        knockbackY: -220,
        hitStunFrames: 24,
        blockStunFrames: 10,
        energyGain: 13,
        forwardStepVel: 270 * t.stepScale,
        hitRadius: 34 + t.reachRadiusBonus,
        calloutLabel: 'LOW REAP!',
        isHeavy: true,
        hitStopFrames: 5
      };
    case 'KICK':
      return {
        id: 'KICK',
        startupFrames: 6,
        activeFrames: 6,
        recoveryFrames: 11,
        damageMult: 0.78,
        knockbackX: 310,
        knockbackY: -90,
        hitStunFrames: 18,
        blockStunFrames: 10,
        energyGain: 9,
        forwardStepVel: 180,
        hitRadius: 30,
        isKick: true,
        hitStopFrames: 4
      };
    case 'SPIN_KICK':
      return {
        id: 'SPIN_KICK',
        startupFrames: 7,
        activeFrames: 7,
        recoveryFrames: 13,
        damageMult: 1.08,
        knockbackX: 430,
        knockbackY: -170,
        hitStunFrames: 24,
        blockStunFrames: 12,
        energyGain: 13,
        forwardStepVel: 380,
        hitRadius: 34,
        calloutLabel: 'SPIN KICK!',
        isKick: true,
        isHeavy: true,
        hitStopFrames: 6
      };
    case 'SWEEP_KICK':
      return {
        id: 'SWEEP_KICK',
        startupFrames: 6,
        activeFrames: 6,
        recoveryFrames: 13,
        damageMult: 0.92,
        knockbackX: 220,
        knockbackY: -260,
        hitStunFrames: 26,
        blockStunFrames: 10,
        energyGain: 11,
        forwardStepVel: 260,
        hitRadius: 34,
        calloutLabel: 'SWEEP!',
        isKick: true,
        isHeavy: true,
        hitStopFrames: 5
      };
    case 'AIR_STRIKE':
      return {
        id: 'AIR_STRIKE',
        startupFrames: scale(5, t.startupScale),
        activeFrames: 8,
        recoveryFrames: scale(10, t.recoveryScale),
        damageMult: 1.15 * t.damageScale,
        knockbackX: 280,
        knockbackY: -110,
        hitStunFrames: 20,
        blockStunFrames: 10,
        energyGain: 13,
        forwardStepVel: 210 * t.stepScale,
        hitRadius: 32 + t.reachRadiusBonus,
        isHeavy: true,
        hitStopFrames: 5
      };
    case 'SPECIAL_ART':
      return {
        id: 'SPECIAL_ART',
        startupFrames: 9,
        activeFrames: 12,
        recoveryFrames: 16,
        damageMult: 2.35 * t.damageScale,
        knockbackX: 540,
        knockbackY: -260,
        hitStunFrames: 34,
        blockStunFrames: 18,
        energyGain: 0,
        forwardStepVel: 520 * t.stepScale,
        hitRadius: 42 + t.reachRadiusBonus,
        isHeavy: true,
        isSpecial: true,
        hitStopFrames: 9
      };
  }
}

export function getTotalFrames(move: MoveData): number {
  return move.startupFrames + move.activeFrames + move.recoveryFrames;
}
