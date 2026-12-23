import Phaser from 'phaser';
import { COMBAT_TIMING, DISPLAY_CONFIG, FONTS, SCENE_KEYS } from '@/config/GameConfig';
import type { ArenaDef, DuelLaunchConfig, InputState } from '@/types/GameTypes';
import { FIGHTERS, getArena, getArmor, getFighter, getHeadgear, getWeapon } from '@/data/GameCatalog';
import { ArenaRenderer } from '@/graphics/ArenaRenderer';
import { VfxPool } from '@/graphics/VfxPool';
import { FighterEntity, type FighterCallbacks } from '@/combat/FighterFSM';
import { checkWeaponHit } from '@/combat/HitboxSystem';
import { FighterAI } from '@/combat/FighterAI';
import { getSpecialName } from '@/combat/MoveSet';
import { SoundEngine } from '@/audio/SoundEngine';
import { NativeBridge } from '@/platform/NativeBridge';
import {
  LanClient,
  type LanMatchMode,
  type LanMessage,
  type LanPlayerProfile,
  type NetBladeSnapshot,
  type NetFighterSnapshot,
  type NetVfxEvent
} from '@/network/LanClient';
import type { DuelHudScene } from '@/scenes/DuelHudScene';
import { createSamuraiButton } from '@/ui/UiHelpers';

const ARENA_MIN_X = 220;
const ARENA_MAX_X = DISPLAY_CONFIG.STAGE_WORLD_WIDTH - 220;

interface LanSlot {
  slotId: 'p1' | 'p2' | 'b1' | 'b2';
  team: 'A' | 'B';
  label: string;
  entity: FighterEntity;
  rimColor: string;
  eyeOverride?: string;
  capeOverride?: string;
  trailOverride?: string;
  ai?: FighterAI;
  // Guest-side interpolation targets
  netX: number;
  netY: number;
  netVx: number;
  netAttackActive: boolean;
  netBurn: boolean;
  netChill: boolean;
  netPoison: boolean;
}

interface LanBlade {
  ownerSlot: 'p1' | 'p2' | 'b1' | 'b2';
  team: 'A' | 'B';
  x: number;
  y: number;
  vx: number;
  rot: number;
  life: number;
  damage: number;
  facing: number;
  color: number;
}

const EMPTY_INPUT: InputState = {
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

export class LanDuelScene extends Phaser.Scene {
  private launchConfig!: DuelLaunchConfig;
  private lanMode: LanMatchMode = 'lan_pvp';
  private isHost = true;
  private arenaDef!: ArenaDef;

  private arenaRenderer!: ArenaRenderer;
  private vfx!: VfxPool;
  private projectileGfx!: Phaser.GameObjects.Graphics;
  private subBarGfx!: Phaser.GameObjects.Graphics;
  private hud?: DuelHudScene;
  private unsubLan?: () => void;

  private slots: LanSlot[] = [];
  private blades: LanBlade[] = [];
  private netBlades: NetBladeSnapshot[] = [];
  private pendingVfx: NetVfxEvent[] = [];

  private guestInputBuffer: InputState = { ...EMPTY_INPUT };
  private guestInputDirty: InputState = { ...EMPTY_INPUT };
  private lastInputSendTime = 0;
  private lastInputMoveX = 0;
  private lastInputMoveY = 0;
  private lastInputBlock = false;
  private snapshotSendTimer = 0;

  private accumulatorMs = 0;
  private hitStopFrames = 0;
  private worldTimeSec = 0;
  private timeRemaining = 99;
  private roundNumber = 1;
  private teamAWins = 0;
  private teamBWins = 0;
  private matchState: 'INTRO' | 'FIGHTING' | 'ROUND_RESET' | 'TAUNT' | 'ENDED' = 'INTRO';
  private introTimer = 0;
  private roundResetTimer = 0;
  private tauntTimer = 0;
  private winnerTeam: 'A' | 'B' = 'A';
  private endedOverlay?: Phaser.GameObjects.Container;
  private disconnected = false;
  private paused = false;

  private camX = DISPLAY_CONFIG.STAGE_WORLD_WIDTH * 0.5;
  private camY = DISPLAY_CONFIG.ARENA_FLOOR_Y - 195;
  private camZoom = 1.0;

  constructor() {
    super({ key: SCENE_KEYS.LAN_DUEL });
  }

  public init(data: DuelLaunchConfig): void {
    this.launchConfig = data;
    this.lanMode = data.mode === 'lan_coop' ? 'lan_coop' : 'lan_pvp';
    this.isHost = (data.lanRole ?? LanClient.role) !== 'guest';
    this.slots = [];
    this.blades = [];
    this.netBlades = [];
    this.pendingVfx = [];
    this.guestInputBuffer = { ...EMPTY_INPUT };
    this.guestInputDirty = { ...EMPTY_INPUT };
    this.accumulatorMs = 0;
    this.hitStopFrames = 0;
    this.worldTimeSec = 0;
    this.timeRemaining = 99;
    this.roundNumber = 1;
    this.teamAWins = 0;
    this.teamBWins = 0;
    this.matchState = 'INTRO';
    this.introTimer = 0;
    this.roundResetTimer = 0;
    this.tauntTimer = 0;
    this.snapshotSendTimer = 0;
    this.disconnected = false;
    this.paused = false;
    this.endedOverlay = undefined;
    this.hud = undefined;
  }

  public create(): void {
    this.arenaDef = getArena(this.launchConfig.arenaId ?? LanClient.arenaId ?? 'blood_moon_bridge');
    this.arenaRenderer = new ArenaRenderer(this, this.arenaDef);
    this.vfx = new VfxPool(this, 42);
    this.projectileGfx = this.add.graphics().setDepth(34);
    this.subBarGfx = this.add.graphics().setScrollFactor(0).setDepth(65);

    const hostProf: LanPlayerProfile = LanClient.hostProfile ?? LanClient.buildLocalProfile();
    const guestProf: LanPlayerProfile = LanClient.guestProfile ?? {
      ...hostProf,
      name: 'PLAYER 2',
      fighterId: 'crimson_shogun',
      auraColor: '#72efdd'
    };

    const centerX = DISPLAY_CONFIG.STAGE_WORLD_WIDTH * 0.5;
    const aiTier = Math.max(1, Math.min(4, this.launchConfig.lanAiTier ?? LanClient.aiTier ?? 2));

    if (this.lanMode === 'lan_pvp') {
      // 1v1 LAN Duel: P1 (Host, Team A) vs P2 (Guest, Team B)
      const p1 = this.createSlotFromProfile('p1', 'A', centerX - 280, 1, hostProf, '#ffd166');
      const p2 = this.createSlotFromProfile('p2', 'B', centerX + 280, -1, guestProf, '#ff4d6d');
      this.slots = [p1, p2];
    } else {
      // 2v2 Co-op vs Bots: P1 + P2 (Team A) vs Bot 1 + Bot 2 (Team B)
      const p1 = this.createSlotFromProfile('p1', 'A', centerX - 420, 1, hostProf, '#ffd166');
      const p2 = this.createSlotFromProfile('p2', 'A', centerX - 260, 1, guestProf, '#72efdd');

      const bot1Def = FIGHTERS[(aiTier * 2 + 1) % FIGHTERS.length]!;
      const bot2Def = FIGHTERS[(aiTier * 2 + 4) % FIGHTERS.length]!;
      const botHp = 820 + aiTier * 170;
      const botDmg = 0.72 + aiTier * 0.14;

      const b1: LanSlot = {
        slotId: 'b1',
        team: 'B',
        label: bot1Def.name.toUpperCase(),
        rimColor: '#ff4d6d',
        ai: new FighterAI(aiTier),
        entity: new FighterEntity({
          scene: this,
          id: 'enemy',
          x: centerX + 260,
          facing: -1,
          def: bot1Def,
          weapon: getWeapon(bot1Def.defaultWeapon),
          headgear: getHeadgear(bot1Def.defaultHeadgear),
          armor: getArmor(bot1Def.defaultArmor),
          hpOverride: botHp,
          damageMultOverride: botDmg
        }),
        netX: centerX + 260,
        netY: DISPLAY_CONFIG.ARENA_FLOOR_Y,
        netVx: 0,
        netAttackActive: false,
        netBurn: false,
        netChill: false,
        netPoison: false
      };
      const b2: LanSlot = {
        slotId: 'b2',
        team: 'B',
        label: bot2Def.name.toUpperCase(),
        rimColor: '#c77dff',
        ai: new FighterAI(Math.min(5, aiTier + 1)),
        entity: new FighterEntity({
          scene: this,
          id: 'enemy',
          x: centerX + 430,
          facing: -1,
          def: bot2Def,
          weapon: getWeapon(bot2Def.defaultWeapon),
          headgear: getHeadgear(bot2Def.defaultHeadgear),
          armor: getArmor(bot2Def.defaultArmor),
          hpOverride: botHp,
          damageMultOverride: botDmg * 0.96
        }),
        netX: centerX + 430,
        netY: DISPLAY_CONFIG.ARENA_FLOOR_Y,
        netVx: 0,
        netAttackActive: false,
        netBurn: false,
        netChill: false,
        netPoison: false
      };
      this.slots = [p1, p2, b1, b2];
    }

    // Launch DuelHudScene (touch controls enabled for BOTH phones!)
    if (this.scene.isActive(SCENE_KEYS.DUEL_HUD)) {
      this.scene.stop(SCENE_KEYS.DUEL_HUD);
    }
    this.scene.launch(SCENE_KEYS.DUEL_HUD, {
      mode: this.lanMode,
      initialBanner: {
        text: this.lanMode === 'lan_coop' ? '2V2 VS BOTS' : 'LAN 1V1 DUEL',
        color: '#72efdd',
        durationMs: 950
      },
      onPauseToggle: (p: boolean) => {
        // Keep network match running, toggle only local menu overlay state
        this.paused = p;
      },
      onRestart: () => {
        if (this.isHost) {
          this.restartMatch();
        }
      },
      onQuit: () => {
        void this.exitToLobby(true);
      }
    });
    this.hud = this.scene.get(SCENE_KEYS.DUEL_HUD) as DuelHudScene;

    this.cameras.main.setBounds(0, -140, DISPLAY_CONFIG.STAGE_WORLD_WIDTH, 1000);
    this.cameras.main.centerOn(centerX, DISPLAY_CONFIG.ARENA_FLOOR_Y - 195);

    this.unsubLan = LanClient.subscribe({
      onPeerDisconnected: () => {
        this.disconnected = true;
        this.hud?.showBanner('OPPONENT LEFT', '#ff4d6d', 1600);
        this.showMatchEndedOverlay(this.winnerTeam, true);
      },
      onMessage: (msg: LanMessage) => {
        this.handleNetMessage(msg);
      }
    });

    if (this.isHost) {
      this.startRound(true);
    }

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.unsubLan?.();
      this.unsubLan = undefined;
      this.time.removeAllEvents();
      this.tweens.killAll();
      this.hud = undefined;
      this.slots.forEach((s) => s.entity.destroy());
      this.vfx.destroy();
      this.projectileGfx.destroy();
      this.subBarGfx.destroy();
      this.arenaRenderer.destroy();
      this.endedOverlay?.destroy();
      if (this.scene.isActive(SCENE_KEYS.DUEL_HUD)) {
        this.scene.stop(SCENE_KEYS.DUEL_HUD);
      }
    });
  }

  private createSlotFromProfile(
    slotId: 'p1' | 'p2',
    team: 'A' | 'B',
    x: number,
    facing: number,
    profile: LanPlayerProfile,
    fallbackRim: string
  ): LanSlot {
    const fDef = getFighter(profile.fighterId);
    const ent = new FighterEntity({
      scene: this,
      id: 'player',
      x,
      facing,
      def: fDef,
      weapon: getWeapon(profile.weaponId),
      headgear: getHeadgear(profile.headgearId),
      armor: getArmor(profile.armorId),
      weaponLevel: profile.weaponLevel
    });
    return {
      slotId,
      team,
      label: profile.name.toUpperCase(),
      entity: ent,
      rimColor: fallbackRim,
      eyeOverride: profile.eyeColor || undefined,
      capeOverride: profile.capeColor || undefined,
      trailOverride: profile.trailColor || undefined,
      netX: x,
      netY: DISPLAY_CONFIG.ARENA_FLOOR_Y,
      netVx: 0,
      netAttackActive: false,
      netBurn: false,
      netChill: false,
      netPoison: false
    };
  }

  private handleNetMessage(msg: LanMessage): void {
    if (msg.type === 'input' && this.isHost) {
      // Latch edge-triggered button presses so zero taps are ever dropped between ticks!
      const incoming = msg.input;
      this.guestInputBuffer = {
        moveX: incoming.moveX,
        moveY: incoming.moveY,
        blockHeld: incoming.blockHeld,
        slashPressed: this.guestInputBuffer.slashPressed || incoming.slashPressed,
        kickPressed: this.guestInputBuffer.kickPressed || incoming.kickPressed,
        jumpPressed: this.guestInputBuffer.jumpPressed || incoming.jumpPressed,
        rollPressed: this.guestInputBuffer.rollPressed || incoming.rollPressed,
        throwPressed: this.guestInputBuffer.throwPressed || incoming.throwPressed,
        blockJustPressed: this.guestInputBuffer.blockJustPressed || incoming.blockJustPressed,
        specialPressed: this.guestInputBuffer.specialPressed || incoming.specialPressed,
        finisherPressed: this.guestInputBuffer.finisherPressed || incoming.finisherPressed
      };
    } else if (msg.type === 'state' && !this.isHost) {
      this.applyStateSnapshot(msg);
    } else if (msg.type === 'rematch') {
      if (this.isHost) {
        this.restartMatch();
      } else {
        this.scene.restart(this.launchConfig);
      }
    }
  }

  private startRound(isFirst: boolean): void {
    const centerX = DISPLAY_CONFIG.STAGE_WORLD_WIDTH * 0.5;
    this.matchState = 'INTRO';
    this.introTimer = 0;
    this.timeRemaining = 99;
    this.blades = [];
    this.projectileGfx.clear();

    const startPositions: Record<LanSlot['slotId'], { x: number; facing: number }> =
      this.lanMode === 'lan_coop'
        ? {
            p1: { x: centerX - 420, facing: 1 },
            p2: { x: centerX - 240, facing: 1 },
            b1: { x: centerX + 240, facing: -1 },
            b2: { x: centerX + 420, facing: -1 }
          }
        : {
            p1: { x: centerX - 280, facing: 1 },
            p2: { x: centerX + 280, facing: -1 },
            b1: { x: centerX + 280, facing: -1 },
            b2: { x: centerX + 420, facing: -1 }
          };

    for (const s of this.slots) {
      const pos = startPositions[s.slotId];
      s.entity.x = pos.x;
      s.entity.y = DISPLAY_CONFIG.ARENA_FLOOR_Y;
      s.entity.vx = 0;
      s.entity.vy = 0;
      s.entity.facing = pos.facing;
      s.entity.hp = s.entity.maxHp;
      if (isFirst) s.entity.energy = 45;
      s.entity.bladeAmmo = s.entity.maxBladeAmmo;
      s.entity.comboCount = 0;
      s.entity.burnTimer = 0;
      s.entity.chillTimer = 0;
      s.entity.poisonTimer = 0;
      s.entity.setState('INTRO_POSE');
      s.entity.rig.resetCloth(s.entity.x, s.entity.y, pos.facing);
    }

    const label = this.roundNumber === 3 ? 'FINAL ROUND' : `ROUND ${this.roundNumber}`;
    SoundEngine.playGong();
    this.hud?.showBanner(label, this.roundNumber === 3 ? '#ff4d6d' : '#ffd166', 900);
    this.pushVfx({ kind: 'gong' });
    this.pushVfx({ kind: 'banner', text: label, textColor: this.roundNumber === 3 ? '#ff4d6d' : '#ffd166', durationMs: 900 });
  }

  private restartMatch(): void {
    this.endedOverlay?.destroy();
    this.endedOverlay = undefined;
    this.roundNumber = 1;
    this.teamAWins = 0;
    this.teamBWins = 0;
    if (this.isHost) {
      LanClient.send({ type: 'rematch' });
      this.startRound(true);
    }
  }

  public override update(_time: number, deltaMs: number): void {
    const dtReal = Math.min(COMBAT_TIMING.MAX_FRAME_DELTA_MS, Math.max(1, deltaMs)) / 1000;
    this.worldTimeSec += dtReal;

    if (!this.disconnected && !this.paused) {
      if (this.isHost) {
        this.updateHost(dtReal, deltaMs);
      } else {
        this.updateGuest(dtReal);
      }
    }

    this.arenaRenderer.update(dtReal, this.worldTimeSec);
    this.vfx.update(dtReal, DISPLAY_CONFIG.ARENA_FLOOR_Y);
    this.renderFighters(dtReal);
    this.renderBlades(dtReal);
    this.updateCamera(dtReal);
    this.syncHud(dtReal);
  }

  private updateHost(dtReal: number, deltaMs: number): void {
    if (this.matchState === 'INTRO') {
      this.introTimer += dtReal;
      if (this.introTimer >= 1.25) {
        for (const s of this.slots) s.entity.setState('IDLE');
        this.matchState = 'FIGHTING';
        SoundEngine.playGong();
        this.hud?.showBanner('FIGHT!', '#ffd166', 620);
        this.pushVfx({ kind: 'gong' });
        this.pushVfx({ kind: 'banner', text: 'FIGHT!', textColor: '#ffd166', durationMs: 620 });
      }
    } else if (this.matchState === 'ROUND_RESET') {
      this.roundResetTimer += dtReal;
      if (this.roundResetTimer >= 1.45) {
        this.roundNumber += 1;
        this.startRound(false);
      }
    } else if (this.matchState === 'TAUNT') {
      this.tauntTimer += dtReal;
      if (this.tauntTimer >= 1.9) {
        this.matchState = 'ENDED';
        this.showMatchEndedOverlay(this.winnerTeam, false);
      }
    } else if (this.matchState === 'FIGHTING') {
      const clampedMs = Math.min(COMBAT_TIMING.MAX_FRAME_DELTA_MS, Math.max(1, deltaMs));
      this.accumulatorMs = Math.min(this.accumulatorMs + clampedMs, COMBAT_TIMING.MAX_FRAME_DELTA_MS * 2);
      let steps = 0;
      while (this.accumulatorMs >= COMBAT_TIMING.FIXED_DT_MS && steps < 4) {
        this.accumulatorMs -= COMBAT_TIMING.FIXED_DT_MS;
        this.fixedStepHost();
        steps += 1;
      }
    }

    // Stream authoritative snapshot to Guest (~25 Hz)
    this.snapshotSendTimer += dtReal;
    if (this.snapshotSendTimer >= 0.04 || this.pendingVfx.length > 0) {
      this.snapshotSendTimer = 0;
      this.broadcastState();
    }
  }

  private fixedStepHost(): void {
    const dt = COMBAT_TIMING.FIXED_DT_MS / 1000;
    if (this.hitStopFrames > 0) {
      this.hitStopFrames -= 1;
      return;
    }

    this.timeRemaining = Math.max(0, this.timeRemaining - dt);

    const localInput = this.hud?.consumeInput() ?? { ...EMPTY_INPUT };
    const guestInput = this.guestInputBuffer;
    // Reset latched one-shot buttons after consuming
    this.guestInputBuffer = {
      ...EMPTY_INPUT,
      moveX: guestInput.moveX,
      moveY: guestInput.moveY,
      blockHeld: guestInput.blockHeld
    };

    for (const s of this.slots) {
      if (s.entity.hp <= 0) continue;
      const opp = this.getNearestLivingOpponent(s);
      if (!opp) continue;

      const inp: InputState =
        s.slotId === 'p1'
          ? localInput
          : s.slotId === 'p2'
            ? guestInput
            : s.ai?.generateInput(s.entity, opp.entity, dt) ?? EMPTY_INPUT;

      const callbacks: FighterCallbacks = {
        onAttackSwing: (f, move) => {
          if (move.isHeavy) {
            SoundEngine.playHeavySlash();
            this.vfx.spawnSlashArc(f.x + f.facing * 42, f.y - 125, f.facing, 128, 0, s.team === 'A' ? 0xffe5a8 : 0xff5d78);
            this.pushVfx({ kind: 'slash', x: f.x + f.facing * 42, y: f.y - 125, facing: f.facing, color: s.team === 'A' ? 0xffe5a8 : 0xff5d78, heavy: true });
          } else {
            SoundEngine.playSlash(false);
            this.pushVfx({ kind: 'slash', heavy: false });
          }
        },
        onJump: (f) => {
          this.vfx.spawnDust(f.x, DISPLAY_CONFIG.ARENA_FLOOR_Y, 0, 7);
        },
        onRoll: (f) => {
          this.vfx.spawnDust(f.x, DISPLAY_CONFIG.ARENA_FLOOR_Y, f.facing, 8);
        },
        onThrowBlade: (f) => {
          SoundEngine.playThrowBlade();
          const col = s.team === 'A' ? 0x72efdd : 0xff5d78;
          this.blades.push({
            ownerSlot: s.slotId,
            team: s.team,
            x: f.x + f.facing * 48,
            y: f.y - 138,
            vx: f.facing * 1020,
            rot: 0,
            life: 1.4,
            damage: Math.round(f.weapon.damage * 0.68 * f.damageMult),
            facing: f.facing,
            color: col
          });
        },
        onSpecialStart: (f) => {
          SoundEngine.playFinisherStart();
          const label = getSpecialName(f.weapon.archetype);
          this.vfx.spawnShockwave(f.x, f.y - 110, 0xc77dff, 165);
          this.vfx.spawnCallout(f.x, f.y - 215, label, '#e0aaff', 26);
          this.pushVfx({ kind: 'special', x: f.x, y: f.y - 110, text: label });
        },
        onFinisherStart: () => {
          // Disabled in LAN to keep both phones strictly synchronized
        }
      };

      s.entity.fixedUpdate(inp, opp.entity, ARENA_MIN_X, ARENA_MAX_X, callbacks);
    }

    // Soft body separation so teammates & foes don't completely stack
    for (let i = 0; i < this.slots.length; i += 1) {
      for (let j = i + 1; j < this.slots.length; j += 1) {
        const a = this.slots[i]!.entity;
        const b = this.slots[j]!.entity;
        if (a.hp <= 0 || b.hp <= 0) continue;
        const dx = b.x - a.x;
        const minSep = 68;
        if (Math.abs(dx) < minSep && Math.abs(a.y - b.y) < 105) {
          const push = (minSep - Math.abs(dx)) * 0.5;
          const sign = dx >= 0 ? 1 : -1;
          a.x = Phaser.Math.Clamp(a.x - sign * push, ARENA_MIN_X, ARENA_MAX_X);
          b.x = Phaser.Math.Clamp(b.x + sign * push, ARENA_MIN_X, ARENA_MAX_X);
        }
      }
    }

    // Resolve melee hits (friendly fire OFF — team check!)
    for (const att of this.slots) {
      if (att.entity.hp <= 0 || !att.entity.isAttackActive() || att.entity.hitAppliedThisSwing) {
        continue;
      }
      for (const def of this.slots) {
        if (def.team === att.team || def.entity.hp <= 0 || def.entity.isInvulnerable()) continue;
        if (this.tryApplyMeleeHit(att, def)) break;
      }
    }

    // Update thrown kunai projectiles
    for (let i = this.blades.length - 1; i >= 0; i -= 1) {
      const b = this.blades[i]!;
      b.life -= dt;
      b.x += b.vx * dt;
      b.rot += b.facing * dt * 26;
      if (b.life <= 0 || b.x < 120 || b.x > DISPLAY_CONFIG.STAGE_WORLD_WIDTH - 120) {
        this.blades.splice(i, 1);
        continue;
      }
      for (const target of this.slots) {
        if (target.team === b.team || target.entity.hp <= 0 || target.entity.isInvulnerable()) continue;
        const hit = checkWeaponHit(
          { x: b.x - 16, y: b.y },
          { x: b.x + 16, y: b.y },
          14,
          target.entity.rig.getHurtboxes()
        );
        if (hit.hit) {
          this.blades.splice(i, 1);
          if (target.entity.isInParryWindow()) {
            target.entity.gainEnergy(18);
            this.vfx.spawnSparks(hit.point.x, hit.point.y, 18, 0xffd166);
            this.vfx.spawnCallout(hit.point.x, hit.point.y - 44, 'DEFLECT!', '#ffd166', 26);
            SoundEngine.playParry();
            this.pushVfx({ kind: 'parry', x: hit.point.x, y: hit.point.y });
          } else if (target.entity.state === 'BLOCK') {
            target.entity.hp = Math.max(1, target.entity.hp - Math.round(b.damage * 0.25));
            this.vfx.spawnSparks(hit.point.x, hit.point.y, 10, 0xb8dcff);
            SoundEngine.playBlock();
            this.pushVfx({ kind: 'block', x: hit.point.x, y: hit.point.y });
          } else {
            target.entity.applyHitReaction(b.damage, 210, 0, 12, b.facing, false);
            this.vfx.spawnInkSplash(hit.point.x, hit.point.y, b.facing, 14, true);
            this.vfx.spawnSparks(hit.point.x, hit.point.y, 12, b.color);
            SoundEngine.playHit(false, true);
            this.pushVfx({ kind: 'hit', x: hit.point.x, y: hit.point.y, facing: b.facing, heavy: false, crit: true });
          }
          break;
        }
      }
    }

    // Check round end condition
    const teamAAlive = this.slots.some((s) => s.team === 'A' && s.entity.hp > 0);
    const teamBAlive = this.slots.some((s) => s.team === 'B' && s.entity.hp > 0);
    if (!teamAAlive || !teamBAlive) {
      this.finishRound(teamAAlive ? 'A' : 'B');
    } else if (this.timeRemaining <= 0) {
      const aRatio = this.getTeamHpRatio('A');
      const bRatio = this.getTeamHpRatio('B');
      this.finishRound(aRatio >= bRatio ? 'A' : 'B');
    }
  }

  private tryApplyMeleeHit(att: LanSlot, def: LanSlot): boolean {
    const move = att.entity.activeMove;
    if (!move) return false;
    const segStart = move.isKick ? att.entity.rig.kickStart : att.entity.rig.weaponStart;
    const segEnd = move.isKick ? att.entity.rig.kickEnd : att.entity.rig.weaponEnd;
    const result = checkWeaponHit(segStart, segEnd, move.hitRadius, def.entity.rig.getHurtboxes());
    if (!result.hit) return false;

    att.entity.hitAppliedThisSwing = true;

    if (def.entity.isInParryWindow()) {
      att.entity.applyParried();
      def.entity.gainEnergy(22);
      this.hitStopFrames = 6;
      this.vfx.spawnSparks(result.point.x, result.point.y, 24, 0xffe599);
      this.vfx.spawnShockwave(result.point.x, result.point.y, 0xffd166, 130);
      this.vfx.spawnCallout(result.point.x, result.point.y - 50, 'PARRY!', '#ffd166', 32);
      SoundEngine.playParry();
      this.pushVfx({ kind: 'parry', x: result.point.x, y: result.point.y });
      return true;
    }

    if (def.entity.state === 'BLOCK' && !move.isSpecial) {
      const chip = Math.round(att.entity.weapon.damage * move.damageMult * 0.16 * att.entity.damageMult);
      def.entity.hp = Math.max(1, def.entity.hp - chip);
      def.entity.vx = att.entity.facing * move.knockbackX * 0.42;
      att.entity.gainEnergy(move.energyGain * 0.45);
      this.hitStopFrames = 3;
      this.vfx.spawnSparks(result.point.x, result.point.y, 12, 0xb8dcff);
      SoundEngine.playBlock();
      this.pushVfx({ kind: 'block', x: result.point.x, y: result.point.y });
      return true;
    }

    const isCrit = result.part === 'head' || Math.random() < att.entity.critChance;
    const dmg =
      att.entity.weapon.damage * move.damageMult * att.entity.damageMult * (isCrit ? 1.42 : 1.0);
    def.entity.applyHitReaction(
      dmg,
      move.knockbackX,
      move.knockbackY,
      move.hitStunFrames,
      att.entity.facing,
      Boolean(move.isHeavy)
    );
    att.entity.gainEnergy(move.energyGain * att.entity.energyGainMult);
    att.entity.comboCount += 1;
    att.entity.comboTimer = 2.4;
    this.hitStopFrames = Math.min(6, move.hitStopFrames);

    this.vfx.spawnInkSplash(result.point.x, result.point.y, att.entity.facing, move.isHeavy ? 18 : 10, true);
    this.vfx.spawnSparks(result.point.x, result.point.y, move.isHeavy ? 16 : 9, isCrit ? 0xffd166 : 0xffffff);
    if (move.isHeavy || isCrit) {
      this.cameras.main.shake(120, 0.01);
    }
    if (isCrit) {
      this.vfx.spawnCallout(result.point.x, result.point.y - 48, 'CRIT!', '#ffd166', 28);
    }
    SoundEngine.playHit(Boolean(move.isHeavy), isCrit);
    void NativeBridge.triggerHaptic(move.isHeavy || isCrit ? 'heavy' : 'medium');
    this.pushVfx({
      kind: 'hit',
      x: result.point.x,
      y: result.point.y,
      facing: att.entity.facing,
      heavy: Boolean(move.isHeavy),
      crit: isCrit
    });
    return true;
  }

  private finishRound(winTeam: 'A' | 'B'): void {
    if (winTeam === 'A') this.teamAWins += 1;
    else this.teamBWins += 1;
    this.winnerTeam = winTeam;

    const matchOver = this.teamAWins >= 2 || this.teamBWins >= 2;
    if (!matchOver) {
      this.matchState = 'ROUND_RESET';
      this.roundResetTimer = 0;
      const msg =
        this.lanMode === 'lan_coop'
          ? winTeam === 'A'
            ? `ROUND ${this.roundNumber} — TEAM WIN!`
            : `ROUND ${this.roundNumber} — BOTS WIN`
          : winTeam === 'A'
            ? `ROUND ${this.roundNumber} — P1 WIN`
            : `ROUND ${this.roundNumber} — P2 WIN`;
      SoundEngine.playGong();
      this.hud?.showBanner(msg, winTeam === 'A' ? '#ffd166' : '#ff4d6d', 1100);
      this.pushVfx({ kind: 'gong' });
      this.pushVfx({ kind: 'banner', text: msg, textColor: winTeam === 'A' ? '#ffd166' : '#ff4d6d', durationMs: 1100 });
      return;
    }

    this.matchState = 'TAUNT';
    this.tauntTimer = 0;
    for (const s of this.slots) {
      if (s.team === winTeam && s.entity.hp > 0) s.entity.setState('VICTORY');
      else s.entity.setState('DEFEATED');
    }
    SoundEngine.playVictory();
    const koText =
      this.lanMode === 'lan_coop'
        ? winTeam === 'A'
          ? 'TEAM VICTORY!'
          : 'BOTS WIN!'
        : winTeam === 'A'
          ? 'PLAYER 1 WINS!'
          : 'PLAYER 2 WINS!';
    this.hud?.showBanner(koText, winTeam === 'A' ? '#ffd166' : '#ff4d6d', 1200);
    this.pushVfx({ kind: 'ko', text: koText, textColor: winTeam === 'A' ? '#ffd166' : '#ff4d6d' });
  }

  private updateGuest(dtReal: number): void {
    const inp = this.hud?.consumeInput() ?? { ...EMPTY_INPUT };

    // Accumulate edge-triggered presses until send tick
    this.guestInputDirty.slashPressed ||= inp.slashPressed;
    this.guestInputDirty.kickPressed ||= inp.kickPressed;
    this.guestInputDirty.jumpPressed ||= inp.jumpPressed;
    this.guestInputDirty.rollPressed ||= inp.rollPressed;
    this.guestInputDirty.throwPressed ||= inp.throwPressed;
    this.guestInputDirty.blockJustPressed ||= inp.blockJustPressed;
    this.guestInputDirty.specialPressed ||= inp.specialPressed;
    this.guestInputDirty.finisherPressed ||= inp.finisherPressed;

    this.lastInputSendTime += dtReal;
    const axisChanged =
      Math.abs(inp.moveX - this.lastInputMoveX) > 0.15 ||
      Math.abs(inp.moveY - this.lastInputMoveY) > 0.15 ||
      inp.blockHeld !== this.lastInputBlock;
    const hasButton =
      this.guestInputDirty.slashPressed ||
      this.guestInputDirty.kickPressed ||
      this.guestInputDirty.jumpPressed ||
      this.guestInputDirty.rollPressed ||
      this.guestInputDirty.throwPressed ||
      this.guestInputDirty.blockJustPressed ||
      this.guestInputDirty.specialPressed;

    if (hasButton || axisChanged || this.lastInputSendTime >= 0.05) {
      this.lastInputSendTime = 0;
      this.lastInputMoveX = inp.moveX;
      this.lastInputMoveY = inp.moveY;
      this.lastInputBlock = inp.blockHeld;
      LanClient.send({
        type: 'input',
        input: {
          ...this.guestInputDirty,
          moveX: inp.moveX,
          moveY: inp.moveY,
          blockHeld: inp.blockHeld
        }
      });
      this.guestInputDirty = { ...EMPTY_INPUT };
    }

    // Smoothly interpolate all fighters toward latest authoritative Host snapshot
    for (const s of this.slots) {
      s.entity.x = Phaser.Math.Linear(s.entity.x, s.netX, Math.min(1, dtReal * 18));
      s.entity.y = Phaser.Math.Linear(s.entity.y, s.netY, Math.min(1, dtReal * 18));
      s.entity.vx = s.netVx;
    }
  }

  private broadcastState(): void {
    const fighters: NetFighterSnapshot[] = this.slots.map((s) => ({
      id: s.slotId,
      team: s.team,
      x: Math.round(s.entity.x),
      y: Math.round(s.entity.y),
      vx: Math.round(s.entity.vx),
      facing: s.entity.facing,
      hp: Math.round(s.entity.hp),
      maxHp: Math.round(s.entity.maxHp),
      energy: Math.round(s.entity.energy),
      bladeAmmo: s.entity.bladeAmmo,
      comboCount: s.entity.comboCount,
      state: s.entity.state,
      stateFrame: s.entity.stateFrame,
      moveProgress: Number(s.entity.getMoveProgress().toFixed(2)),
      attackActive: s.entity.isAttackActive(),
      burn: s.entity.burnTimer > 0,
      chill: s.entity.chillTimer > 0,
      poison: s.entity.poisonTimer > 0
    }));
    const blades: NetBladeSnapshot[] = this.blades.map((b) => ({
      x: Math.round(b.x),
      y: Math.round(b.y),
      vx: Math.round(b.vx),
      rot: Number(b.rot.toFixed(2)),
      facing: b.facing,
      color: b.color
    }));
    const vfx = this.pendingVfx.length > 0 ? this.pendingVfx.splice(0, 12) : undefined;
    LanClient.send({
      type: 'state',
      matchState: this.matchState,
      roundNumber: this.roundNumber,
      timeRemaining: Math.round(this.timeRemaining * 10) / 10,
      teamAWins: this.teamAWins,
      teamBWins: this.teamBWins,
      fighters,
      blades,
      vfx,
      winnerTeam: this.matchState === 'ENDED' || this.matchState === 'TAUNT' ? this.winnerTeam : undefined
    });
  }

  private applyStateSnapshot(msg: Extract<LanMessage, { type: 'state' }>): void {
    const prevState = this.matchState;
    this.matchState = msg.matchState;
    this.roundNumber = msg.roundNumber;
    this.timeRemaining = msg.timeRemaining;
    this.teamAWins = msg.teamAWins;
    this.teamBWins = msg.teamBWins;
    if (msg.winnerTeam) this.winnerTeam = msg.winnerTeam;

    for (const snap of msg.fighters) {
      const slot = this.slots.find((s) => s.slotId === snap.id);
      if (!slot) continue;
      slot.netX = snap.x;
      slot.netY = snap.y;
      slot.netVx = snap.vx;
      slot.netAttackActive = snap.attackActive;
      slot.netBurn = snap.burn;
      slot.netChill = snap.chill;
      slot.netPoison = snap.poison;
      slot.entity.facing = snap.facing;
      slot.entity.hp = snap.hp;
      slot.entity.maxHp = snap.maxHp;
      slot.entity.energy = snap.energy;
      slot.entity.bladeAmmo = snap.bladeAmmo;
      slot.entity.comboCount = snap.comboCount;
      slot.entity.state = snap.state;
      slot.entity.stateFrame = snap.stateFrame;
    }
    this.netBlades = msg.blades;

    if (msg.vfx) {
      for (const ev of msg.vfx) {
        this.playRemoteVfx(ev);
      }
    }

    if (msg.matchState === 'ENDED' && prevState !== 'ENDED') {
      this.showMatchEndedOverlay(this.winnerTeam, false);
    }
  }

  private playRemoteVfx(ev: NetVfxEvent): void {
    if (ev.kind === 'hit' && ev.x !== undefined && ev.y !== undefined) {
      this.vfx.spawnInkSplash(ev.x, ev.y, ev.facing ?? 1, ev.heavy ? 18 : 10, true);
      this.vfx.spawnSparks(ev.x, ev.y, ev.heavy ? 16 : 9, ev.crit ? 0xffd166 : 0xffffff);
      SoundEngine.playHit(Boolean(ev.heavy), Boolean(ev.crit));
      if (ev.heavy || ev.crit) this.cameras.main.shake(120, 0.01);
    } else if (ev.kind === 'parry' && ev.x !== undefined && ev.y !== undefined) {
      this.vfx.spawnSparks(ev.x, ev.y, 24, 0xffe599);
      this.vfx.spawnShockwave(ev.x, ev.y, 0xffd166, 130);
      this.vfx.spawnCallout(ev.x, ev.y - 50, 'PARRY!', '#ffd166', 32);
      SoundEngine.playParry();
    } else if (ev.kind === 'block' && ev.x !== undefined && ev.y !== undefined) {
      this.vfx.spawnSparks(ev.x, ev.y, 12, 0xb8dcff);
      SoundEngine.playBlock();
    } else if (ev.kind === 'slash') {
      if (ev.heavy && ev.x !== undefined && ev.y !== undefined) {
        SoundEngine.playHeavySlash();
        this.vfx.spawnSlashArc(ev.x, ev.y, ev.facing ?? 1, 128, 0, ev.color ?? 0xffe5a8);
      } else {
        SoundEngine.playSlash(false);
      }
    } else if (ev.kind === 'special' && ev.x !== undefined && ev.y !== undefined) {
      SoundEngine.playFinisherStart();
      this.vfx.spawnShockwave(ev.x, ev.y, 0xc77dff, 165);
      if (ev.text) this.vfx.spawnCallout(ev.x, ev.y - 105, ev.text, '#e0aaff', 26);
    } else if (ev.kind === 'gong') {
      SoundEngine.playGong();
    } else if (ev.kind === 'banner' && ev.text) {
      this.hud?.showBanner(ev.text, ev.textColor ?? '#ffd166', ev.durationMs ?? 900);
    } else if (ev.kind === 'ko' && ev.text) {
      SoundEngine.playVictory();
      this.hud?.showBanner(ev.text, ev.textColor ?? '#ffd166', 1200);
    }
  }

  private pushVfx(ev: NetVfxEvent): void {
    if (this.pendingVfx.length < 18) this.pendingVfx.push(ev);
  }

  private getNearestLivingOpponent(slot: LanSlot): LanSlot | null {
    let best: LanSlot | null = null;
    let bestDist = Number.POSITIVE_INFINITY;
    for (const s of this.slots) {
      if (s.team === slot.team || s.entity.hp <= 0) continue;
      const d = Math.abs(s.entity.x - slot.entity.x);
      if (d < bestDist) {
        bestDist = d;
        best = s;
      }
    }
    return best;
  }

  private getTeamHpRatio(team: 'A' | 'B'): number {
    const members = this.slots.filter((s) => s.team === team);
    if (members.length === 0) return 0;
    const sum = members.reduce((acc, s) => acc + Math.max(0, s.entity.hp), 0);
    const max = members.reduce((acc, s) => acc + Math.max(1, s.entity.maxHp), 0);
    return sum / max;
  }

  private renderFighters(dtSec: number): void {
    for (const s of this.slots) {
      s.entity.rig.updateAndDraw({
        x: s.entity.x,
        y: s.entity.y,
        vx: s.entity.vx,
        facing: s.entity.facing,
        state: s.entity.state,
        stateFrame: s.entity.stateFrame,
        moveProgress: this.isHost ? s.entity.getMoveProgress() : 0.45,
        floorY: DISPLAY_CONFIG.ARENA_FLOOR_Y,
        timeSec: this.worldTimeSec,
        dtSec,
        rimColorHex: s.rimColor,
        shadowOffsetX: this.arenaDef.shadowOffsetX,
        fighter: s.entity.def,
        weapon: s.entity.weapon,
        headgear: s.entity.headgear,
        armor: s.entity.armor,
        showTrail:
          (this.isHost ? s.entity.isAttackActive() : s.netAttackActive) ||
          s.entity.state === 'SPECIAL_ART',
        isEnemy: s.team === 'B',
        eyeColorOverride: s.eyeOverride,
        capeColorOverride: s.capeOverride,
        trailColorOverride: s.trailOverride
      });
    }
  }

  private renderBlades(dtSec: number): void {
    const g = this.projectileGfx;
    g.clear();
    const list = this.isHost ? this.blades : this.netBlades;
    for (const b of list) {
      const rot = this.isHost ? b.rot : b.rot + dtSec * 12;
      g.lineStyle(4, b.color, 0.55);
      g.lineBetween(b.x, b.y, b.x - b.vx * 0.04, b.y);
      g.fillStyle(0xf2ece1, 1);
      g.lineStyle(2.4, b.color, 1);
      for (let arm = 0; arm < 4; arm += 1) {
        const ang = rot + (arm * Math.PI) / 2;
        g.fillTriangle(
          b.x,
          b.y,
          b.x + Math.cos(ang + 0.5) * 6,
          b.y + Math.sin(ang + 0.5) * 6,
          b.x + Math.cos(ang) * 18,
          b.y + Math.sin(ang) * 18
        );
      }
    }
  }

  private updateCamera(dtSec: number): void {
    const alive = this.slots.filter((s) => s.entity.hp > 0);
    const list = alive.length > 0 ? alive : this.slots;
    let minX = Number.POSITIVE_INFINITY;
    let maxX = Number.NEGATIVE_INFINITY;
    for (const s of list) {
      minX = Math.min(minX, s.entity.x);
      maxX = Math.max(maxX, s.entity.x);
    }
    const targetX = (minX + maxX) * 0.5;
    const span = Math.max(260, maxX - minX);
    const targetZoom = Phaser.Math.Clamp(1.18 - span / 1700, 0.84, 1.12);
    this.camX = Phaser.Math.Linear(this.camX, targetX, dtSec * 6.2);
    this.camY = Phaser.Math.Linear(this.camY, DISPLAY_CONFIG.ARENA_FLOOR_Y - 195, dtSec * 5.5);
    this.camZoom = Phaser.Math.Linear(this.camZoom, targetZoom, dtSec * 5.0);
    this.cameras.main.setZoom(this.camZoom);
    this.cameras.main.centerOn(this.camX, this.camY);
  }

  private syncHud(dtSec: number): void {
    const p1 = this.slots.find((s) => s.slotId === 'p1');
    const p2 = this.slots.find((s) => s.slotId === 'p2');
    const mySlot = this.isHost ? p1 : p2;
    const teamARatio = this.getTeamHpRatio('A');
    const teamBRatio = this.getTeamHpRatio('B');

    this.hud?.syncSnapshot(
      {
        playerName: this.lanMode === 'lan_coop' ? `TEAM (${p1?.label ?? 'P1'} + ${p2?.label ?? 'P2'})` : (p1?.label ?? 'P1'),
        enemyName: this.lanMode === 'lan_coop' ? 'BOT DUO' : (p2?.label ?? 'P2'),
        stageLabel:
          this.lanMode === 'lan_coop'
            ? `LAN 2V2 CO-OP  •  CODE ${LanClient.roomCode}`
            : `LAN 1V1 DUEL  •  CODE ${LanClient.roomCode}`,
        playerHpRatio: teamARatio,
        enemyHpRatio: teamBRatio,
        playerEnergyRatio: (mySlot?.entity.energy ?? 0) / 100,
        enemyEnergyRatio: (this.lanMode === 'lan_coop' ? this.slots[2]?.entity.energy ?? 0 : p2?.entity.energy ?? 0) / 100,
        playerBlades: mySlot?.entity.bladeAmmo ?? 0,
        maxBlades: mySlot?.entity.maxBladeAmmo ?? 3,
        playerRoundWins: this.teamAWins,
        enemyRoundWins: this.teamBWins,
        roundNumber: this.roundNumber,
        timeRemaining: this.timeRemaining,
        comboCount: mySlot?.entity.comboCount ?? 0,
        finisherReady: false,
        specialReady: (mySlot?.entity.energy ?? 0) >= 100
      },
      dtSec
    );

    // In 2v2 Co-op, also render crisp individual teammate & bot mini-HP bars!
    const g = this.subBarGfx;
    g.clear();
    if (this.lanMode === 'lan_coop') {
      const w = this.scale.width;
      const drawMini = (x: number, y: number, barW: number, ratio: number, col: number): void => {
        g.fillStyle(0x0a080f, 0.86);
        g.fillRect(x, y, barW, 8);
        g.fillStyle(col, 1);
        g.fillRect(x + 1, y + 1, Math.max(0, (barW - 2) * ratio), 6);
        g.lineStyle(1.5, 0xf2ece1, 0.45);
        g.strokeRect(x, y, barW, 8);
      };
      const b1 = this.slots.find((s) => s.slotId === 'b1');
      const b2 = this.slots.find((s) => s.slotId === 'b2');
      if (p1) drawMini(32, 132, 128, Math.max(0, p1.entity.hp / p1.entity.maxHp), 0xffd166);
      if (p2) drawMini(168, 132, 128, Math.max(0, p2.entity.hp / p2.entity.maxHp), 0x72efdd);
      if (b1) drawMini(w - 32 - 128, 132, 128, Math.max(0, b1.entity.hp / b1.entity.maxHp), 0xff4d6d);
      if (b2) drawMini(w - 32 - 264, 132, 128, Math.max(0, b2.entity.hp / b2.entity.maxHp), 0xc77dff);
    }
  }

  private showMatchEndedOverlay(winTeam: 'A' | 'B', peerLeft: boolean): void {
    if (this.endedOverlay) return;
    const w = this.scale.width;
    const h = this.scale.height;
    const c = this.add.container(0, 0).setScrollFactor(0).setDepth(130);
    const dim = this.add.rectangle(w * 0.5, h * 0.5, w, h, 0x050308, 0.78).setInteractive();

    const myTeam: 'A' | 'B' = this.lanMode === 'lan_coop' ? 'A' : this.isHost ? 'A' : 'B';
    const iWon = winTeam === myTeam;
    const headline = peerLeft
      ? 'DISCONNECTED'
      : iWon
        ? 'VICTORY!'
        : 'DEFEATED';

    const title = this.add
      .text(w * 0.5, h * 0.28, headline, {
        fontFamily: FONTS.DISPLAY,
        fontSize: '64px',
        color: peerLeft ? '#ffd166' : iWon ? '#ffd166' : '#ff4d6d',
        stroke: '#06070a',
        strokeThickness: 10
      })
      .setOrigin(0.5);

    const score = this.add
      .text(w * 0.5, h * 0.4, `SCORE:  ${this.teamAWins}  —  ${this.teamBWins}`, {
        fontFamily: FONTS.HEADING,
        fontSize: '26px',
        color: '#f2ece1'
      })
      .setOrigin(0.5);

    c.add([dim, title, score]);

    if (!peerLeft && this.isHost) {
      const rematch = createSamuraiButton({
        scene: this,
        x: w * 0.5,
        y: h * 0.55,
        width: 280,
        height: 58,
        label: 'REMATCH',
        fillColor: 0x4b1021,
        borderColor: 0xffd166,
        fontSize: 22,
        scrollFactor: 0,
        onClick: () => this.restartMatch()
      });
      c.add(rematch);
    }

    const lobby = createSamuraiButton({
      scene: this,
      x: w * 0.5,
      y: h * 0.68,
      width: 280,
      height: 54,
      label: peerLeft ? 'MAIN MENU' : 'BACK TO LOBBY',
      fillColor: 0x12262a,
      borderColor: 0x72efdd,
      fontSize: 19,
      scrollFactor: 0,
      onClick: () => {
        void this.exitToLobby(peerLeft);
      }
    });
    c.add(lobby);

    this.endedOverlay = c;
  }

  private async exitToLobby(fullDisconnect: boolean): Promise<void> {
    if (this.scene.isActive(SCENE_KEYS.DUEL_HUD)) {
      this.scene.stop(SCENE_KEYS.DUEL_HUD);
    }
    if (fullDisconnect) {
      await LanClient.stop();
      this.scene.start(SCENE_KEYS.MAIN_MENU);
    } else {
      this.scene.start(SCENE_KEYS.LAN_LOBBY, { stayInLobby: true });
    }
  }
}
