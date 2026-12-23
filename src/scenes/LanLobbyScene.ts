import Phaser from 'phaser';
import { DISPLAY_CONFIG, FONTS, SCENE_KEYS } from '@/config/GameConfig';
import { ARENAS, getArena, getFighter, getWeapon } from '@/data/GameCatalog';
import { ArenaRenderer } from '@/graphics/ArenaRenderer';
import { LanClient, type LanMessage, type LanPlayerProfile } from '@/network/LanClient';
import { SoundEngine } from '@/audio/SoundEngine';
import { createSamuraiButton } from '@/ui/UiHelpers';
import { showLanCodeOverlay } from '@/ui/LanCodeOverlay';

const BOT_LABELS = ['EASY', 'NORMAL', 'HARD', 'BOSS'];

export class LanLobbyScene extends Phaser.Scene {
  private arenaRenderer?: ArenaRenderer;
  private uiLayer?: Phaser.GameObjects.Container;
  private unsubLan?: () => void;
  private viewMode: 'choice' | 'lobby' = 'choice';
  private statusMessage = '';
  private statusColor = '#cbbecf';
  private isWebFallback = false;
  private elapsed = 0;
  private isShutdown = false;

  constructor() {
    super({ key: SCENE_KEYS.LAN_LOBBY });
  }

  public init(data?: { stayInLobby?: boolean }): void {
    this.viewMode = data?.stayInLobby && LanClient.role !== 'none' ? 'lobby' : 'choice';
    this.statusMessage = '';
    this.statusColor = '#cbbecf';
    this.elapsed = 0;
    this.isShutdown = false;
  }

  public create(): void {
    const h = this.scale.height;
    this.arenaRenderer = new ArenaRenderer(this, getArena('blood_moon_bridge'));
    this.cameras.main.centerOn(DISPLAY_CONFIG.STAGE_WORLD_WIDTH * 0.5, h * 0.5);

    const veil = this.add.graphics().setScrollFactor(0).setDepth(10);
    veil.fillStyle(0x050308, 0.68);
    veil.fillRect(0, 0, this.scale.width, h);

    this.unsubLan = LanClient.subscribe({
      onPeerConnected: () => {
        SoundEngine.playGong();
        this.statusMessage = 'PLAYER 2 CONNECTED!';
        this.statusColor = '#69f0ae';
        if (LanClient.role === 'host') {
          LanClient.broadcastLobbyState();
        }
        this.rebuildUi();
      },
      onPeerDisconnected: () => {
        this.statusMessage = 'PEER DISCONNECTED';
        this.statusColor = '#ff5d78';
        if (LanClient.role === 'guest') {
          this.viewMode = 'choice';
          void LanClient.stop();
        }
        this.rebuildUi();
      },
      onMessage: (msg: LanMessage) => {
        if (msg.type === 'hello' || msg.type === 'lobby_state' || msg.type === 'guest_ready') {
          this.rebuildUi();
        } else if (msg.type === 'start_match') {
          this.launchLanDuel(msg.lanMode, msg.arenaId, msg.aiTier, 'guest');
        }
      }
    });

    this.rebuildUi();

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.isShutdown = true;
      this.unsubLan?.();
      this.unsubLan = undefined;
      this.arenaRenderer?.destroy();
      this.uiLayer?.destroy();
      this.uiLayer = undefined;
    });
  }

  private rebuildUi(): void {
    if (this.isShutdown || !this.sys) return;
    this.uiLayer?.destroy();
    const layer = this.add.container(0, 0).setScrollFactor(0).setDepth(40);
    this.uiLayer = layer;

    const w = this.scale.width;
    const h = this.scale.height;

    const title = this.add
      .text(w * 0.5, 58, 'WI-FI / HOTSPOT LAN', {
        fontFamily: FONTS.DISPLAY,
        fontSize: '44px',
        color: '#f2ece1',
        stroke: '#06070a',
        strokeThickness: 8
      })
      .setOrigin(0.5);

    const sub = this.add
      .text(w * 0.5, 102, '1V1 DUEL OR 2V2 CO-OP VS BOTS  •  SAME WI-FI OR PHONE HOTSPOT', {
        fontFamily: FONTS.UI,
        fontSize: '14px',
        color: '#72efdd',
        letterSpacing: 3,
        stroke: '#06070a',
        strokeThickness: 3
      })
      .setOrigin(0.5);

    layer.add([title, sub]);

    if (this.viewMode === 'choice') {
      this.buildChoiceView(layer, w, h);
    } else {
      this.buildLobbyView(layer, w, h);
    }

    if (this.statusMessage) {
      const status = this.add
        .text(w * 0.5, h - 110, this.statusMessage, {
          fontFamily: FONTS.HEADING,
          fontSize: '16px',
          color: this.statusColor,
          stroke: '#06070a',
          strokeThickness: 4
        })
        .setOrigin(0.5);
      layer.add(status);
    }
  }

  private buildChoiceView(layer: Phaser.GameObjects.Container, w: number, h: number): void {
    const cardY = h * 0.46;

    // Host card
    const hostPanel = this.add.graphics();
    hostPanel.fillStyle(0x140d18, 0.9);
    hostPanel.lineStyle(2.5, 0xffd166, 0.85);
    hostPanel.fillRoundedRect(w * 0.5 - 390, cardY - 125, 340, 250, 14);
    hostPanel.strokeRoundedRect(w * 0.5 - 390, cardY - 125, 340, 250, 14);

    const hostHead = this.add
      .text(w * 0.5 - 220, cardY - 82, 'CREATE ROOM', {
        fontFamily: FONTS.HEADING,
        fontSize: '24px',
        color: '#ffd166'
      })
      .setOrigin(0.5);

    const hostDesc = this.add
      .text(
        w * 0.5 - 220,
        cardY - 24,
        'Turn on Hotspot or join Wi-Fi.\nShare the generated Room Code\nwith your friend to connect!',
        {
          fontFamily: FONTS.UI,
          fontSize: '14px',
          color: '#e5dce8',
          align: 'center',
          lineSpacing: 6
        }
      )
      .setOrigin(0.5);

    const hostBtn = createSamuraiButton({
      scene: this,
      x: w * 0.5 - 220,
      y: cardY + 66,
      width: 240,
      height: 58,
      label: 'HOST ROOM',
      fillColor: 0x3f101e,
      borderColor: 0xffd166,
      fontSize: 21,
      scrollFactor: 0,
      onClick: () => {
        void this.handleHost();
      }
    });

    // Join card
    const joinPanel = this.add.graphics();
    joinPanel.fillStyle(0x0c141d, 0.9);
    joinPanel.lineStyle(2.5, 0x72efdd, 0.85);
    joinPanel.fillRoundedRect(w * 0.5 + 50, cardY - 125, 340, 250, 14);
    joinPanel.strokeRoundedRect(w * 0.5 + 50, cardY - 125, 340, 250, 14);

    const joinHead = this.add
      .text(w * 0.5 + 220, cardY - 82, 'JOIN FRIEND', {
        fontFamily: FONTS.HEADING,
        fontSize: '24px',
        color: '#72efdd'
      })
      .setOrigin(0.5);

    const joinDesc = this.add
      .text(
        w * 0.5 + 220,
        cardY - 24,
        'Connect to the same Wi-Fi or\nto your friend\'s Hotspot.\nEnter their Room Code to join!',
        {
          fontFamily: FONTS.UI,
          fontSize: '14px',
          color: '#d4e6f0',
          align: 'center',
          lineSpacing: 6
        }
      )
      .setOrigin(0.5);

    const joinBtn = createSamuraiButton({
      scene: this,
      x: w * 0.5 + 220,
      y: cardY + 66,
      width: 240,
      height: 58,
      label: 'ENTER CODE',
      fillColor: 0x0e2a2d,
      borderColor: 0x72efdd,
      fontSize: 21,
      scrollFactor: 0,
      onClick: () => {
        showLanCodeOverlay((code) => {
          void this.handleJoin(code);
        });
      }
    });

    const backBtn = createSamuraiButton({
      scene: this,
      x: w * 0.5,
      y: h - 52,
      width: 210,
      height: 48,
      label: 'BACK',
      fillColor: 0x18131d,
      borderColor: 0xcbbecf,
      fontSize: 18,
      scrollFactor: 0,
      onClick: () => {
        void LanClient.stop();
        this.scene.start(SCENE_KEYS.MAIN_MENU);
      }
    });

    layer.add([hostPanel, hostHead, hostDesc, hostBtn, joinPanel, joinHead, joinDesc, joinBtn, backBtn]);
  }

  private buildLobbyView(layer: Phaser.GameObjects.Container, w: number, h: number): void {
    const isHost = LanClient.role === 'host';
    const hasGuest = Boolean(LanClient.guestProfile || (isHost && LanClient.connected));

    // Room Code banner
    const codeBox = this.add.graphics();
    codeBox.fillStyle(0x0b0a12, 0.94);
    codeBox.lineStyle(2.5, 0xffd166, 0.92);
    codeBox.fillRoundedRect(w * 0.5 - 260, 128, 520, 88, 12);
    codeBox.strokeRoundedRect(w * 0.5 - 260, 128, 520, 88, 12);

    const codeLabel = this.add
      .text(w * 0.5 - 235, 146, 'ROOM CODE', {
        fontFamily: FONTS.UI,
        fontSize: '12px',
        color: '#cbbecf',
        letterSpacing: 3
      })
      .setOrigin(0, 0);

    const codeValue = this.add
      .text(w * 0.5 - 235, 166, LanClient.roomCode || '-----', {
        fontFamily: 'monospace',
        fontSize: '36px',
        fontStyle: 'bold',
        color: '#ffd166',
        letterSpacing: 5
      })
      .setOrigin(0, 0);

    const ipNote = this.add
      .text(
        w * 0.5 + 240,
        148,
        this.isWebFallback ? 'WEB TAB MODE' : `IP: ${LanClient.hostIp}`,
        {
          fontFamily: 'monospace',
          fontSize: '12px',
          color: '#72efdd'
        }
      )
      .setOrigin(1, 0);

    const copyBtn = createSamuraiButton({
      scene: this,
      x: w * 0.5 + 178,
      y: 186,
      width: 118,
      height: 36,
      label: 'COPY',
      fillColor: 0x1e1928,
      borderColor: 0xffd166,
      fontSize: 13,
      scrollFactor: 0,
      onClick: () => {
        if (navigator.clipboard?.writeText) {
          void navigator.clipboard.writeText(LanClient.roomCode);
        }
        this.statusMessage = `COPIED CODE: ${LanClient.roomCode}`;
        this.statusColor = '#ffd166';
        this.rebuildUi();
      }
    });

    layer.add([codeBox, codeLabel, codeValue, ipNote, copyBtn]);

    // Player 1 & Player 2 cards
    const cardW = 330;
    const cardH = 190;
    const cardY = 236;
    const p1Card = this.createPlayerCard(
      w * 0.5 - 20 - cardW,
      cardY,
      cardW,
      cardH,
      'PLAYER 1  •  HOST',
      0xffd166,
      LanClient.hostProfile,
      true
    );
    const p2Card = this.createPlayerCard(
      w * 0.5 + 20,
      cardY,
      cardW,
      cardH,
      LanClient.lanMode === 'lan_coop' ? 'PLAYER 2  •  ALLY' : 'PLAYER 2  •  CHALLENGER',
      0x72efdd,
      LanClient.guestProfile,
      LanClient.guestReady
    );
    layer.add([p1Card, p2Card]);

    // Match settings row
    const arenaDef = getArena(LanClient.arenaId);
    const setY = 472;

    const modeBtn = createSamuraiButton({
      scene: this,
      x: w * 0.5 - 254,
      y: setY,
      width: 218,
      height: 58,
      label: LanClient.lanMode === 'lan_coop' ? '2V2 VS BOTS' : '1V1 DUEL',
      sublabel: isHost ? 'TAP TO SWITCH MODE' : 'HOST SELECTED',
      fillColor: LanClient.lanMode === 'lan_coop' ? 0x10282a : 0x30101e,
      borderColor: LanClient.lanMode === 'lan_coop' ? 0x72efdd : 0xff4d6d,
      fontSize: 16,
      scrollFactor: 0,
      onClick: () => {
        if (!isHost) return;
        LanClient.lanMode = LanClient.lanMode === 'lan_pvp' ? 'lan_coop' : 'lan_pvp';
        LanClient.broadcastLobbyState();
        this.rebuildUi();
      }
    });

    const arenaBtn = createSamuraiButton({
      scene: this,
      x: w * 0.5,
      y: setY,
      width: 256,
      height: 58,
      label: arenaDef.name.toUpperCase().replace(/^CRIMSON\s+/, '').slice(0, 19),
      sublabel: isHost ? 'TAP TO CHANGE ARENA' : 'ARENA',
      fillColor: 0x161220,
      borderColor: 0xe0b354,
      fontSize: 13,
      scrollFactor: 0,
      onClick: () => {
        if (!isHost) return;
        const idx = ARENAS.findIndex((a) => a.id === LanClient.arenaId);
        LanClient.arenaId = ARENAS[(idx + 1) % ARENAS.length]!.id;
        LanClient.broadcastLobbyState();
        this.rebuildUi();
      }
    });

    const botTierIdx = Math.max(0, Math.min(3, LanClient.aiTier - 1));
    const botBtn = createSamuraiButton({
      scene: this,
      x: w * 0.5 + 254,
      y: setY,
      width: 218,
      height: 58,
      label:
        LanClient.lanMode === 'lan_coop' ? `BOTS: ${BOT_LABELS[botTierIdx]}` : 'BEST OF 3',
      sublabel:
        LanClient.lanMode === 'lan_coop'
          ? isHost
            ? 'TAP TO CHANGE AI'
            : 'BOT DIFFICULTY'
          : '1V1 RULES',
      fillColor: 0x1e1326,
      borderColor: 0xc77dff,
      fontSize: 15,
      scrollFactor: 0,
      onClick: () => {
        if (!isHost || LanClient.lanMode !== 'lan_coop') return;
        LanClient.aiTier = (LanClient.aiTier % 4) + 1;
        LanClient.broadcastLobbyState();
        this.rebuildUi();
      }
    });

    layer.add([modeBtn, arenaBtn, botBtn]);

    // Bottom action row
    const leaveBtn = createSamuraiButton({
      scene: this,
      x: w * 0.5 - 190,
      y: h - 60,
      width: 190,
      height: 54,
      label: 'LEAVE',
      fillColor: 0x18131d,
      borderColor: 0xff5d78,
      fontSize: 18,
      scrollFactor: 0,
      onClick: () => {
        void LanClient.stop();
        this.viewMode = 'choice';
        this.statusMessage = '';
        this.rebuildUi();
      }
    });

    if (isHost) {
      const startBtn = createSamuraiButton({
        scene: this,
        x: w * 0.5 + 115,
        y: h - 60,
        width: 340,
        height: 58,
        label: hasGuest ? 'START MATCH' : 'WAITING FOR P2...',
        sublabel: hasGuest
          ? LanClient.guestReady
            ? 'PLAYER 2 READY!'
            : 'TAP TO START NOW'
          : 'SHARE ROOM CODE ABOVE',
        fillColor: hasGuest ? 0x5c1125 : 0x1c1820,
        borderColor: hasGuest ? 0xffd166 : 0x6b6070,
        fontSize: 20,
        scrollFactor: 0,
        onClick: () => {
          if (!LanClient.guestProfile) {
            this.statusMessage = 'WAIT FOR PLAYER 2 TO JOIN FIRST';
            this.statusColor = '#ffd166';
            this.rebuildUi();
            return;
          }
          LanClient.startMatch();
          this.launchLanDuel(LanClient.lanMode, LanClient.arenaId, LanClient.aiTier, 'host');
        }
      });
      layer.add([leaveBtn, startBtn]);
    } else {
      const readyBtn = createSamuraiButton({
        scene: this,
        x: w * 0.5 + 115,
        y: h - 60,
        width: 340,
        height: 58,
        label: LanClient.guestReady ? 'READY!' : 'TAP WHEN READY',
        sublabel: 'WAITING FOR HOST TO START',
        fillColor: LanClient.guestReady ? 0x123b2c : 0x112b32,
        borderColor: LanClient.guestReady ? 0x69f0ae : 0x72efdd,
        fontSize: 20,
        scrollFactor: 0,
        onClick: () => {
          LanClient.guestReady = !LanClient.guestReady;
          LanClient.send({ type: 'guest_ready', ready: LanClient.guestReady });
          this.rebuildUi();
        }
      });
      layer.add([leaveBtn, readyBtn]);
    }
  }

  private createPlayerCard(
    x: number,
    y: number,
    width: number,
    height: number,
    header: string,
    accent: number,
    profile: LanPlayerProfile | null,
    isReady: boolean
  ): Phaser.GameObjects.Container {
    const c = this.add.container(x, y);
    const bg = this.add.graphics();
    bg.fillStyle(0x100d16, 0.9);
    bg.lineStyle(2.5, accent, 0.85);
    bg.fillRoundedRect(0, 0, width, height, 12);
    bg.strokeRoundedRect(0, 0, width, height, 12);
    c.add(bg);

    const head = this.add
      .text(width * 0.5, 22, header, {
        fontFamily: FONTS.UI,
        fontSize: '12px',
        color: `#${accent.toString(16).padStart(6, '0')}`,
        letterSpacing: 2
      })
      .setOrigin(0.5);
    c.add(head);

    if (!profile) {
      const wait = this.add
        .text(width * 0.5, height * 0.54, 'WAITING FOR PLAYER...', {
          fontFamily: FONTS.HEADING,
          fontSize: '17px',
          color: '#7c7484'
        })
        .setOrigin(0.5);
      c.add(wait);
      return c;
    }

    const fighter = getFighter(profile.fighterId);
    const weapon = getWeapon(profile.weaponId);

    const name = this.add
      .text(width * 0.5, 62, profile.name.toUpperCase(), {
        fontFamily: FONTS.DISPLAY,
        fontSize: '26px',
        color: '#f2ece1',
        stroke: '#06070a',
        strokeThickness: 4
      })
      .setOrigin(0.5);

    const fText = this.add
      .text(width * 0.5, 104, fighter.name.toUpperCase(), {
        fontFamily: FONTS.HEADING,
        fontSize: '15px',
        color: '#ffd166'
      })
      .setOrigin(0.5);

    const wText = this.add
      .text(width * 0.5, 130, `${weapon.name.toUpperCase()}  •  LV.${profile.weaponLevel}`, {
        fontFamily: FONTS.UI,
        fontSize: '13px',
        color: '#cbbecf'
      })
      .setOrigin(0.5);

    const badge = this.add
      .text(width * 0.5, 162, isReady ? '● READY' : '○ NOT READY', {
        fontFamily: FONTS.HEADING,
        fontSize: '13px',
        color: isReady ? '#69f0ae' : '#f2c86b'
      })
      .setOrigin(0.5);

    c.add([name, fText, wText, badge]);
    return c;
  }

  private async handleHost(): Promise<void> {
    this.statusMessage = 'STARTING LAN HOST...';
    this.statusColor = '#ffd166';
    this.rebuildUi();
    try {
      const info = await LanClient.hostRoom();
      this.isWebFallback = info.isWebFallback;
      this.viewMode = 'lobby';
      this.statusMessage = info.isWebFallback
        ? 'WEB MODE: OPEN A SECOND TAB & ENTER THIS CODE'
        : 'SHARE THIS CODE WITH YOUR FRIEND!';
      this.statusColor = '#69f0ae';
      this.rebuildUi();
    } catch (err) {
      this.statusMessage = err instanceof Error ? err.message : 'FAILED TO HOST ROOM';
      this.statusColor = '#ff5d78';
      this.rebuildUi();
    }
  }

  private async handleJoin(code: string): Promise<void> {
    this.statusMessage = `CONNECTING TO ${code}...`;
    this.statusColor = '#72efdd';
    this.rebuildUi();
    const res = await LanClient.joinRoom(code);
    if (res.ok) {
      this.viewMode = 'lobby';
      this.statusMessage = 'CONNECTED! READY UP!';
      this.statusColor = '#69f0ae';
      this.rebuildUi();
    } else {
      this.statusMessage = res.error ?? 'COULD NOT CONNECT';
      this.statusColor = '#ff5d78';
      this.rebuildUi();
    }
  }

  private launchLanDuel(
    mode: 'lan_pvp' | 'lan_coop',
    arenaId: string,
    aiTier: number,
    role: 'host' | 'guest'
  ): void {
    SoundEngine.playGong();
    this.scene.start(SCENE_KEYS.LAN_DUEL, {
      mode,
      arenaId,
      lanRole: role,
      lanAiTier: aiTier
    });
  }

  public override update(_time: number, delta: number): void {
    const dt = Math.min(0.05, delta / 1000);
    this.elapsed += dt;
    this.arenaRenderer?.update(dt, this.elapsed);
  }
}
