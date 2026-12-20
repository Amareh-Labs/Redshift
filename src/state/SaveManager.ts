import type { DifficultyLevel, ElementEnchant, FinisherChoice, HudButtonScale, SaveData } from '@/types/GameTypes';
import { SoundEngine } from '@/audio/SoundEngine';

const STORAGE_KEY = 'shadow_ronin_duel_save_v1';

function createDefaultSave(): SaveData {
  return {
    version: 4,
    playerName: '',
    gold: 1600,
    shadowOrbs: 10,
    highestClearedStage: 0,
    bestSurvivalWave: 0,
    stageStars: {},
    selectedFighterId: 'kuro_ronin',
    selectedWeaponId: 'iron_katana',
    selectedHeadgearId: 'ronin_kasa',
    selectedArmorId: 'ronin_cloak',
    selectedAuraColor: '#ffd166',
    selectedEyeColor: '#ff4057',
    selectedCapeColor: '',
    selectedTrailColor: '',
    selectedFinisher: 'random',
    selectedEnchant: 'none',
    unlockedEnchants: ['none', 'fire'],
    unlockedFinishers: ['random', 'decapitation_rush', 'shadow_cross', 'sky_guillotine'],
    weaponLevels: {},
    difficulty: 'normal',
    buttonScale: 'normal',
    unlockedFighters: ['kuro_ronin'],
    unlockedWeapons: ['iron_katana'],
    unlockedHeadgear: ['cloth_band', 'ronin_kasa'],
    unlockedArmor: ['ronin_cloak'],
    soundEnabled: true,
    hapticsEnabled: true,
    hasSeenStory: false,
    stats: {
      totalParries: 0,
      totalFinishers: 0,
      maxComboEver: 0,
      totalWins: 0,
      totalWavesCleared: 0,
      totalUpgrades: 0,
      totalDamageDealt: 0
    },
    claimedQuests: []
  };
}

class SaveManagerService {
  private data: SaveData = createDefaultSave();

  public load(): SaveData {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<SaveData>;
        const defaults = createDefaultSave();
        this.data = {
          ...defaults,
          ...parsed,
          stageStars: parsed.stageStars ?? {},
          weaponLevels: parsed.weaponLevels ?? {},
          claimedQuests: Array.isArray(parsed.claimedQuests) ? parsed.claimedQuests : [],
          unlockedEnchants: Array.isArray(parsed.unlockedEnchants) && parsed.unlockedEnchants.length > 0
            ? parsed.unlockedEnchants
            : defaults.unlockedEnchants,
          unlockedFinishers: Array.isArray(parsed.unlockedFinishers) && parsed.unlockedFinishers.length > 0
            ? parsed.unlockedFinishers
            : defaults.unlockedFinishers,
          stats: {
            ...defaults.stats,
            ...(parsed.stats ?? {})
          },
          unlockedFighters: Array.isArray(parsed.unlockedFighters) && parsed.unlockedFighters.length > 0
            ? parsed.unlockedFighters
            : ['kuro_ronin'],
          unlockedWeapons: Array.isArray(parsed.unlockedWeapons) && parsed.unlockedWeapons.length > 0
            ? parsed.unlockedWeapons
            : ['iron_katana'],
          unlockedHeadgear: Array.isArray(parsed.unlockedHeadgear) && parsed.unlockedHeadgear.length > 0
            ? parsed.unlockedHeadgear
            : ['cloth_band', 'ronin_kasa'],
          unlockedArmor: Array.isArray(parsed.unlockedArmor) && parsed.unlockedArmor.length > 0
            ? parsed.unlockedArmor
            : ['ronin_cloak']
        };
      }
    } catch {
      this.data = createDefaultSave();
    }
    SoundEngine.setEnabled(this.data.soundEnabled);
    return this.data;
  }

  public get(): SaveData {
    return this.data;
  }

  public save(): void {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(this.data));
    } catch {
      // Storage quota exceeded or unavailable; ignore gracefully.
    }
  }

  public addRewards(gold: number, orbs: number): void {
    this.data.gold += Math.max(0, Math.round(gold));
    this.data.shadowOrbs += Math.max(0, Math.round(orbs));
    this.save();
  }

  public getWeaponLevel(weaponId: string): number {
    return Math.max(1, Math.min(5, this.data.weaponLevels[weaponId] ?? 1));
  }

  public getUpgradeCost(weaponId: string): { gold: number; orbs: number } {
    const lv = this.getWeaponLevel(weaponId);
    return {
      gold: 260 + lv * 220,
      orbs: lv >= 3 ? lv - 1 : 1
    };
  }

  public upgradeWeapon(weaponId: string): 'upgraded' | 'max' | 'insufficient' {
    const lv = this.getWeaponLevel(weaponId);
    if (lv >= 5) return 'max';
    const cost = this.getUpgradeCost(weaponId);
    if (this.data.gold < cost.gold || this.data.shadowOrbs < cost.orbs) {
      return 'insufficient';
    }
    this.data.gold -= cost.gold;
    this.data.shadowOrbs -= cost.orbs;
    this.data.weaponLevels[weaponId] = lv + 1;
    this.data.stats.totalUpgrades += 1;
    this.save();
    return 'upgraded';
  }

  public recordStageClear(stageId: number, stars: number, unlockFighterId?: string): string | undefined {
    let unlockedName: string | undefined;
    if (stageId > this.data.highestClearedStage) {
      this.data.highestClearedStage = stageId;
    }
    const prevStars = this.data.stageStars[stageId] ?? 0;
    if (stars > prevStars) {
      this.data.stageStars[stageId] = stars;
    }
    if (unlockFighterId && !this.data.unlockedFighters.includes(unlockFighterId)) {
      this.data.unlockedFighters.push(unlockFighterId);
      unlockedName = unlockFighterId;
    }
    this.save();
    return unlockedName;
  }

  public recordMatchStats(params: {
    won: boolean;
    parries: number;
    usedFinisher: boolean;
    maxCombo: number;
    damageDealt: number;
    survivalWaveCleared?: number;
  }): void {
    if (params.won) this.data.stats.totalWins += 1;
    this.data.stats.totalParries += Math.max(0, params.parries);
    if (params.usedFinisher) this.data.stats.totalFinishers += 1;
    if (params.maxCombo > this.data.stats.maxComboEver) {
      this.data.stats.maxComboEver = params.maxCombo;
    }
    this.data.stats.totalDamageDealt += Math.max(0, Math.round(params.damageDealt));
    if (params.survivalWaveCleared && params.survivalWaveCleared > 0) {
      this.data.stats.totalWavesCleared += 1;
      if (params.survivalWaveCleared > this.data.bestSurvivalWave) {
        this.data.bestSurvivalWave = params.survivalWaveCleared;
      }
    }
    this.save();
  }

  public claimQuest(questId: string, rewardGold: number, rewardOrbs: number): boolean {
    if (this.data.claimedQuests.includes(questId)) return false;
    this.data.claimedQuests.push(questId);
    this.data.gold += rewardGold;
    this.data.shadowOrbs += rewardOrbs;
    this.save();
    return true;
  }

  public buyOrEquip(
    category: 'weapon' | 'headgear' | 'armor',
    itemId: string,
    costGold: number,
    costOrbs: number
  ): 'equipped' | 'bought' | 'insufficient' {
    const unlockedList =
      category === 'weapon'
        ? this.data.unlockedWeapons
        : category === 'headgear'
          ? this.data.unlockedHeadgear
          : this.data.unlockedArmor;

    if (!unlockedList.includes(itemId)) {
      if (this.data.gold < costGold || this.data.shadowOrbs < costOrbs) {
        return 'insufficient';
      }
      this.data.gold -= costGold;
      this.data.shadowOrbs -= costOrbs;
      unlockedList.push(itemId);
      this.equip(category, itemId);
      return 'bought';
    }

    this.equip(category, itemId);
    return 'equipped';
  }

  public equip(category: 'weapon' | 'headgear' | 'armor', itemId: string): void {
    if (category === 'weapon') this.data.selectedWeaponId = itemId;
    else if (category === 'headgear') this.data.selectedHeadgearId = itemId;
    else this.data.selectedArmorId = itemId;
    this.save();
  }

  public buyOrSelectEnchant(
    enchant: ElementEnchant,
    costGold: number,
    costOrbs: number
  ): 'selected' | 'bought' | 'insufficient' {
    if (!this.data.unlockedEnchants.includes(enchant)) {
      if (this.data.gold < costGold || this.data.shadowOrbs < costOrbs) {
        return 'insufficient';
      }
      this.data.gold -= costGold;
      this.data.shadowOrbs -= costOrbs;
      this.data.unlockedEnchants.push(enchant);
      this.data.selectedEnchant = enchant;
      this.save();
      return 'bought';
    }
    this.data.selectedEnchant = enchant;
    this.save();
    return 'selected';
  }

  public buyOrSelectFinisher(
    finisher: FinisherChoice,
    costGold: number,
    costOrbs: number
  ): 'selected' | 'bought' | 'insufficient' {
    if (!this.data.unlockedFinishers.includes(finisher)) {
      if (this.data.gold < costGold || this.data.shadowOrbs < costOrbs) {
        return 'insufficient';
      }
      this.data.gold -= costGold;
      this.data.shadowOrbs -= costOrbs;
      this.data.unlockedFinishers.push(finisher);
      this.data.selectedFinisher = finisher;
      this.save();
      return 'bought';
    }
    this.data.selectedFinisher = finisher;
    this.save();
    return 'selected';
  }

  public selectFighter(fighterId: string): void {
    if (this.data.unlockedFighters.includes(fighterId)) {
      this.data.selectedFighterId = fighterId;
      this.save();
    }
  }

  public setAuraColor(hexColor: string): void {
    this.data.selectedAuraColor = hexColor;
    this.save();
  }

  public setEyeColor(hexColor: string): void {
    this.data.selectedEyeColor = hexColor;
    this.save();
  }

  public setCapeColor(hexColor: string): void {
    this.data.selectedCapeColor = hexColor;
    this.save();
  }

  public setTrailColor(hexColor: string): void {
    this.data.selectedTrailColor = hexColor;
    this.save();
  }

  public cycleDifficulty(): DifficultyLevel {
    const order: DifficultyLevel[] = ['easy', 'normal', 'nightmare'];
    const idx = order.indexOf(this.data.difficulty);
    this.data.difficulty = order[(idx + 1) % order.length] ?? 'normal';
    this.save();
    return this.data.difficulty;
  }

  public setButtonScale(scale: HudButtonScale): void {
    this.data.buttonScale = scale;
    this.save();
  }

  public toggleSound(): boolean {
    this.data.soundEnabled = !this.data.soundEnabled;
    SoundEngine.setEnabled(this.data.soundEnabled);
    this.save();
    return this.data.soundEnabled;
  }

  public toggleHaptics(): boolean {
    this.data.hapticsEnabled = !this.data.hapticsEnabled;
    this.save();
    return this.data.hapticsEnabled;
  }

  public markStorySeen(): void {
    this.data.hasSeenStory = true;
    this.save();
  }

  public setPlayerName(raw: string): string {
    const cleaned = raw.replace(/\s+/g, ' ').trim().slice(0, 14);
    this.data.playerName = cleaned;
    this.save();
    return cleaned;
  }

  public getPlayerDisplayName(fallback: string): string {
    return this.data.playerName && this.data.playerName.trim().length > 0
      ? this.data.playerName.trim()
      : fallback;
  }
}

export const SaveManager = new SaveManagerService();
