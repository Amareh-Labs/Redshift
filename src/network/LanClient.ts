import { Capacitor, registerPlugin } from '@capacitor/core';
import type { ElementEnchant, FighterState, InputState } from '@/types/GameTypes';
import { decodeRoomCodeToIp, encodeIpToRoomCode } from '@/network/RoomCode';
import { SaveManager } from '@/state/SaveManager';

export const LAN_PORT = 18888;

export type LanMatchMode = 'lan_pvp' | 'lan_coop';

export interface LanPlayerProfile {
  name: string;
  fighterId: string;
  weaponId: string;
  headgearId: string;
  armorId: string;
  weaponLevel: number;
  enchant: ElementEnchant;
  auraColor: string;
  eyeColor: string;
  capeColor: string;
  trailColor: string;
}

export interface NetFighterSnapshot {
  id: string;
  team: 'A' | 'B';
  x: number;
  y: number;
  vx: number;
  facing: number;
  hp: number;
  maxHp: number;
  energy: number;
  bladeAmmo: number;
  comboCount: number;
  state: FighterState;
  stateFrame: number;
  moveProgress: number;
  attackActive: boolean;
  burn: boolean;
  chill: boolean;
  poison: boolean;
}

export interface NetBladeSnapshot {
  x: number;
  y: number;
  vx: number;
  rot: number;
  facing: number;
  color: number;
}

export interface NetVfxEvent {
  kind: 'hit' | 'parry' | 'block' | 'slash' | 'special' | 'dust' | 'callout' | 'ko' | 'banner' | 'shake' | 'gong';
  x?: number;
  y?: number;
  facing?: number;
  color?: number;
  heavy?: boolean;
  crit?: boolean;
  text?: string;
  textColor?: string;
  size?: number;
  durationMs?: number;
}

export type LanMessage =
  | { type: 'hello'; profile: LanPlayerProfile }
  | {
      type: 'lobby_state';
      lanMode: LanMatchMode;
      arenaId: string;
      aiTier: number;
      hostProfile: LanPlayerProfile;
      guestProfile: LanPlayerProfile | null;
      guestReady: boolean;
    }
  | { type: 'guest_ready'; ready: boolean }
  | {
      type: 'start_match';
      lanMode: LanMatchMode;
      arenaId: string;
      aiTier: number;
      hostProfile: LanPlayerProfile;
      guestProfile: LanPlayerProfile;
    }
  | { type: 'input'; input: InputState }
  | {
      type: 'state';
      matchState: 'INTRO' | 'FIGHTING' | 'ROUND_RESET' | 'TAUNT' | 'ENDED';
      roundNumber: number;
      timeRemaining: number;
      teamAWins: number;
      teamBWins: number;
      fighters: NetFighterSnapshot[];
      blades: NetBladeSnapshot[];
      vfx?: NetVfxEvent[];
      winnerTeam?: 'A' | 'B';
    }
  | { type: 'rematch' }
  | { type: 'leave' };

interface NativeLanEvent {
  type: 'peerConnected' | 'peerDisconnected' | 'connected' | 'disconnected' | 'message';
  data?: string;
  host?: string;
  port?: number;
}

interface NativeLanPlugin {
  getLocalInfo(): Promise<{ ip: string; allIps: string[]; port: number }>;
  host(opts: { port?: number }): Promise<{ ip: string; allIps: string[]; port: number }>;
  connect(opts: { host: string; port?: number; timeoutMs?: number }): Promise<{ connected: boolean; host: string; port: number }>;
  send(opts: { payload: string }): Promise<{ sent: boolean }>;
  stop(): Promise<{ stopped: boolean }>;
  addListener(
    eventName: 'lanEvent',
    listenerFunc: (event: NativeLanEvent) => void
  ): Promise<{ remove: () => Promise<void> }>;
}

const NativeLan = registerPlugin<NativeLanPlugin>('LanMultiplayer');

export interface LanSessionCallbacks {
  onPeerConnected?: () => void;
  onPeerDisconnected?: () => void;
  onMessage?: (msg: LanMessage) => void;
}

class LanClientService {
  public role: 'none' | 'host' | 'guest' = 'none';
  public connected = false;
  public roomCode = '';
  public hostIp = '';
  public allIps: string[] = [];
  public lanMode: LanMatchMode = 'lan_pvp';
  public arenaId = 'blood_moon_bridge';
  public aiTier = 2;
  public hostProfile: LanPlayerProfile | null = null;
  public guestProfile: LanPlayerProfile | null = null;
  public guestReady = false;

  private nativeListenerBound = false;
  private channel: BroadcastChannel | null = null;
  private listeners = new Set<LanSessionCallbacks>();

  public buildLocalProfile(): LanPlayerProfile {
    const s = SaveManager.get();
    return {
      name: SaveManager.getPlayerDisplayName('RONIN'),
      fighterId: s.selectedFighterId,
      weaponId: s.selectedWeaponId,
      headgearId: s.selectedHeadgearId,
      armorId: s.selectedArmorId,
      weaponLevel: SaveManager.getWeaponLevel(s.selectedWeaponId),
      enchant: s.selectedEnchant,
      auraColor: s.selectedAuraColor || '#ffd166',
      eyeColor: s.selectedEyeColor || '',
      capeColor: s.selectedCapeColor || '',
      trailColor: s.selectedTrailColor || ''
    };
  }

  public subscribe(cb: LanSessionCallbacks): () => void {
    this.listeners.add(cb);
    return () => {
      this.listeners.delete(cb);
    };
  }

  private isNative(): boolean {
    return Capacitor.isNativePlatform();
  }

  private async ensureNativeListener(): Promise<void> {
    if (this.nativeListenerBound || !this.isNative()) return;
    this.nativeListenerBound = true;
    await NativeLan.addListener('lanEvent', (ev) => {
      if (ev.type === 'peerConnected' || ev.type === 'connected') {
        this.connected = true;
        this.listeners.forEach((l) => l.onPeerConnected?.());
      } else if (ev.type === 'peerDisconnected' || ev.type === 'disconnected') {
        this.connected = false;
        this.guestProfile = null;
        this.guestReady = false;
        this.listeners.forEach((l) => l.onPeerDisconnected?.());
      } else if (ev.type === 'message' && ev.data) {
        try {
          const parsed = JSON.parse(ev.data) as LanMessage;
          this.handleIncoming(parsed);
        } catch {
          // Ignore malformed line
        }
      }
    });
  }

  private handleIncoming(msg: LanMessage): void {
    if (msg.type === 'hello') {
      if (this.role === 'host') {
        this.guestProfile = msg.profile;
        this.guestReady = false;
        this.broadcastLobbyState();
      } else if (this.role === 'guest') {
        this.hostProfile = msg.profile;
      }
    } else if (msg.type === 'lobby_state') {
      if (this.role === 'guest') {
        this.lanMode = msg.lanMode;
        this.arenaId = msg.arenaId;
        this.aiTier = msg.aiTier;
        this.hostProfile = msg.hostProfile;
        this.guestProfile = msg.guestProfile;
        this.guestReady = msg.guestReady;
      }
    } else if (msg.type === 'guest_ready') {
      if (this.role === 'host') {
        this.guestReady = msg.ready;
        this.broadcastLobbyState();
      }
    } else if (msg.type === 'start_match') {
      this.lanMode = msg.lanMode;
      this.arenaId = msg.arenaId;
      this.aiTier = msg.aiTier;
      this.hostProfile = msg.hostProfile;
      this.guestProfile = msg.guestProfile;
    } else if (msg.type === 'leave') {
      this.connected = false;
      this.guestProfile = null;
      this.guestReady = false;
      this.listeners.forEach((l) => l.onPeerDisconnected?.());
      return;
    }
    this.listeners.forEach((l) => l.onMessage?.(msg));
  }

  public async hostRoom(): Promise<{ code: string; ip: string; allIps: string[]; isWebFallback: boolean }> {
    await this.stop();
    this.role = 'host';
    this.connected = false;
    this.hostProfile = this.buildLocalProfile();
    this.guestProfile = null;
    this.guestReady = false;

    if (this.isNative()) {
      await this.ensureNativeListener();
      const res = await NativeLan.host({ port: LAN_PORT });
      this.hostIp = res.ip || '192.168.43.1';
      this.allIps = res.allIps ?? [this.hostIp];
      this.roomCode = encodeIpToRoomCode(this.hostIp);
      return { code: this.roomCode, ip: this.hostIp, allIps: this.allIps, isWebFallback: false };
    }

    // Browser BroadcastChannel fallback (allows live multi-tab LAN testing on PC!)
    const fakeSub = 100 + Math.floor(Math.random() * 140);
    const fakeHost = 10 + Math.floor(Math.random() * 200);
    this.hostIp = `192.168.${fakeSub}.${fakeHost}`;
    this.allIps = [this.hostIp];
    this.roomCode = encodeIpToRoomCode(this.hostIp);
    this.openBroadcastChannel(this.roomCode);
    return { code: this.roomCode, ip: this.hostIp, allIps: this.allIps, isWebFallback: true };
  }

  public async joinRoom(rawCode: string): Promise<{ ok: boolean; error?: string; code?: string }> {
    const clean = rawCode.trim().toUpperCase().replace(/[^A-Z0-9.]/g, '');
    const ip = decodeRoomCodeToIp(clean);
    if (!ip) {
      return { ok: false, error: 'INVALID ROOM CODE FORMAT' };
    }

    await this.stop();
    this.role = 'guest';
    this.connected = false;
    this.hostIp = ip;
    this.roomCode = encodeIpToRoomCode(ip);
    this.guestProfile = this.buildLocalProfile();

    if (this.isNative()) {
      await this.ensureNativeListener();
      try {
        await NativeLan.connect({ host: ip, port: LAN_PORT, timeoutMs: 5500 });
        this.connected = true;
        this.send({ type: 'hello', profile: this.guestProfile });
        return { ok: true, code: this.roomCode };
      } catch (err) {
        this.role = 'none';
        this.connected = false;
        const msg = err instanceof Error ? err.message : 'Connection failed';
        return {
          ok: false,
          error: msg.includes('timeout')
            ? 'TIMED OUT — CHECK WI-FI / HOTSPOT'
            : 'CANNOT REACH HOST — CHECK CODE & WI-FI'
        };
      }
    }

    // Web BroadcastChannel fallback
    return new Promise((resolve) => {
      this.openBroadcastChannel(this.roomCode);
      let settled = false;
      const timeout = window.setTimeout(() => {
        if (!settled) {
          settled = true;
          this.stop();
          resolve({ ok: false, error: 'NO HOST FOUND WITH THAT CODE' });
        }
      }, 2200);

      const tempCb: LanSessionCallbacks = {
        onMessage: (msg) => {
          if (!settled && msg.type === 'lobby_state') {
            settled = true;
            window.clearTimeout(timeout);
            this.connected = true;
            unsub();
            this.listeners.forEach((l) => l.onPeerConnected?.());
            resolve({ ok: true, code: this.roomCode });
          }
        }
      };
      const unsub = this.subscribe(tempCb);
      this.send({ type: 'hello', profile: this.guestProfile! });
    });
  }

  private openBroadcastChannel(code: string): void {
    this.closeBroadcastChannel();
    if (typeof BroadcastChannel === 'undefined') return;
    const ch = new BroadcastChannel(`redshift-lan-${code}`);
    ch.onmessage = (ev) => {
      const data = ev.data as { sender?: string; msg?: LanMessage };
      if (!data?.msg || data.sender === this.role) return;
      if (!this.connected && this.role === 'host' && data.msg.type === 'hello') {
        this.connected = true;
        this.listeners.forEach((l) => l.onPeerConnected?.());
      }
      this.handleIncoming(data.msg);
    };
    this.channel = ch;
  }

  private closeBroadcastChannel(): void {
    if (this.channel) {
      this.channel.close();
      this.channel = null;
    }
  }

  public send(msg: LanMessage): void {
    if (this.isNative()) {
      void NativeLan.send({ payload: JSON.stringify(msg) });
    } else if (this.channel) {
      this.channel.postMessage({ sender: this.role, msg });
    }
  }

  public broadcastLobbyState(): void {
    if (this.role !== 'host' || !this.hostProfile) return;
    this.send({
      type: 'lobby_state',
      lanMode: this.lanMode,
      arenaId: this.arenaId,
      aiTier: this.aiTier,
      hostProfile: this.hostProfile,
      guestProfile: this.guestProfile,
      guestReady: this.guestReady
    });
  }

  public startMatch(): void {
    if (this.role !== 'host' || !this.hostProfile || !this.guestProfile) return;
    this.send({
      type: 'start_match',
      lanMode: this.lanMode,
      arenaId: this.arenaId,
      aiTier: this.aiTier,
      hostProfile: this.hostProfile,
      guestProfile: this.guestProfile
    });
  }

  public async stop(): Promise<void> {
    if (this.connected) {
      this.send({ type: 'leave' });
    }
    this.closeBroadcastChannel();
    if (this.isNative()) {
      try {
        await NativeLan.stop();
      } catch {
        // Ignore stop errors
      }
    }
    this.role = 'none';
    this.connected = false;
    this.roomCode = '';
    this.hostIp = '';
    this.allIps = [];
    this.guestProfile = null;
    this.guestReady = false;
  }
}

export const LanClient = new LanClientService();
