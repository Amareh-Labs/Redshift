import Phaser from 'phaser';
import { FONTS, SCENE_KEYS } from '@/config/GameConfig';
import { STAGES, getArena, getFighter } from '@/data/GameCatalog';
import { SaveManager } from '@/state/SaveManager';
import { createCurrencyHeader, createSamuraiButton } from '@/ui/UiHelpers';

const CHAPTERS = [
  { id: 1, label: 'ACT I', name: 'BAMBOO DUSK', arena: 'bamboo_dusk' },
  { id: 2, label: 'ACT II', name: 'CRIMSON ASH', arena: 'blood_moon_bridge' },
  { id: 3, label: 'ACT III', name: 'IRON STORM', arena: 'volcanic_fortress' },
  { id: 4, label: 'ACT IV', name: 'SHADOW ECLIPSE', arena: 'celestial_eclipse' }
];

export class ChapterSelectScene extends Phaser.Scene {
  private selectedChapter = 1;
  private stageGroup?: Phaser.GameObjects.Group;

  constructor() {
    super({ key: SCENE_KEYS.CHAPTER_SELECT });
  }

  public init(data?: { chapter?: number }): void {
    const save = SaveManager.get();
    if (data?.chapter) {
      this.selectedChapter = data.chapter;
    } else {
      const nextStage = Math.min(20, save.highestClearedStage + 1);
      this.selectedChapter = Math.ceil(nextStage / 5);
    }
  }

  public create(): void {
    const w = this.scale.width;
    const h = this.scale.height;
    const save = SaveManager.get();

    this.cameras.main.setBackgroundColor('#09060d');

    // Decorative backdrop
    const bg = this.add.graphics();
    bg.fillStyle(0x140812, 1);
    bg.fillRect(0, 0, w, h);
    bg.fillStyle(0xc91f37, 0.08);
    bg.fillCircle(w * 0.5, h * 0.35, 340);

    // Header
    createSamuraiButton({
      scene: this,
      x: 96,
      y: 38,
      width: 140,
      height: 44,
      label: 'BACK',
      fontSize: 16,
      onClick: () => this.scene.start(SCENE_KEYS.MAIN_MENU)
    });

    this.add
      .text(w * 0.5, 42, 'CAMPAIGN  •  20 DUELS', {
        fontFamily: FONTS.DISPLAY,
        fontSize: '36px',
        color: '#f2ece1',
        stroke: '#06070a',
        strokeThickness: 6
      })
      .setOrigin(0.5);

    createCurrencyHeader(this, save.gold, save.shadowOrbs);

    // Chapter Tabs
    const tabW = 240;
    const tabGap = 18;
    const totalTabW = CHAPTERS.length * tabW + (CHAPTERS.length - 1) * tabGap;
    const startTabX = (w - totalTabW) * 0.5 + tabW * 0.5;

    CHAPTERS.forEach((chap, idx) => {
      const isSelected = chap.id === this.selectedChapter;
      createSamuraiButton({
        scene: this,
        x: startTabX + idx * (tabW + tabGap),
        y: 112,
        width: tabW,
        height: 54,
        label: chap.label,
        sublabel: chap.name,
        fillColor: isSelected ? 0x450d1e : 0x140e16,
        borderColor: isSelected ? 0xffd166 : 0x6e5a65,
        fontSize: 18,
        onClick: () => {
          this.selectedChapter = chap.id;
          this.scene.restart({ chapter: chap.id });
        }
      });
    });

    this.stageGroup = this.add.group();
    this.renderStages();
  }

  private renderStages(): void {
    const w = this.scale.width;
    const save = SaveManager.get();
    const chapterStages = STAGES.filter((s) => s.chapter === this.selectedChapter);

    const cardW = Math.min(220, (w - 130) / 5 - 14);
    const cardH = 380;
    const gap = 16;
    const totalW = chapterStages.length * cardW + (chapterStages.length - 1) * gap;
    const startX = (w - totalW) * 0.5 + cardW * 0.5;
    const cardY = 398;

    chapterStages.forEach((stage, i) => {
      const cx = startX + i * (cardW + gap);
      const unlocked = stage.id <= save.highestClearedStage + 1;
      const cleared = stage.id <= save.highestClearedStage;
      const stars = save.stageStars[stage.id] ?? 0;
      const arena = getArena(stage.arenaId);
      const enemy = getFighter(stage.enemyFighterId);

      const box = this.add.graphics();
      const borderCol = stage.isBoss
        ? unlocked
          ? 0xff3c55
          : 0x4f232c
        : unlocked
          ? cleared
            ? 0xe0b354
            : 0xf2ece1
          : 0x3b3540;

      box.fillStyle(stage.isBoss ? 0x1e0910 : 0x110e17, 0.94);
      box.lineStyle(stage.isBoss ? 3 : 2, borderCol, unlocked ? 0.95 : 0.45);
      box.fillRoundedRect(cx - cardW * 0.5, cardY - cardH * 0.5, cardW, cardH, 10);
      box.strokeRoundedRect(cx - cardW * 0.5, cardY - cardH * 0.5, cardW, cardH, 10);

      // Arena color preview header bar
      const moonCol = Number.parseInt(arena.moonGlow.replace('#', ''), 16) || 0x883344;
      box.fillStyle(moonCol, unlocked ? 0.28 : 0.1);
      box.fillRoundedRect(cx - cardW * 0.5 + 8, cardY - cardH * 0.5 + 8, cardW - 16, 86, 6);

      const numTxt = this.add
        .text(cx, cardY - 144, stage.isBoss ? `BOSS • ${stage.id}` : `STAGE ${stage.id}`, {
          fontFamily: FONTS.HEADING,
          fontSize: stage.isBoss ? '17px' : '16px',
          color: stage.isBoss ? '#ff4d6d' : '#f2c86b'
        })
        .setOrigin(0.5);

      const starsTxt = this.add
        .text(
          cx,
          cardY - 114,
          '★'.repeat(stars) + '☆'.repeat(Math.max(0, 3 - stars)),
          {
            fontFamily: FONTS.UI,
            fontSize: '18px',
            color: '#ffd166'
          }
        )
        .setOrigin(0.5);

      const nameTxt = this.add
        .text(cx, cardY - 62, stage.name.replace('BOSS: ', '').replace('FINAL BOSS: ', ''), {
          fontFamily: FONTS.HEADING,
          fontSize: '18px',
          color: unlocked ? '#f2ece1' : '#857d8c',
          align: 'center',
          wordWrap: { width: cardW - 18 }
        })
        .setOrigin(0.5);

      const arenaTxt = this.add
        .text(cx, cardY - 12, arena.name, {
          fontFamily: FONTS.UI,
          fontSize: '14px',
          color: '#cdc4d1',
          align: 'center',
          wordWrap: { width: cardW - 18 }
        })
        .setOrigin(0.5);

      const foeTxt = this.add
        .text(cx, cardY + 26, `FOE: ${enemy.name.toUpperCase()}`, {
          fontFamily: FONTS.UI,
          fontSize: '15px',
          color: stage.isBoss ? '#ff758f' : '#ffd166',
          fontStyle: 'bold'
        })
        .setOrigin(0.5);

      const rewardTxt = this.add
        .text(
          cx,
          cardY + 62,
          `+${stage.rewardGold}G   +${stage.rewardOrbs} ORBS`,
          {
            fontFamily: FONTS.UI,
            fontSize: '14px',
            color: '#e6dfe8'
          }
        )
        .setOrigin(0.5);

      if (stage.unlockFighterId) {
        const uf = getFighter(stage.unlockFighterId);
        const unlockTxt = this.add
          .text(cx, cardY + 92, `UNLOCKS: ${uf.name.toUpperCase()}`, {
            fontFamily: FONTS.UI,
            fontSize: '11px',
            color: '#c77dff',
            fontStyle: 'bold'
          })
          .setOrigin(0.5);
        this.stageGroup?.add(unlockTxt);
      }

      const btn = createSamuraiButton({
        scene: this,
        x: cx,
        y: cardY + 142,
        width: cardW - 36,
        height: 46,
        label: unlocked ? (cleared ? 'REMATCH' : 'FIGHT') : 'LOCKED',
        fillColor: unlocked ? (stage.isBoss ? 0x5c1124 : 0x261018) : 0x16141a,
        borderColor: unlocked ? (stage.isBoss ? 0xff4d6d : 0xf2c86b) : 0x453e4a,
        textColor: unlocked ? '#f2ece1' : '#6c6570',
        fontSize: 16,
        onClick: () => {
          if (!unlocked) return;
          this.scene.start(SCENE_KEYS.DUEL, {
            mode: 'campaign',
            stageId: stage.id
          });
        }
      });

      this.stageGroup?.addMultiple([box, numTxt, starsTxt, nameTxt, arenaTxt, foeTxt, rewardTxt, btn]);
    });
  }
}
