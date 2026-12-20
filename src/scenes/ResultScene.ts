import Phaser from 'phaser';
import { FONTS, SCENE_KEYS } from '@/config/GameConfig';
import type { DuelResultPayload } from '@/types/GameTypes';
import { getFighter } from '@/data/GameCatalog';
import { createSamuraiButton } from '@/ui/UiHelpers';

export class ResultScene extends Phaser.Scene {
  private result!: DuelResultPayload;

  constructor() {
    super({ key: SCENE_KEYS.RESULT });
  }

  public init(data: DuelResultPayload): void {
    this.result = data;
  }

  public create(): void {
    const w = this.scale.width;
    const h = this.scale.height;
    const r = this.result;

    this.cameras.main.setBackgroundColor(r.victory ? '#0e070c' : '#090406');

    const glow = this.add.circle(
      w * 0.5,
      h * 0.36,
      260,
      r.victory ? 0xe0b354 : 0xc91f37,
      0.16
    );
    this.tweens.add({
      targets: glow,
      scale: { from: 0.9, to: 1.15 },
      duration: 2200,
      yoyo: true,
      repeat: -1
    });

    this.add
      .text(w * 0.5, 118, r.victory ? 'VICTORY' : 'DEFEATED', {
        fontFamily: FONTS.DISPLAY,
        fontSize: '78px',
        color: r.victory ? '#ffd166' : '#ff2e4c',
        stroke: '#06070a',
        strokeThickness: 10
      })
      .setOrigin(0.5);

    this.add
      .text(w * 0.5, 184, r.stageName.toUpperCase(), {
        fontFamily: FONTS.HEADING,
        fontSize: '20px',
        color: '#f2ece1',
        letterSpacing: 3
      })
      .setOrigin(0.5);

    if (r.victory) {
      this.add
        .text(w * 0.5, 232, '★'.repeat(r.stars) + '☆'.repeat(Math.max(0, 3 - r.stars)), {
          fontFamily: FONTS.UI,
          fontSize: '42px',
          color: '#ffd166'
        })
        .setOrigin(0.5);
    }

    // Stats card
    const cardW = 540;
    const cardH = r.newlyUnlockedFighter ? 225 : 185;
    const cardY = 392;
    const bg = this.add.graphics();
    bg.fillStyle(0x140d18, 0.9);
    bg.lineStyle(2, r.victory ? 0xe0b354 : 0xc91f37, 0.78);
    bg.fillRoundedRect(w * 0.5 - cardW * 0.5, cardY - cardH * 0.5, cardW, cardH, 12);
    bg.strokeRoundedRect(w * 0.5 - cardW * 0.5, cardY - cardH * 0.5, cardW, cardH, 12);

    const lines = [
      `GOLD EARNED: +${r.rewardGold}   •   SHADOW ORBS: +${r.rewardOrbs}`,
      `MAX COMBO: ${r.maxCombo} HITS   •   PARRIES: ${r.parries}`,
      `TIME: ${r.elapsedSeconds.toFixed(1)}s   •   FINISHER: ${r.usedFinisher ? 'EXECUTED' : 'NONE'}`
    ];

    lines.forEach((line, idx) => {
      this.add
        .text(w * 0.5, cardY - cardH * 0.5 + 42 + idx * 44, line, {
          fontFamily: FONTS.UI,
          fontSize: '19px',
          color: idx === 0 ? '#ffd166' : '#f2ecf5',
          fontStyle: idx === 0 ? 'bold' : 'normal'
        })
        .setOrigin(0.5);
    });

    if (r.newlyUnlockedFighter) {
      const uf = getFighter(r.newlyUnlockedFighter);
      this.add
        .text(w * 0.5, cardY + cardH * 0.5 - 38, `NEW WARRIOR UNLOCKED: ${uf.name.toUpperCase()} (${uf.title})`, {
          fontFamily: FONTS.HEADING,
          fontSize: '15px',
          color: '#c77dff'
        })
        .setOrigin(0.5);
    }

    // Action buttons
    const btnY = 590;
    if (r.victory && r.mode === 'survival') {
      const nextWave = (r.survivalWave ?? 1) + 1;
      createSamuraiButton({
        scene: this,
        x: w * 0.5 + 150,
        y: btnY,
        width: 240,
        height: 58,
        label: `WAVE ${nextWave}`,
        fillColor: 0x3b0c19,
        borderColor: 0xffd166,
        fontSize: 20,
        onClick: () =>
          this.scene.start(SCENE_KEYS.DUEL, {
            mode: 'survival',
            survivalWave: nextWave
          })
      });
      createSamuraiButton({
        scene: this,
        x: w * 0.5 - 150,
        y: btnY,
        width: 220,
        height: 54,
        label: 'MENU',
        onClick: () => this.scene.start(SCENE_KEYS.MAIN_MENU)
      });
    } else if (r.victory && r.mode === 'campaign' && (r.stageId ?? 0) < 20) {
      createSamuraiButton({
        scene: this,
        x: w * 0.5 + 150,
        y: btnY,
        width: 240,
        height: 58,
        label: 'NEXT STAGE',
        fillColor: 0x3b0c19,
        borderColor: 0xffd166,
        fontSize: 20,
        onClick: () =>
          this.scene.start(SCENE_KEYS.DUEL, {
            mode: 'campaign',
            stageId: (r.stageId ?? 1) + 1
          })
      });
      createSamuraiButton({
        scene: this,
        x: w * 0.5 - 150,
        y: btnY,
        width: 220,
        height: 54,
        label: 'ARMORY',
        onClick: () => this.scene.start(SCENE_KEYS.ARMORY, { initialTab: 'weapons' })
      });
    } else {
      createSamuraiButton({
        scene: this,
        x: w * 0.5 + 145,
        y: btnY,
        width: 220,
        height: 56,
        label: 'REMATCH',
        fillColor: 0x3b0c19,
        borderColor: 0xffd166,
        fontSize: 20,
        onClick: () =>
          this.scene.start(SCENE_KEYS.DUEL, {
            mode: r.mode,
            stageId: r.stageId,
            arenaId: r.arenaId
          })
      });
      createSamuraiButton({
        scene: this,
        x: w * 0.5 - 145,
        y: btnY,
        width: 220,
        height: 54,
        label: r.mode === 'campaign' ? 'CAMPAIGN' : 'MENU',
        onClick: () =>
          this.scene.start(
            r.mode === 'campaign' ? SCENE_KEYS.CHAPTER_SELECT : SCENE_KEYS.MAIN_MENU
          )
      });
    }
  }
}
