import type { SaveData } from '@/types/GameTypes';

export interface QuestDef {
  id: string;
  title: string;
  description: string;
  target: number;
  rewardGold: number;
  rewardOrbs: number;
  getProgress: (save: SaveData) => number;
}

export const QUESTS_CATALOG: QuestDef[] = [
  {
    id: 'first_blood',
    title: 'FIRST BLOOD',
    description: 'Win 3 duels in Campaign, Quick Duel, or Tower.',
    target: 3,
    rewardGold: 450,
    rewardOrbs: 3,
    getProgress: (s) => s.stats.totalWins
  },
  {
    id: 'parry_master',
    title: 'IRON REFLEX',
    description: 'Land 5 perfect Parries or Kunai Deflects.',
    target: 5,
    rewardGold: 520,
    rewardOrbs: 4,
    getProgress: (s) => s.stats.totalParries
  },
  {
    id: 'executioner',
    title: 'HEADHUNTER',
    description: 'Execute 3 cinematic Finishers.',
    target: 3,
    rewardGold: 600,
    rewardOrbs: 5,
    getProgress: (s) => s.stats.totalFinishers
  },
  {
    id: 'combo_demon',
    title: 'BLADE STORM',
    description: 'Reach a 6-hit combo string.',
    target: 6,
    rewardGold: 550,
    rewardOrbs: 4,
    getProgress: (s) => s.stats.maxComboEver
  },
  {
    id: 'tower_climber',
    title: 'TOWER ASCENSION',
    description: 'Clear 3 waves in the Endless Tower.',
    target: 3,
    rewardGold: 700,
    rewardOrbs: 6,
    getProgress: (s) => s.stats.totalWavesCleared
  },
  {
    id: 'master_smith',
    title: 'FORGED IN FIRE',
    description: 'Upgrade any weapon 2 times at the Armory.',
    target: 2,
    rewardGold: 650,
    rewardOrbs: 5,
    getProgress: (s) => s.stats.totalUpgrades
  }
];

export function countClaimableQuests(save: SaveData): number {
  return QUESTS_CATALOG.filter(
    (q) => !save.claimedQuests.includes(q.id) && q.getProgress(save) >= q.target
  ).length;
}
