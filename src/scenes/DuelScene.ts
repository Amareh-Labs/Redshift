import Phaser from 'phaser';
import { COMBAT_TIMING, DISPLAY_CONFIG, SCENE_KEYS } from '@/config/GameConfig';
import type { ArenaDef, DuelLaunchConfig, DuelResultPayload, StageDef } from '@/types/GameTypes';
import {
  ARENAS,
  FIGHTERS,
  getArena,
  getArmor,
  getFighter,
  getHeadgear,
  getStage,
  getWeapon
} from '@/data/GameCatalog';
import { SaveManager } from '@/state/SaveManager';
import { ArenaRenderer } from '@/graphics/ArenaRenderer';
import { VfxPool } from '@/graphics/VfxPool';
import { FighterEntity, type FighterCallbacks } from '@/combat/FighterFSM';
import { checkWeaponHit } from '@/combat/HitboxSystem';
import { FighterAI } from '@/combat/FighterAI';
import { FinisherDirector } from '@/combat/FinisherDirector';
import { getSpecialName } from '@/combat/MoveSet';
import { SoundEngine } from '@/audio/SoundEngine';
import { NativeBridge } from '@/platform/NativeBridge';
import type { DuelHudScene } from '@/scenes/DuelHudScene';

const ARENA_MIN_X = 240;
const ARENA_MAX_X = DISPLAY_CONFIG.STAGE_WORLD_WIDTH - 240;

interface ThrownBlade {
  ownerId: 'player' | 'enemy';
  x: number;
  y: number;
  vx: number;
  rot: number;
  life: number;
  damage: number;
  facing: number;
  color: number;
}

const TAUNT_VARIANTS = [
  { state: 'TAUNT_BOOT' as const, playerLine: 'PATHETIC!', enemyLine: 'DIE, INSECT!' },
  { state: 'TAUNT_FLICK' as const, playerLine: 'TOO SLOW!', enemyLine: 'WEAKLING!' },
  { state: 'TAUNT_BOW' as const, playerLine: 'NOT WORTH MY STEEL', enemyLine: 'KNEEL TO ASH!' }
];

const BOSS_QUOTES: Record<number, string> = {
  5: '"YOUR BLADE ENDS IN ASH."',
  10: '"KNEEL BEFORE THE BLOOD MOON."',
  15: '"OBSIDIAN NEVER BREAKS."',
  20: '"I AM THE ECLIPSE."'
};

export class DuelScene extends Phaser.Scene {
  private launchConfig!: DuelLaunchConfig;
  private stageDef: StageDef | null = null;
  private arenaDef!: ArenaDef;

  private arenaRenderer!: ArenaRenderer;
  private vfx!: VfxPool;
  private player!: FighterEntity;
  private enemy!: FighterEntity;
  private ai!: FighterAI;
  private finisher!: FinisherDirector;
  private hud?: DuelHudScene;
  private projectileGfx!: Phaser.GameObjects.Graphics;
  private thrownBlades: ThrownBlade[] = [];

  private accumulatorMs = 0;
  private hitStopFrames = 0;
  private timeRemaining = 99;
  private elapsedFightSec = 0;
  private worldTimeSec = 0;
  private maxCombo = 0;
  private parries = 0;
  private damageDealt = 0;
  private usedFinisher = false;
  private dummySpar = true;
  private survivalWave = 1;
  private chromaticGfx!: Phaser.GameObjects.Graphics;
  private chromaticTimer = 0;
  private chromaticColor = 0xff2e4c;

  // Best-of-3 round tracking
  private roundNumber = 1;
  private playerRoundWins = 0;
  private enemyRoundWins = 0;

  // Cinematic sequence timers
  private matchState: 'INTRO' | 'FIGHTING' | 'FINISHER' | 'ROUND_RESET' | 'TAUNT' | 'ENDED' = 'INTRO';
  private entranceStyle: 'SKY_DROP' | 'SPRINT_IN' | 'SHADOW_DASH' = 'SKY_DROP';
  private introTimer = 0;
  private introLandedP = false;
  private introLandedE = false;
  private introFlourishPlayed = false;
  private tauntTimer = 0;
  private tauntWinner: 'player' | 'enemy' = 'player';
  private tauntStartedPose = false;
  private tauntIndex = 0;
  private paused = false;

  private camX = DISPLAY_CONFIG.STAGE_WORLD_WIDTH * 0.5;
  private camY = DISPLAY_CONFIG.ARENA_FLOOR_Y - 195;
  private camZoom = 1.02;

  private static tauntCounter = 0;

  constructor() {
    super({ key: SCENE_KEYS.DUEL });
  }

  public init(data: DuelLaunchConfig): void {
    this.launchConfig = data ?? { mode: 'quick' };
    this.hud = undefined;
    this.accumulatorMs = 0;
    this.hitStopFrames = 0;
    this.timeRemaining = 99;
    this.elapsedFightSec = 0;
    this.worldTimeSec = 0;
    this.maxCombo = 0;
    this.parries = 0;
    this.damageDealt = 0;
    this.usedFinisher = false;
    this.dummySpar = true;
    this.survivalWave = Math.max(1, data?.survivalWave ?? 1);
    this.chromaticTimer = 0;
    this.roundNumber = 1;
    this.playerRoundWins = 0;
    this.enemyRoundWins = 0;
    this.matchState = 'INTRO';
    this.introTimer = 0;
    this.introFlourishPlayed = false;
    this.tauntTimer = 0;
    this.tauntStartedPose = false;
    this.paused = false;
  }

  public create(): void {
    const save = SaveManager.get();
    const diffMult =
      save.difficulty === 'easy' ? 0.78 : save.difficulty === 'nightmare' ? 1.28 : 1.0;
    const diffTierOffset =
      save.difficulty === 'easy' ? -1 : save.difficulty === 'nightmare' ? 1 : 0;

    if (this.launchConfig.mode === 'campaign') {
      this.stageDef = getStage(this.launchConfig.stageId ?? 1);
      this.arenaDef = getArena(this.stageDef.arenaId);
    } else if (this.launchConfig.mode === 'survival') {
      this.stageDef = null;
      const arena = ARENAS[(this.survivalWave - 1) % ARENAS.length]!;
      this.arenaDef = arena;
    } else {
      this.stageDef = null;
      this.arenaDef = getArena(this.launchConfig.arenaId ?? 'sakura_courtyard');
    }

    this.arenaRenderer = new ArenaRenderer(this, this.arenaDef);
    this.vfx = new VfxPool(this, 32);
    this.projectileGfx = this.add.graphics().setDepth(34);
    this.chromaticGfx = this.add.graphics().setScrollFactor(0).setDepth(90);
    this.thrownBlades = [];
    this.finisher = new FinisherDirector(this);

    const centerX = DISPLAY_CONFIG.STAGE_WORLD_WIDTH * 0.5;

    // Build Player (with Blacksmith upgraded weapon level!)
    this.player = new FighterEntity({
      scene: this,
      id: 'player',
      x: centerX - 420,
      facing: 1,
      def: getFighter(save.selectedFighterId),
      weapon: getWeapon(save.selectedWeaponId),
      headgear: getHeadgear(save.selectedHeadgearId),
      armor: getArmor(save.selectedArmorId),
      weaponLevel: SaveManager.getWeaponLevel(save.selectedWeaponId)
    });

    // Build Enemy scaled by Mode + Difficulty
    if (this.stageDef) {
      this.enemy = new FighterEntity({
        scene: this,
        id: 'enemy',
        x: centerX + 420,
        facing: -1,
        def: getFighter(this.stageDef.enemyFighterId),
        weapon: getWeapon(this.stageDef.enemyWeaponId),
        headgear: getHeadgear(this.stageDef.enemyHeadgearId),
        armor: getArmor(this.stageDef.enemyArmorId),
        hpOverride: Math.round(this.stageDef.enemyHp * 1.28 * diffMult),
        damageMultOverride: this.stageDef.enemyDamageMult * 1.22 * diffMult
      });
      this.ai = new FighterAI(Math.max(1, Math.min(5, this.stageDef.aiTier + 1 + diffTierOffset)));
    } else if (this.launchConfig.mode === 'survival') {
      const fDef = FIGHTERS[(this.survivalWave * 3) % FIGHTERS.length]!;
      const waveHp = Math.round((980 + this.survivalWave * 170) * diffMult);
      const waveDmg = (0.88 + this.survivalWave * 0.08) * diffMult;
      this.enemy = new FighterEntity({
        scene: this,
        id: 'enemy',
        x: centerX + 420,
        facing: -1,
        def: fDef,
        weapon: getWeapon(fDef.defaultWeapon),
        headgear: getHeadgear(fDef.defaultHeadgear),
        armor: getArmor(fDef.defaultArmor),
        hpOverride: waveHp,
        damageMultOverride: waveDmg
      });
      this.ai = new FighterAI(Math.max(1, Math.min(5, 1 + Math.floor(this.survivalWave / 2) + diffTierOffset)));
    } else if (this.launchConfig.mode === 'training') {
      const fDef = getFighter(this.launchConfig.enemyFighterId ?? 'takeda_iron');
      this.enemy = new FighterEntity({
        scene: this,
        id: 'enemy',
        x: centerX + 420,
        facing: -1,
        def: fDef,
        weapon: getWeapon(fDef.defaultWeapon),
        headgear: getHeadgear(fDef.defaultHeadgear),
        armor: getArmor(fDef.defaultArmor),
        hpOverride: 2200,
        damageMultOverride: 0.4
      });
      this.ai = new FighterAI(2);
    } else {
      const fDef = getFighter(this.launchConfig.enemyFighterId ?? 'crimson_shogun');
      this.enemy = new FighterEntity({
        scene: this,
        id: 'enemy',
        x: centerX + 420,
        facing: -1,
        def: fDef,
        weapon: getWeapon(fDef.defaultWeapon),
        headgear: getHeadgear(fDef.defaultHeadgear),
        armor: getArmor(fDef.defaultArmor),
        hpOverride: Math.round(1520 * (this.launchConfig.mode === 'versus' ? 1.0 : diffMult)),
        damageMultOverride: this.launchConfig.mode === 'versus' ? 1.0 : 1.18 * diffMult
      });
      this.ai = new FighterAI(Math.max(1, Math.min(5, 4 + diffTierOffset)));
    }

    const initialRoundLabel =
      this.launchConfig.mode === 'survival'
        ? `WAVE ${this.survivalWave}`
        : this.launchConfig.mode === 'training'
          ? 'TRAINING DOJO'
          : this.launchConfig.mode === 'versus'
            ? '2P VERSUS'
            : this.stageDef
              ? `STAGE ${this.stageDef.id}  •  ${this.stageDef.isBoss ? 'BOSS' : 'DUEL'}`
              : 'ROUND 1';

    // Launch parallel HUD scene safely (always passing initialBanner so it NEVER calls a stale Text object!)
    if (this.scene.isActive(SCENE_KEYS.DUEL_HUD)) {
      this.scene.stop(SCENE_KEYS.DUEL_HUD);
    }
    this.scene.launch(SCENE_KEYS.DUEL_HUD, {
      mode: this.launchConfig.mode,
      initialBanner: { text: initialRoundLabel, color: '#f2ece1', durationMs: 780 },
      onDummyToggle: () => {
        this.dummySpar = !this.dummySpar;
        return this.dummySpar;
      },
      onPauseToggle: (isPaused: boolean) => {
        this.paused = isPaused;
      },
      onRestart: () => {
        this.hud = undefined;
        this.scene.stop(SCENE_KEYS.DUEL_HUD);
        this.scene.restart(this.launchConfig);
      },
      onQuit: () => {
        this.hud = undefined;
        this.scene.stop(SCENE_KEYS.DUEL_HUD);
        this.scene.start(
          this.launchConfig.mode === 'campaign'
            ? SCENE_KEYS.CHAPTER_SELECT
            : SCENE_KEYS.MAIN_MENU
        );
      }
    });
    this.hud = this.scene.get(SCENE_KEYS.DUEL_HUD) as DuelHudScene;

    this.cameras.main.setBounds(0, -140, DISPLAY_CONFIG.STAGE_WORLD_WIDTH, 1000);
    this.cameras.main.centerOn(centerX, DISPLAY_CONFIG.ARENA_FLOOR_Y - 195);

    this.startRoundEntrance(true);

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.time.removeAllEvents();
      this.tweens.killAll();
      this.hud = undefined;
      this.player.destroy();
      this.enemy.destroy();
      this.vfx.destroy();
      this.projectileGfx.destroy();
      this.chromaticGfx.destroy();
      this.finisher.destroy();
      this.arenaRenderer.destroy();
      if (this.scene.isActive(SCENE_KEYS.DUEL_HUD)) {
        this.scene.stop(SCENE_KEYS.DUEL_HUD);
      }
    });
  }

  private startRoundEntrance(isFirstRound: boolean): void {
    const centerX = DISPLAY_CONFIG.STAGE_WORLD_WIDTH * 0.5;
    this.matchState = 'INTRO';
    this.introTimer = 0;
    this.introFlourishPlayed = false;
    this.timeRemaining = 99;
    this.thrownBlades = [];
    this.projectileGfx.clear();

    // Reset health, cloth, severed head & blade charges
    this.player.hp = this.player.maxHp;
    this.enemy.hp = this.enemy.maxHp;
    if (isFirstRound) {
      this.player.energy = 45;
      this.enemy.energy = 30;
    }
    this.player.bladeAmmo = this.player.maxBladeAmmo;
    this.enemy.bladeAmmo = this.enemy.maxBladeAmmo;
    this.player.comboCount = 0;
    this.enemy.comboCount = 0;
    this.player.vx = 0;
    this.player.vy = 0;
    this.enemy.vx = 0;
    this.enemy.vy = 0;
    this.player.y = DISPLAY_CONFIG.ARENA_FLOOR_Y;
    this.enemy.y = DISPLAY_CONFIG.ARENA_FLOOR_Y;
    this.introLandedP = false;
    this.introLandedE = false;

    // Pick dramatic entrance style per stage!
    const styles: Array<'SKY_DROP' | 'SPRINT_IN' | 'SHADOW_DASH'> = [
      'SKY_DROP',
      'SPRINT_IN',
      'SHADOW_DASH'
    ];
    const seed = (this.stageDef?.id ?? 1) + this.roundNumber - 1;
    this.entranceStyle = isFirstRound ? (styles[seed % styles.length] ?? 'SKY_DROP') : 'SPRINT_IN';

    if (this.entranceStyle === 'SKY_DROP') {
      this.player.x = centerX - 240;
      this.enemy.x = centerX + 240;
      this.player.y = -210;
      this.enemy.y = -320;
      this.player.setState('JUMP');
      this.enemy.setState('JUMP');
    } else if (this.entranceStyle === 'SPRINT_IN') {
      this.player.x = isFirstRound ? centerX - 660 : centerX - 420;
      this.enemy.x = isFirstRound ? centerX + 660 : centerX + 420;
      this.player.setState('WALK');
      this.enemy.setState('WALK');
    } else {
      // SHADOW_DASH: leap in from mist!
      this.player.x = centerX - 580;
      this.enemy.x = centerX + 580;
      this.player.setState('SPECIAL_ART');
      this.enemy.setState('SPECIAL_ART');
    }

    this.player.facing = 1;
    this.enemy.facing = -1;
    this.player.rig.resetCloth(this.player.x, Math.max(80, this.player.y), 1);
    this.enemy.rig.resetCloth(this.enemy.x, Math.max(80, this.enemy.y), -1);

    const roundLabel =
      this.roundNumber === 3
        ? 'FINAL ROUND'
        : isFirstRound && this.stageDef
          ? `STAGE ${this.stageDef.id}  •  ${this.stageDef.isBoss ? 'BOSS' : 'DUEL'}`
          : `ROUND ${this.roundNumber}`;

    SoundEngine.playGong();
    this.hud?.showBanner(roundLabel, this.roundNumber === 3 ? '#ff4d6d' : '#f2ece1', 780);
  }

  public override update(_time: number, deltaMs: number): void {
    if (this.paused) return;

    try {
      const clampedMs = Math.min(COMBAT_TIMING.MAX_FRAME_DELTA_MS, Math.max(1, deltaMs));
      const dtReal = clampedMs / 1000;
      this.worldTimeSec += dtReal;

      // Dramatic Finisher sequence
      if (this.finisher.isActive()) {
        this.finisher.update(dtReal, this.vfx, this.cameras.main);
        const scaledDt = dtReal * this.finisher.getTimeScale();
        this.arenaRenderer.update(scaledDt, this.worldTimeSec);
        this.vfx.update(scaledDt, DISPLAY_CONFIG.ARENA_FLOOR_Y);
        this.renderFighters(scaledDt);
        this.updateCamera(dtReal);
        this.syncHud(dtReal);
        return;
      }

      // Cinematic Duel Entrance (Sky Drop / Sprint In / Shadow Dash)
      if (this.matchState === 'INTRO') {
        this.updateEntrance(dtReal);
        this.arenaRenderer.update(dtReal, this.worldTimeSec);
        this.vfx.update(dtReal, DISPLAY_CONFIG.ARENA_FLOOR_Y);
        this.renderFighters(dtReal);
        this.updateCamera(dtReal);
        this.syncHud(dtReal);
        return;
      }

      // Winner walks over fallen loser & mocks them!
      if (this.matchState === 'TAUNT') {
        this.updateVictoryTaunt(dtReal);
        this.arenaRenderer.update(dtReal, this.worldTimeSec);
        this.vfx.update(dtReal, DISPLAY_CONFIG.ARENA_FLOOR_Y);
        this.renderFighters(dtReal);
        this.updateCamera(dtReal);
        this.syncHud(dtReal);
        return;
      }

      // Fixed-timestep combat simulation
      this.accumulatorMs = Math.min(this.accumulatorMs + clampedMs, COMBAT_TIMING.MAX_FRAME_DELTA_MS * 2);
      let steps = 0;
      while (this.accumulatorMs >= COMBAT_TIMING.FIXED_DT_MS && steps < 4) {
        this.accumulatorMs -= COMBAT_TIMING.FIXED_DT_MS;
        this.fixedStep();
        steps += 1;
      }

      this.arenaRenderer.update(dtReal, this.worldTimeSec);
      this.vfx.update(dtReal, DISPLAY_CONFIG.ARENA_FLOOR_Y);
      this.updateChromaticFlash(dtReal);
      this.renderFighters(dtReal);
      this.updateCamera(dtReal);
      this.syncHud(dtReal);
    } catch (err) {
      console.warn('DuelScene frame recovery:', err);
    }
  }

  private updateEntrance(dtSec: number): void {
    const centerX = DISPLAY_CONFIG.STAGE_WORLD_WIDTH * 0.5;
    this.introTimer += dtSec;

    if (this.entranceStyle === 'SKY_DROP') {
      // Both warriors plummet from the sky & slam into the arena floor!
      if (!this.introLandedP) {
        this.player.y += 1450 * dtSec;
        if (this.player.y >= DISPLAY_CONFIG.ARENA_FLOOR_Y) {
          this.player.y = DISPLAY_CONFIG.ARENA_FLOOR_Y;
          this.introLandedP = true;
          this.player.setState('CROUCH');
          this.vfx.spawnShockwave(this.player.x, DISPLAY_CONFIG.ARENA_FLOOR_Y - 12, 0xffd166, 145);
          this.vfx.spawnDust(this.player.x, DISPLAY_CONFIG.ARENA_FLOOR_Y, 0, 14, 0xd9cfe0);
          this.vfx.spawnSparks(this.player.x, DISPLAY_CONFIG.ARENA_FLOOR_Y - 6, 18, 0xffd166);
          this.cameras.main.shake(150, 0.012);
          SoundEngine.playHit(true, false);
        }
      }
      if (!this.introLandedE) {
        this.enemy.y += 1450 * dtSec;
        if (this.enemy.y >= DISPLAY_CONFIG.ARENA_FLOOR_Y) {
          this.enemy.y = DISPLAY_CONFIG.ARENA_FLOOR_Y;
          this.introLandedE = true;
          this.enemy.setState('CROUCH');
          this.vfx.spawnShockwave(this.enemy.x, DISPLAY_CONFIG.ARENA_FLOOR_Y - 12, 0xff4d6d, 150);
          this.vfx.spawnDust(this.enemy.x, DISPLAY_CONFIG.ARENA_FLOOR_Y, 0, 14, 0xd9cfe0);
          this.vfx.spawnSparks(this.enemy.x, DISPLAY_CONFIG.ARENA_FLOOR_Y - 6, 18, 0xff4d6d);
          this.cameras.main.shake(160, 0.014);
          SoundEngine.playHit(true, false);
        }
      }
    } else if (this.entranceStyle === 'SPRINT_IN') {
      // Warriors sprint hard into frame kicking up sparks!
      if (this.introTimer < 0.98) {
        this.player.x = Phaser.Math.Linear(this.player.x, centerX - 240, dtSec * 5.2);
        this.enemy.x = Phaser.Math.Linear(this.enemy.x, centerX + 240, dtSec * 5.2);
        this.player.vx = 480;
        this.enemy.vx = -480;
        if (Math.random() < 0.35) {
          this.vfx.spawnSparks(this.player.x - 20, DISPLAY_CONFIG.ARENA_FLOOR_Y - 6, 2, 0xffd166);
          this.vfx.spawnSparks(this.enemy.x + 20, DISPLAY_CONFIG.ARENA_FLOOR_Y - 6, 2, 0xff4d6d);
        }
      } else {
        this.player.vx = 0;
        this.enemy.vx = 0;
      }
    } else {
      // SHADOW_DASH lightning teleport entry!
      if (this.introTimer < 0.85) {
        this.player.x = Phaser.Math.Linear(this.player.x, centerX - 240, dtSec * 7.2);
        this.enemy.x = Phaser.Math.Linear(this.enemy.x, centerX + 240, dtSec * 7.2);
        this.player.vx = 620;
        this.enemy.vx = -620;
      } else {
        this.player.vx = 0;
        this.enemy.vx = 0;
      }
    }

    if (this.introTimer >= 1.05 && !this.introFlourishPlayed) {
      this.introFlourishPlayed = true;
      this.player.y = DISPLAY_CONFIG.ARENA_FLOOR_Y;
      this.enemy.y = DISPLAY_CONFIG.ARENA_FLOOR_Y;
      this.player.setState('INTRO_POSE');
      this.enemy.setState('INTRO_POSE');
      SoundEngine.playSwordFlourish();
      this.vfx.spawnSparks(this.player.x + 30, this.player.y - 125, 14, 0xffd166);
      this.vfx.spawnSparks(this.enemy.x - 30, this.enemy.y - 125, 14, 0xff4d6d);
      this.hud?.showBanner(
        `${SaveManager.getPlayerDisplayName(this.player.def.name).toUpperCase()}  VS  ${this.enemy.def.name.toUpperCase()}`,
        '#ffd166',
        720
      );
      // Boss pre-duel dramatic trash-talk line!
      const bossQuote = this.stageDef?.isBoss ? BOSS_QUOTES[this.stageDef.id] : undefined;
      if (bossQuote) {
        this.vfx.spawnCallout(this.enemy.x, this.enemy.y - 255, bossQuote, '#ff6b81', 22);
      }
    }

    if (this.introTimer >= 2.15) {
      this.player.y = DISPLAY_CONFIG.ARENA_FLOOR_Y;
      this.enemy.y = DISPLAY_CONFIG.ARENA_FLOOR_Y;
      this.player.setState('IDLE');
      this.enemy.setState('IDLE');
      this.matchState = 'FIGHTING';
      this.hud?.showBanner('FIGHT!', '#ffd166', 620);
      SoundEngine.playGong();
    }
  }

  private updateVictoryTaunt(dtSec: number): void {
    this.tauntTimer += dtSec;
    const winner = this.tauntWinner === 'player' ? this.player : this.enemy;
    const loser = this.tauntWinner === 'player' ? this.enemy : this.player;
    const dirToLoser = loser.x >= winner.x ? 1 : -1;
    const standTargetX = loser.x - dirToLoser * 88;
    const dist = Math.abs(winner.x - standTargetX);

    if (dist > 14 && !this.tauntStartedPose) {
      winner.facing = dirToLoser;
      winner.setState('WALK');
      winner.x += dirToLoser * 330 * dtSec;
      winner.vx = dirToLoser * 240;
    } else if (!this.tauntStartedPose) {
      this.tauntStartedPose = true;
      winner.vx = 0;
      winner.facing = dirToLoser;
      const variant = TAUNT_VARIANTS[this.tauntIndex % TAUNT_VARIANTS.length]!;
      winner.setState(variant.state);
      const line = this.tauntWinner === 'player' ? variant.playerLine : variant.enemyLine;
      this.vfx.spawnCallout(
        winner.x,
        winner.y - 255,
        line,
        this.tauntWinner === 'player' ? '#ffd166' : '#ff4d6d',
        36
      );
      this.vfx.spawnSparks(loser.x, DISPLAY_CONFIG.ARENA_FLOOR_Y - 12, 18, 0xe0b354);
      SoundEngine.playTaunt();
    }

    if (this.tauntTimer >= 2.65) {
      this.openResultScene(this.tauntWinner === 'player');
    }
  }

  private fixedStep(): void {
    const dt = COMBAT_TIMING.FIXED_DT_MS / 1000;

    if (this.hitStopFrames > 0) {
      this.hitStopFrames -= 1;
      return;
    }

    const callbacks: FighterCallbacks = {
      onAttackSwing: (f, move) => {
        if (move.isHeavy) {
          SoundEngine.playHeavySlash();
          this.vfx.spawnSlashArc(
            f.x + f.facing * 42,
            f.y - 125,
            f.facing,
            132,
            move.id === 'UPPER_RISER' ? -0.5 : move.id === 'LOW_SWEEP_SLASH' ? 0.55 : 0,
            f.id === 'player' ? 0xffe5a8 : 0xff5d78
          );
          this.vfx.spawnDust(f.x, DISPLAY_CONFIG.ARENA_FLOOR_Y, f.facing, 6);
        } else {
          SoundEngine.playSlash(false);
        }
      },
      onJump: (f) => {
        SoundEngine.playSlash(false);
        this.vfx.spawnDust(f.x, DISPLAY_CONFIG.ARENA_FLOOR_Y, 0, 8);
      },
      onRoll: (f) => {
        SoundEngine.playSlash(false);
        this.vfx.spawnDust(f.x, DISPLAY_CONFIG.ARENA_FLOOR_Y, f.facing, 9);
      },
      onThrowBlade: (f) => {
        SoundEngine.playThrowBlade();
        const bladeColor = f.id === 'player' ? 0x72efdd : 0xff5d78;
        this.thrownBlades.push({
          ownerId: f.id,
          x: f.x + f.facing * 48,
          y: f.y - 138,
          vx: f.facing * 1020,
          rot: 0,
          life: 1.4,
          damage: Math.round(f.weapon.damage * 0.72 * f.damageMult),
          facing: f.facing,
          color: bladeColor
        });
        this.vfx.spawnSparks(f.x + f.facing * 44, f.y - 138, 6, bladeColor);
      },
      onSpecialStart: (f) => {
        SoundEngine.playFinisherStart();
        this.vfx.spawnShockwave(f.x, f.y - 110, 0xc77dff, 175);
        this.vfx.spawnCallout(f.x, f.y - 215, getSpecialName(f.weapon.archetype), '#e0aaff', 28);
        this.cameras.main.shake(180, 0.012);
      },
      onFinisherStart: (attacker) => {
        if (this.launchConfig.mode === 'training') return;
        if (attacker.id === 'player' && this.launchConfig.mode !== 'survival' && this.playerRoundWins < 1) {
          return;
        }
        const victim = attacker.id === 'player' ? this.enemy : this.player;
        this.usedFinisher = attacker.id === 'player';
        this.matchState = 'FINISHER';
        this.hud?.showBanner('EXECUTION', '#ff2e4c', 1200);
        this.triggerChromaticFlash(0xff1e42, 0.25);
        this.finisher.start(
          attacker,
          victim,
          () => {
            this.handleRoundEnd(attacker.id === 'player', true);
          },
          SaveManager.get().selectedFinisher
        );
      }
    };

    if (this.matchState === 'FIGHTING') {
      this.elapsedFightSec += dt;
      this.timeRemaining = Math.max(0, this.timeRemaining - dt);

      const pInput = this.hud?.consumeInput() ?? {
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
      const eInput =
        this.launchConfig.mode === 'versus'
          ? (this.hud?.consumePlayer2Input() ?? {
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
            })
          : this.launchConfig.mode === 'training' && !this.dummySpar
            ? {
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
              }
            : this.ai.generateInput(this.enemy, this.player, dt);

      this.player.fixedUpdate(pInput, this.enemy, ARENA_MIN_X, ARENA_MAX_X, callbacks);
      this.enemy.fixedUpdate(eInput, this.player, ARENA_MIN_X, ARENA_MAX_X, callbacks);

      // Process Elemental DoT ticks (Fire burn / Shadow poison)
      this.applyElementalDots(dt);

      // Training Dojo: infinite HP / Kunai / rapid Energy regeneration!
      if (this.launchConfig.mode === 'training') {
        if (this.player.hp < this.player.maxHp * 0.45) this.player.hp = this.player.maxHp;
        if (this.enemy.hp < this.enemy.maxHp * 0.2) this.enemy.hp = this.enemy.maxHp;
        this.player.bladeAmmo = this.player.maxBladeAmmo;
        this.player.gainEnergy(dt * 12);
      }

      // Soft body pushbox separation
      const dx = this.enemy.x - this.player.x;
      const minSep = 74;
      if (Math.abs(dx) < minSep && Math.abs(this.player.y - this.enemy.y) < 110) {
        const push = (minSep - Math.abs(dx)) * 0.5;
        const sign = dx >= 0 ? 1 : -1;
        this.player.x = Phaser.Math.Clamp(this.player.x - sign * push, ARENA_MIN_X, ARENA_MAX_X);
        this.enemy.x = Phaser.Math.Clamp(this.enemy.x + sign * push, ARENA_MIN_X, ARENA_MAX_X);
      }

      this.resolveHit(this.player, this.enemy);
      this.resolveHit(this.enemy, this.player);
      this.updateThrownBlades(dt);

      if (this.launchConfig.mode !== 'training') {
        if (this.enemy.hp <= 0) {
          this.handleRoundEnd(true, false);
        } else if (this.player.hp <= 0) {
          this.handleRoundEnd(false, false);
        } else if (this.timeRemaining <= 0) {
          this.handleRoundEnd(
            this.player.hp / this.player.maxHp >= this.enemy.hp / this.enemy.maxHp,
            false
          );
        }
      }
    }
  }

  private resolveHit(attacker: FighterEntity, defender: FighterEntity): void {
    if (!attacker.isAttackActive() || attacker.hitAppliedThisSwing || defender.isInvulnerable()) {
      return;
    }

    const move = attacker.activeMove;
    if (!move) return;

    const segStart = move.isKick ? attacker.rig.kickStart : attacker.rig.weaponStart;
    const segEnd = move.isKick ? attacker.rig.kickEnd : attacker.rig.weaponEnd;

    const result = checkWeaponHit(segStart, segEnd, move.hitRadius, defender.rig.getHurtboxes());
    if (!result.hit) return;

    attacker.hitAppliedThisSwing = true;

    if (defender.isInParryWindow()) {
      attacker.applyParried();
      defender.gainEnergy(22);
      this.hitStopFrames = 8;
      if (defender.id === 'player') this.parries += 1;
      this.vfx.spawnSparks(result.point.x, result.point.y, 26, 0xffe599);
      this.vfx.spawnShockwave(result.point.x, result.point.y, 0xffd166, 135);
      this.vfx.spawnCallout(result.point.x, result.point.y - 52, 'PARRY!', '#ffd166', 36);
      this.triggerChromaticFlash(0xffd166, 0.16);
      SoundEngine.playParry();
      this.cameras.main.shake(140, 0.014);
      void NativeBridge.triggerHaptic('heavy');
      return;
    }

    if (defender.state === 'BLOCK' && !move.isSpecial) {
      const chip = Math.round(attacker.weapon.damage * move.damageMult * 0.16 * attacker.damageMult);
      defender.hp = Math.max(1, defender.hp - chip);
      defender.vx = attacker.facing * move.knockbackX * 0.45;
      attacker.gainEnergy(move.energyGain * 0.45);
      this.hitStopFrames = 3;
      this.vfx.spawnSparks(result.point.x, result.point.y, 12, 0xb8dcff);
      this.vfx.spawnCallout(result.point.x, result.point.y - 40, 'BLOCK', '#b8dcff', 22);
      SoundEngine.playBlock();
      void NativeBridge.triggerHaptic('light');
      return;
    }

    const enchant = attacker.id === 'player' ? SaveManager.get().selectedEnchant : 'none';
    const isHeadshot = result.part === 'head';
    const isCrit = isHeadshot || Math.random() < attacker.critChance;
    const rawDamage =
      attacker.weapon.damage *
      move.damageMult *
      attacker.damageMult *
      (isCrit ? (enchant === 'lightning' ? 1.72 : 1.45) : 1.0);

    const extraStun = enchant === 'lightning' && isCrit ? 8 : 0;
    defender.applyHitReaction(
      rawDamage,
      move.knockbackX,
      move.knockbackY,
      move.hitStunFrames + extraStun,
      attacker.facing,
      Boolean(move.isHeavy)
    );

    if (attacker.id === 'player') {
      this.damageDealt += Math.round(rawDamage);
    }

    // Apply Elemental Blade Enchants!
    if (enchant === 'fire') {
      defender.burnTimer = 2.8;
      this.vfx.spawnSparks(result.point.x, result.point.y, 10, 0xff6a2b);
    } else if (enchant === 'ice') {
      defender.chillTimer = 2.6;
      this.vfx.spawnSparks(result.point.x, result.point.y, 10, 0x72efdd);
    } else if (enchant === 'lightning' && isCrit) {
      this.vfx.spawnShockwave(result.point.x, result.point.y, 0xffd166, 130);
    } else if (enchant === 'shadow') {
      defender.poisonTimer = 3.2;
      attacker.gainEnergy(6);
    }

    if (this.launchConfig.mode === 'training') {
      this.vfx.spawnCallout(
        result.point.x,
        result.point.y - 82,
        `-${Math.round(rawDamage)}`,
        isCrit ? '#ffd166' : '#f2ece1',
        isCrit ? 28 : 22
      );
    }

    if (isCrit) {
      this.triggerChromaticFlash(enchant === 'ice' ? 0x72efdd : 0xff2e4c, 0.14);
    }

    if (isCrit && attacker.def.passiveBonus.lifeSteal) {
      const heal = Math.round(rawDamage * attacker.def.passiveBonus.lifeSteal);
      attacker.hp = Math.min(attacker.maxHp, attacker.hp + heal);
    }

    attacker.gainEnergy(move.energyGain * attacker.energyGainMult);
    attacker.comboCount += 1;
    attacker.comboTimer = 2.4;
    if (attacker.id === 'player' && attacker.comboCount > this.maxCombo) {
      this.maxCombo = attacker.comboCount;
    }

    this.hitStopFrames = move.hitStopFrames;
    this.vfx.spawnInkSplash(result.point.x, result.point.y, attacker.facing, move.isHeavy ? 22 : 12, true);
    this.vfx.spawnSparks(result.point.x, result.point.y, move.isHeavy ? 18 : 10, isCrit ? 0xffd166 : 0xffffff);
    if (move.isHeavy || isCrit) {
      this.vfx.spawnShockwave(result.point.x, result.point.y, isCrit ? 0xffd166 : 0xff2e4c, move.isSpecial ? 175 : 105);
      this.cameras.main.shake(move.isSpecial ? 260 : 140, move.isSpecial ? 0.02 : 0.011);
    }

    if (move.calloutLabel) {
      this.vfx.spawnCallout(result.point.x, result.point.y - 54, move.calloutLabel, '#72efdd', 28);
    } else if (isCrit) {
      this.vfx.spawnCallout(result.point.x, result.point.y - 52, isHeadshot ? 'CRITICAL!' : 'CRIT!', '#ffd166', 30);
    }

    SoundEngine.playHit(Boolean(move.isHeavy), isCrit);
    void NativeBridge.triggerHaptic(move.isHeavy || isCrit ? 'heavy' : 'medium');
  }

  private updateThrownBlades(dt: number): void {
    const g = this.projectileGfx;
    g.clear();

    for (let i = this.thrownBlades.length - 1; i >= 0; i -= 1) {
      const b = this.thrownBlades[i]!;
      b.life -= dt;
      b.x += b.vx * dt;
      b.rot += b.facing * dt * 26;

      if (b.life <= 0 || b.x < 120 || b.x > DISPLAY_CONFIG.STAGE_WORLD_WIDTH - 120) {
        this.thrownBlades.splice(i, 1);
        continue;
      }

      g.lineStyle(4, b.color, 0.55);
      g.lineBetween(b.x, b.y, b.x - b.vx * 0.04, b.y);
      g.fillStyle(0xf2ece1, 1);
      g.lineStyle(2.4, b.color, 1);
      for (let arm = 0; arm < 4; arm += 1) {
        const ang = b.rot + (arm * Math.PI) / 2;
        const tx = b.x + Math.cos(ang) * 18;
        const ty = b.y + Math.sin(ang) * 18;
        const sx = b.x + Math.cos(ang + 0.5) * 6;
        const sy = b.y + Math.sin(ang + 0.5) * 6;
        g.fillTriangle(b.x, b.y, sx, sy, tx, ty);
        g.strokeTriangle(b.x, b.y, sx, sy, tx, ty);
      }

      const target = b.ownerId === 'player' ? this.enemy : this.player;
      const attacker = b.ownerId === 'player' ? this.player : this.enemy;
      if (target.isInvulnerable()) continue;

      const hit = checkWeaponHit(
        { x: b.x - 16, y: b.y },
        { x: b.x + 16, y: b.y },
        14,
        target.rig.getHurtboxes()
      );
      if (hit.hit) {
        this.thrownBlades.splice(i, 1);
        if (target.isInParryWindow()) {
          target.gainEnergy(18);
          this.vfx.spawnSparks(hit.point.x, hit.point.y, 20, 0xffd166);
          this.vfx.spawnCallout(hit.point.x, hit.point.y - 44, 'DEFLECT!', '#ffd166', 28);
          SoundEngine.playParry();
        } else if (target.state === 'BLOCK') {
          target.hp = Math.max(1, target.hp - Math.round(b.damage * 0.25));
          this.vfx.spawnSparks(hit.point.x, hit.point.y, 10, 0xb8dcff);
          SoundEngine.playBlock();
        } else {
          target.applyHitReaction(b.damage, 210, 0, 14, b.facing, false);
          attacker.comboCount += 1;
          attacker.comboTimer = 2.4;
          if (attacker.id === 'player' && attacker.comboCount > this.maxCombo) {
            this.maxCombo = attacker.comboCount;
          }
          attacker.gainEnergy(11);
          this.vfx.spawnInkSplash(hit.point.x, hit.point.y, b.facing, 16, true);
          this.vfx.spawnSparks(hit.point.x, hit.point.y, 14, b.color);
          this.vfx.spawnCallout(hit.point.x, hit.point.y - 42, 'STRIKE!', '#72efdd', 26);
          SoundEngine.playHit(false, true);
          this.cameras.main.shake(95, 0.008);
          void NativeBridge.triggerHaptic('medium');
        }
      }
    }
  }

  private handleRoundEnd(playerWonRound: boolean, viaFinisher: boolean): void {
    if (this.matchState === 'ROUND_RESET' || this.matchState === 'TAUNT' || this.matchState === 'ENDED') {
      return;
    }

    if (playerWonRound) this.playerRoundWins += 1;
    else this.enemyRoundWins += 1;

    // Survival Endless Tower is single-round escalating waves! Best-of-3 for all other duels!
    const matchDecided =
      this.launchConfig.mode === 'survival' ||
      viaFinisher ||
      this.playerRoundWins >= 2 ||
      this.enemyRoundWins >= 2;

    if (!matchDecided) {
      this.matchState = 'ROUND_RESET';
      SoundEngine.playGong();
      this.hud?.showBanner(
        playerWonRound ? `ROUND ${this.roundNumber} WON` : `ROUND ${this.roundNumber} LOST`,
        playerWonRound ? '#ffd166' : '#ff4d6d',
        1100
      );
      this.time.delayedCall(1500, () => {
        this.roundNumber += 1;
        this.startRoundEntrance(false);
      });
      return;
    }

    // Match decided -> Launch Victory Walk-Over Mocking Taunt!
    this.matchState = 'TAUNT';
    this.tauntWinner = playerWonRound ? 'player' : 'enemy';
    this.tauntTimer = 0;
    this.tauntStartedPose = false;
    this.tauntIndex = DuelScene.tauntCounter;
    DuelScene.tauntCounter += 1;

    const loser = this.tauntWinner === 'player' ? this.enemy : this.player;
    loser.setState('DEFEATED');
    if (this.tauntWinner === 'player') SoundEngine.playVictory();
    else SoundEngine.playDefeat();

    this.hud?.showBanner(
      this.usedFinisher ? 'EXECUTED!' : playerWonRound ? 'K.O.!' : 'DEFEATED',
      playerWonRound ? '#ffd166' : '#ff2e4c',
      950
    );
  }

  private openResultScene(playerWon: boolean): void {
    if (this.matchState === 'ENDED') return;
    this.matchState = 'ENDED';

    let rewardGold = 0;
    let rewardOrbs = 0;
    let newlyUnlockedFighter: string | undefined;
    const hpRatio = this.player.hp / this.player.maxHp;
    const stars = playerWon ? (this.enemyRoundWins === 0 ? 3 : hpRatio >= 0.35 ? 2 : 1) : 0;

    if (playerWon) {
      if (this.launchConfig.mode === 'survival') {
        rewardGold = 180 + this.survivalWave * 75 + (this.usedFinisher ? 80 : 0);
        rewardOrbs = 1 + Math.floor(this.survivalWave / 2) + (this.usedFinisher ? 1 : 0);
      } else if (this.stageDef) {
        rewardGold = this.stageDef.rewardGold + (this.usedFinisher ? 120 : 0);
        rewardOrbs = this.stageDef.rewardOrbs + (this.usedFinisher ? 2 : 0);
        newlyUnlockedFighter = SaveManager.recordStageClear(
          this.stageDef.id,
          stars,
          this.stageDef.unlockFighterId
        );
      } else {
        rewardGold = 180 + (this.usedFinisher ? 60 : 0);
        rewardOrbs = this.usedFinisher ? 2 : 1;
      }
      SaveManager.addRewards(rewardGold, rewardOrbs);
    } else {
      rewardGold = 55;
      SaveManager.addRewards(rewardGold, 0);
    }

    // Track real lifetime progress for Quests & Achievements!
    if (this.launchConfig.mode !== 'training' && this.launchConfig.mode !== 'versus') {
      SaveManager.recordMatchStats({
        won: playerWon,
        parries: this.parries,
        usedFinisher: this.usedFinisher,
        maxCombo: this.maxCombo,
        damageDealt: this.damageDealt,
        survivalWaveCleared:
          playerWon && this.launchConfig.mode === 'survival' ? this.survivalWave : undefined
      });
    }

    const payload: DuelResultPayload = {
      victory: playerWon,
      mode: this.launchConfig.mode,
      stageId: this.stageDef?.id,
      survivalWave: this.launchConfig.mode === 'survival' ? this.survivalWave : undefined,
      stageName:
        this.launchConfig.mode === 'survival'
          ? `Endless Tower — Wave ${this.survivalWave}`
          : this.launchConfig.mode === 'versus'
            ? `2P Versus — ${this.arenaDef.name}`
            : this.stageDef
              ? `Stage ${this.stageDef.id}: ${this.stageDef.name}`
              : `Quick Duel — ${this.arenaDef.name}`,
      arenaId: this.arenaDef.id,
      usedFinisher: this.usedFinisher,
      maxCombo: this.maxCombo,
      parries: this.parries,
      elapsedSeconds: this.elapsedFightSec,
      hpRemainingRatio: hpRatio,
      rewardGold,
      rewardOrbs,
      newlyUnlockedFighter,
      newlyUnlockedGear: [],
      stars
    };

    if (this.scene.isActive(SCENE_KEYS.DUEL_HUD)) {
      this.hud = undefined;
      this.scene.stop(SCENE_KEYS.DUEL_HUD);
    }
    this.scene.start(SCENE_KEYS.RESULT, payload);
  }

  private triggerChromaticFlash(color: number, duration = 0.14): void {
    this.chromaticColor = color;
    this.chromaticTimer = Math.max(this.chromaticTimer, duration);
  }

  private updateChromaticFlash(dtSec: number): void {
    const g = this.chromaticGfx;
    g.clear();
    if (this.chromaticTimer <= 0) return;
    this.chromaticTimer = Math.max(0, this.chromaticTimer - dtSec);
    const alpha = Math.min(1, this.chromaticTimer / 0.16) * 0.24;
    const w = this.scale.width;
    const h = this.scale.height;
    // Crisp Red/Cyan split border vignette for visceral impact feel!
    g.lineStyle(18, this.chromaticColor, alpha);
    g.strokeRect(4, 4, w - 8, h - 8);
    g.fillStyle(0x72efdd, alpha * 0.35);
    g.fillRect(0, 0, 14, h);
    g.fillStyle(0xff2e4c, alpha * 0.35);
    g.fillRect(w - 14, 0, 14, h);
  }

  private applyElementalDots(dt: number): void {
    const targets: FighterEntity[] = [this.enemy, this.player];
    for (const t of targets) {
      if (t.burnTimer > 0 || t.poisonTimer > 0) {
        t.dotTickTimer += dt;
        if (t.dotTickTimer >= 0.7) {
          t.dotTickTimer = 0;
          const isBurn = t.burnTimer > 0;
          const dmg = isBurn ? 26 : 22;
          t.hp = Math.max(1, t.hp - dmg);
          this.vfx.spawnSparks(t.x, t.y - 115, 6, isBurn ? 0xff6a2b : 0xc77dff);
          this.vfx.spawnCallout(t.x, t.y - 165, isBurn ? `BURN -${dmg}` : `VOID -${dmg}`, isBurn ? '#ff8844' : '#d7a8ff', 17);
        }
      }
    }
  }

  private renderFighters(dtSec: number): void {
    const save = SaveManager.get();
    const enemyLow =
      this.matchState === 'FIGHTING' &&
      this.launchConfig.mode !== 'training' &&
      (this.launchConfig.mode === 'survival' || this.playerRoundWins >= 1) &&
      this.enemy.hp > 0 &&
      this.enemy.hp / this.enemy.maxHp <= COMBAT_TIMING.FINISHER_HP_THRESHOLD;
    const playerAura = save.selectedAuraColor || '#ffd166';
    const enchantColor =
      save.selectedEnchant === 'fire'
        ? '#ff6a2b'
        : save.selectedEnchant === 'ice'
          ? '#72efdd'
          : save.selectedEnchant === 'lightning'
            ? '#ffd166'
            : save.selectedEnchant === 'shadow'
              ? '#c77dff'
              : undefined;

    this.player.rig.updateAndDraw({
      x: this.player.x,
      y: this.player.y,
      vx: this.player.vx,
      facing: this.player.facing,
      state: this.player.state,
      stateFrame: this.player.stateFrame,
      moveProgress: this.player.getMoveProgress(),
      floorY: DISPLAY_CONFIG.ARENA_FLOOR_Y,
      timeSec: this.worldTimeSec,
      dtSec,
      rimColorHex: playerAura,
      shadowOffsetX: this.arenaDef.shadowOffsetX,
      fighter: this.player.def,
      weapon: this.player.weapon,
      headgear: this.player.headgear,
      armor: this.player.armor,
      showTrail:
        this.player.isAttackActive() ||
        this.player.state === 'FINISHER_EXECUTION' ||
        this.player.state === 'SPECIAL_ART',
      finisherGlow: this.finisher.isActive() ? 1 : enemyLow ? 0.35 : 0,
      isEnemy: false,
      eyeColorOverride: save.selectedEyeColor || undefined,
      capeColorOverride: save.selectedCapeColor || undefined,
      trailColorOverride: save.selectedTrailColor || enchantColor,
      spawnGhost:
        (this.matchState === 'INTRO' && this.entranceStyle !== 'SKY_DROP') ||
        this.player.state === 'FINISHER_EXECUTION' ||
        this.player.state === 'LUNGE_THRUST' ||
        this.player.state === 'SPIN_CLEAVE' ||
        this.player.state === 'UPPER_RISER' ||
        this.player.state === 'SPIN_KICK'
    });

    this.enemy.rig.updateAndDraw({
      x: this.enemy.x,
      y: this.enemy.y,
      vx: this.enemy.vx,
      facing: this.enemy.facing,
      state: this.enemy.state,
      stateFrame: this.enemy.stateFrame,
      moveProgress: this.enemy.getMoveProgress(),
      floorY: DISPLAY_CONFIG.ARENA_FLOOR_Y,
      timeSec: this.worldTimeSec + 0.7,
      dtSec,
      rimColorHex: '#ff4d6d',
      shadowOffsetX: this.arenaDef.shadowOffsetX,
      fighter: this.enemy.def,
      weapon: this.enemy.weapon,
      headgear: this.enemy.headgear,
      armor: this.enemy.armor,
      showTrail: this.enemy.isAttackActive() || this.enemy.state === 'SPECIAL_ART',
      finisherGlow: enemyLow ? 0.72 : 0,
      isEnemy: true
    });
  }

  private updateCamera(dtSec: number): void {
    const focus = this.finisher.getCameraFocus();
    let targetX: number;
    let targetY: number;
    let targetZoom: number;

    if (focus) {
      targetX = focus.x;
      targetY = focus.y;
      targetZoom = focus.zoom;
    } else if (this.matchState === 'TAUNT') {
      const winner = this.tauntWinner === 'player' ? this.player : this.enemy;
      targetX = winner.x;
      targetY = DISPLAY_CONFIG.ARENA_FLOOR_Y - 165;
      targetZoom = 1.28;
    } else {
      targetX = (this.player.x + this.enemy.x) * 0.5;
      const dist = Math.abs(this.player.x - this.enemy.x);
      targetZoom = Phaser.Math.Clamp(1.16 - dist / 2100, 0.9, 1.12);
      targetY = DISPLAY_CONFIG.ARENA_FLOOR_Y - 195;
    }

    this.camX = Phaser.Math.Linear(this.camX, targetX, dtSec * 6.5);
    this.camY = Phaser.Math.Linear(this.camY, targetY, dtSec * 6.5);
    this.camZoom = Phaser.Math.Linear(this.camZoom, targetZoom, dtSec * 5.2);

    this.cameras.main.setZoom(this.camZoom);
    this.cameras.main.centerOn(this.camX, this.camY);
  }

  private syncHud(dtSec: number): void {
    const enemyRatio = this.enemy.hp / this.enemy.maxHp;
    this.hud?.syncSnapshot(
      {
        playerName: SaveManager.getPlayerDisplayName(this.player.def.name),
        enemyName: this.launchConfig.mode === 'versus' ? 'PLAYER 2' : this.enemy.def.name,
        stageLabel:
          this.launchConfig.mode === 'survival'
            ? `ENDLESS TOWER  •  WAVE ${this.survivalWave}`
            : this.launchConfig.mode === 'training'
              ? 'TRAINING DOJO'
              : this.launchConfig.mode === 'versus'
                ? '2P VERSUS'
                : this.stageDef
                  ? `${this.stageDef.chapterName}  •  STAGE ${this.stageDef.id}`
                  : this.arenaDef.name,
        playerHpRatio: this.player.hp / this.player.maxHp,
        enemyHpRatio: enemyRatio,
        playerEnergyRatio: this.player.energy / 100,
        enemyEnergyRatio: this.enemy.energy / 100,
        playerBlades: this.player.bladeAmmo,
        maxBlades: this.player.maxBladeAmmo,
        playerRoundWins: this.playerRoundWins,
        enemyRoundWins: this.enemyRoundWins,
        roundNumber: this.roundNumber,
        timeRemaining: this.timeRemaining,
        comboCount: this.player.comboCount,
        finisherReady:
          this.matchState === 'FIGHTING' &&
          this.launchConfig.mode !== 'training' &&
          (this.launchConfig.mode === 'survival' || this.playerRoundWins >= 1) &&
          this.enemy.hp > 0 &&
          enemyRatio <= COMBAT_TIMING.FINISHER_HP_THRESHOLD,
        specialReady: this.player.energy >= 100
      },
      dtSec
    );
  }
}
