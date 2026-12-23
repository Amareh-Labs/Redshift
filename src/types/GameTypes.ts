export type WeaponType =
  | 'katana'
  | 'odachi'
  | 'dual_sai'
  | 'naginata'
  | 'kusarigama'
  | 'twin_axes'
  | 'shadow_scythe'
  | 'broadsword';

export type HeadgearStyle =
  | 'none'
  | 'ronin_kasa'
  | 'samurai_kabuto'
  | 'oni_mask'
  | 'shinobi_hood'
  | 'horned_helm'
  | 'dragon_kabuto'
  | 'void_mask';

export type ArmorStyle =
  | 'ronin_cloak'
  | 'shinobi_robes'
  | 'samurai_plate'
  | 'crimson_coat'
  | 'frost_mail'
  | 'obsidian_lamellar'
  | 'shadow_regalia';

export type FighterState =
  | 'IDLE'
  | 'WALK'
  | 'CROUCH'
  | 'JUMP'
  | 'ROLL_EVADE'
  | 'SLASH_1'
  | 'SLASH_2'
  | 'SLASH_3'
  | 'HEAVY_SLASH'
  | 'LUNGE_THRUST'
  | 'SPIN_CLEAVE'
  | 'UPPER_RISER'
  | 'LOW_SWEEP_SLASH'
  | 'KICK'
  | 'SPIN_KICK'
  | 'SWEEP_KICK'
  | 'AIR_STRIKE'
  | 'THROW_BLADE'
  | 'SPECIAL_ART'
  | 'BLOCK'
  | 'PARRY_STUN'
  | 'HIT_STUN'
  | 'KNOCKDOWN'
  | 'GET_UP'
  | 'INTRO_POSE'
  | 'TAUNT_BOOT'
  | 'TAUNT_FLICK'
  | 'TAUNT_BOW'
  | 'FINISHER_EXECUTION'
  | 'FINISHER_VICTIM'
  | 'VICTORY'
  | 'DEFEATED';

export type MoveId =
  | 'SLASH_1'
  | 'SLASH_2'
  | 'SLASH_3'
  | 'HEAVY_SLASH'
  | 'LUNGE_THRUST'
  | 'SPIN_CLEAVE'
  | 'UPPER_RISER'
  | 'LOW_SWEEP_SLASH'
  | 'KICK'
  | 'SPIN_KICK'
  | 'SWEEP_KICK'
  | 'AIR_STRIKE'
  | 'SPECIAL_ART';

export interface Vec2 {
  x: number;
  y: number;
}

export interface WeaponDef {
  id: string;
  name: string;
  archetype: WeaponType;
  description: string;
  damage: number;
  speed: number; // multiplier around 1.0
  reach: number; // blade length in px
  critChance: number;
  energyGain: number;
  bladeColor: string;
  edgeGlow: string;
  trailColor: string;
  costGold: number;
  costOrbs: number;
  unlockStage?: number;
}

export interface HeadgearDef {
  id: string;
  name: string;
  style: HeadgearStyle;
  description: string;
  defense: number;
  maxHpBonus: number;
  parryBonus: number;
  accentColor: string;
  costGold: number;
  costOrbs: number;
  unlockStage?: number;
}

export interface ArmorDef {
  id: string;
  name: string;
  style: ArmorStyle;
  description: string;
  defense: number;
  maxHpBonus: number;
  moveSpeedBonus: number;
  energyGainBonus: number;
  primaryColor: string;
  accentColor: string;
  hasCape: boolean;
  capeColor: string;
  costGold: number;
  costOrbs: number;
  unlockStage?: number;
}

export interface FighterDef {
  id: string;
  name: string;
  title: string;
  stance: 'balanced' | 'aggressive' | 'agile' | 'iron' | 'phantom';
  passiveName: string;
  passiveDescription: string;
  passiveBonus: {
    damageMult?: number;
    hpBonus?: number;
    speedMult?: number;
    parryFramesBonus?: number;
    energyMult?: number;
    critBonus?: number;
    lifeSteal?: number;
  };
  eyeColor: string;
  rimColor: string;
  sashColor: string;
  defaultWeapon: string;
  defaultHeadgear: string;
  defaultArmor: string;
  unlockStage: number; // 0 = unlocked from start
}

export type WeatherType = 'petals' | 'embers' | 'rain' | 'snow' | 'ash' | 'wisps';

export interface ArenaDef {
  id: string;
  name: string;
  skyTop: string;
  skyMid: string;
  skyHorizon: string;
  moonColor: string;
  moonGlow: string;
  moonX: number; // 0..1 normalized
  moonY: number; // 0..1 normalized
  moonRadius: number;
  moonStyle: 'full' | 'blood' | 'eclipse' | 'sun' | 'none';
  fogColor: string;
  fogAlpha: number;
  rimLightColor: string;
  floorTop: string;
  floorBottom: string;
  floorAccent: string;
  silhouetteFar: string;
  silhouetteMid: string;
  silhouetteNear: string;
  architecture:
    | 'bamboo'
    | 'dojo_fire'
    | 'shrine_snow'
    | 'bridge_moon'
    | 'fortress_lava'
    | 'temple_rain'
    | 'sakura'
    | 'shadow_pit'
    | 'torii_cliff'
    | 'eclipse_citadel';
  weather: WeatherType;
  lightRayColor: string;
  lightRayAlpha: number;
  shadowOffsetX: number;
}

export interface StageDef {
  id: number;
  chapter: number;
  chapterName: string;
  name: string;
  arenaId: string;
  isBoss: boolean;
  enemyFighterId: string;
  enemyWeaponId: string;
  enemyHeadgearId: string;
  enemyArmorId: string;
  enemyHp: number;
  enemyDamageMult: number;
  aiTier: number; // 1..5
  rewardGold: number;
  rewardOrbs: number;
  unlockFighterId?: string;
}

export interface InputState {
  moveX: number; // -1..1
  moveY: number; // -1..1
  slashPressed: boolean;
  kickPressed: boolean;
  jumpPressed: boolean;
  rollPressed: boolean;
  throwPressed: boolean;
  blockHeld: boolean;
  blockJustPressed: boolean;
  specialPressed: boolean;
  finisherPressed: boolean;
}

export type DifficultyLevel = 'easy' | 'normal' | 'nightmare';
export type ElementEnchant = 'none' | 'fire' | 'ice' | 'lightning' | 'shadow';
export type FinisherChoice =
  | 'random'
  | 'decapitation_rush'
  | 'shadow_cross'
  | 'sky_guillotine'
  | 'crimson_lotus';
export type HudButtonScale = 'small' | 'normal' | 'large';
export type GameMode =
  | 'campaign'
  | 'quick'
  | 'survival'
  | 'training'
  | 'versus'
  | 'lan_pvp'
  | 'lan_coop';

export interface SaveData {
  version: number;
  playerName: string;
  gold: number;
  shadowOrbs: number;
  highestClearedStage: number;
  bestSurvivalWave: number;
  stageStars: Record<number, number>;
  selectedFighterId: string;
  selectedWeaponId: string;
  selectedHeadgearId: string;
  selectedArmorId: string;
  selectedAuraColor: string;
  selectedEyeColor: string;
  selectedCapeColor: string;
  selectedTrailColor: string;
  selectedFinisher: FinisherChoice;
  selectedEnchant: ElementEnchant;
  unlockedEnchants: ElementEnchant[];
  unlockedFinishers: FinisherChoice[];
  weaponLevels: Record<string, number>;
  difficulty: DifficultyLevel;
  buttonScale: HudButtonScale;
  unlockedFighters: string[];
  unlockedWeapons: string[];
  unlockedHeadgear: string[];
  unlockedArmor: string[];
  soundEnabled: boolean;
  hapticsEnabled: boolean;
  hasSeenStory: boolean;
  stats: {
    totalParries: number;
    totalFinishers: number;
    maxComboEver: number;
    totalWins: number;
    totalWavesCleared: number;
    totalUpgrades: number;
    totalDamageDealt: number;
  };
  claimedQuests: string[];
}

export interface DuelLaunchConfig {
  mode: GameMode;
  stageId?: number;
  arenaId?: string;
  enemyFighterId?: string;
  survivalWave?: number;
  lanRole?: 'host' | 'guest';
  lanAiTier?: number;
}

export interface DuelResultPayload {
  victory: boolean;
  mode: GameMode;
  stageId?: number;
  survivalWave?: number;
  stageName: string;
  arenaId: string;
  usedFinisher: boolean;
  maxCombo: number;
  parries: number;
  elapsedSeconds: number;
  hpRemainingRatio: number;
  rewardGold: number;
  rewardOrbs: number;
  newlyUnlockedFighter?: string;
  newlyUnlockedGear: string[];
  stars: number;
}
