import Phaser from 'phaser';
import { FONTS, SCENE_KEYS } from '@/config/GameConfig';
import { QUESTS_CATALOG } from '@/data/QuestsCatalog';
import { SaveManager } from '@/state/SaveManager';
import { SoundEngine } from '@/audio/SoundEngine';
import { createCurrencyHeader, createSamuraiButton } from '@/ui/UiHelpers';

export class QuestsScene extends Phaser.Scene {
  private listContainer?: Phaser.GameObjects.Container;
  private currencyContainer?: Phaser.GameObjects.Container;
  private toastText?: Phaser.GameObjects.Text;

  constructor() {
    super({ key: SCENE_KEYS.QUESTS });
  }

  public create(): void {
    const w = this.scale.width;
    const h = this.scale.height;

    this.cameras.main.setBackgroundColor('#09070d');
    const bg = this.add.graphics();
    bg.fillStyle(0x110b19, 1);
    bg.fillRect(0, 0, w, h);
    bg.fillStyle(0xc91f37, 0.09);
    bg.fillCircle(w * 0.5, h * 0.3, 320);

    createSamuraiButton({
      scene: this,
      x: 102,
      y: 42,
      width: 150,
      height: 46,
      label: 'BACK',
      fontSize: 18,
      onClick: () => this.scene.start(SCENE_KEYS.MAIN_MENU)
    });

    this.add
      .text(w * 0.5, 42, 'QUESTS & ACHIEVEMENTS', {
        fontFamily: FONTS.DISPLAY,
        fontSize: '34px',
        color: '#f2ece1',
        stroke: '#06070a',
        strokeThickness: 7
      })
      .setOrigin(0.5);

    this.listContainer = this.add.container(0, 0).setDepth(20);
    this.toastText = this.add
      .text(w * 0.5, h - 42, '', {
        fontFamily: FONTS.DISPLAY,
        fontSize: '24px',
        color: '#ffd166',
        stroke: '#06070a',
        strokeThickness: 6
      })
      .setOrigin(0.5)
      .setDepth(60)
      .setAlpha(0);

    this.refresh();
  }

  private showToast(msg: string, color = '#ffd166'): void {
    if (!this.toastText) return;
    this.tweens.killTweensOf(this.toastText);
    this.toastText.setText(msg).setColor(color).setAlpha(1);
    this.tweens.add({
      targets: this.toastText,
      alpha: 0,
      delay: 1100,
      duration: 450
    });
  }

  private refresh(): void {
    this.currencyContainer?.destroy();
    const save = SaveManager.get();
    this.currencyContainer = createCurrencyHeader(this, save.gold, save.shadowOrbs);
    this.listContainer?.removeAll(true);

    const w = this.scale.width;
    const cols = 2;
    const gap = 18;
    const cardW = Math.min(540, (w - 110 - gap) / 2);
    const cardH = 148;
    const totalW = cols * cardW + gap;
    const startX = (w - totalW) * 0.5 + cardW * 0.5;
    const startY = 188;

    QUESTS_CATALOG.forEach((q, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const cx = startX + col * (cardW + gap);
      const cy = startY + row * (cardH + gap);

      const prog = Math.min(q.target, q.getProgress(save));
      const ratio = q.target > 0 ? prog / q.target : 0;
      const claimed = save.claimedQuests.includes(q.id);
      const ready = !claimed && prog >= q.target;

      const g = this.add.graphics();
      g.fillStyle(ready ? 0x3b1224 : 0x15101d, 0.96);
      g.lineStyle(ready ? 3 : 1.8, claimed ? 0x4b4454 : ready ? 0xffd166 : 0x7b6a8a, 0.95);
      g.fillRoundedRect(cx - cardW * 0.5, cy - cardH * 0.5, cardW, cardH, 10);
      g.strokeRoundedRect(cx - cardW * 0.5, cy - cardH * 0.5, cardW, cardH, 10);

      // Progress bar
      const barW = cardW - 180;
      const barX = cx - cardW * 0.5 + 20;
      const barY = cy + 32;
      g.fillStyle(0x09070d, 0.95);
      g.fillRoundedRect(barX, barY, barW, 14, 5);
      g.fillStyle(claimed ? 0x69f0ae : ready ? 0xffd166 : 0xc77dff, 1);
      g.fillRoundedRect(barX + 2, barY + 2, Math.max(4, (barW - 4) * ratio), 10, 4);

      const title = this.add
        .text(cx - cardW * 0.5 + 20, cy - 42, q.title, {
          fontFamily: FONTS.HEADING,
          fontSize: '19px',
          color: claimed ? '#9d95a6' : '#f2ece1'
        })
        .setOrigin(0, 0.5);

      const desc = this.add
        .text(cx - cardW * 0.5 + 20, cy - 10, q.description, {
          fontFamily: FONTS.UI,
          fontSize: '13px',
          color: '#cbbecf',
          wordWrap: { width: cardW - 180 }
        })
        .setOrigin(0, 0.5);

      const progTxt = this.add
        .text(barX + barW * 0.5, barY + 7, `${prog} / ${q.target}`, {
          fontFamily: FONTS.UI,
          fontSize: '12px',
          color: '#f2ece1',
          stroke: '#06070a',
          strokeThickness: 3,
          fontStyle: 'bold'
        })
        .setOrigin(0.5);

      const rew = this.add
        .text(cx + cardW * 0.5 - 82, cy - 34, `+${q.rewardGold}G • +${q.rewardOrbs}O`, {
          fontFamily: FONTS.UI,
          fontSize: '13px',
          color: '#ffd166',
          fontStyle: 'bold'
        })
        .setOrigin(0.5);

      const btn = createSamuraiButton({
        scene: this,
        x: cx + cardW * 0.5 - 82,
        y: cy + 16,
        width: 128,
        height: 48,
        label: claimed ? 'CLAIMED' : ready ? 'CLAIM' : 'LOCKED',
        fillColor: claimed ? 0x1a2621 : ready ? 0x6b1429 : 0x1a1520,
        borderColor: claimed ? 0x69f0ae : ready ? 0xffd166 : 0x4c4254,
        textColor: ready ? '#fff6e0' : '#a8a0b0',
        fontSize: 15,
        onClick: () => {
          if (!ready) {
            SoundEngine.playBlock();
            return;
          }
          if (SaveManager.claimQuest(q.id, q.rewardGold, q.rewardOrbs)) {
            SoundEngine.playVictory();
            this.showToast(`CLAIMED +${q.rewardGold}G & +${q.rewardOrbs} ORBS!`, '#69f0ae');
            this.refresh();
          }
        }
      });

      this.listContainer?.add([g, title, desc, progTxt, rew, btn]);
    });
  }
}
