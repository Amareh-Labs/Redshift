import arenasRaw from '@/data/arenas.json';
import armoryRaw from '@/data/armory.json';
import fightersRaw from '@/data/fighters.json';
import stagesRaw from '@/data/stages.json';
import type {
  ArenaDef,
  ArmorDef,
  FighterDef,
  HeadgearDef,
  StageDef,
  WeaponDef
} from '@/types/GameTypes';

export const ARENAS = arenasRaw as ArenaDef[];
export const WEAPONS = armoryRaw.weapons as WeaponDef[];
export const HEADGEAR = armoryRaw.headgear as HeadgearDef[];
export const ARMOR = armoryRaw.armor as ArmorDef[];
export const FIGHTERS = fightersRaw as FighterDef[];
export const STAGES = stagesRaw as StageDef[];

export function getArena(id: string): ArenaDef {
  return ARENAS.find((a) => a.id === id) ?? ARENAS[0]!;
}

export function getWeapon(id: string): WeaponDef {
  return WEAPONS.find((w) => w.id === id) ?? WEAPONS[0]!;
}

export function getHeadgear(id: string): HeadgearDef {
  return HEADGEAR.find((h) => h.id === id) ?? HEADGEAR[0]!;
}

export function getArmor(id: string): ArmorDef {
  return ARMOR.find((a) => a.id === id) ?? ARMOR[0]!;
}

export function getFighter(id: string): FighterDef {
  return FIGHTERS.find((f) => f.id === id) ?? FIGHTERS[0]!;
}

export function getStage(id: number): StageDef {
  return STAGES.find((s) => s.id === id) ?? STAGES[0]!;
}
