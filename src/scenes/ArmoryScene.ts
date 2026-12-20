import Phaser from 'phaser';
import { FONTS, SCENE_KEYS } from '@/config/GameConfig';
import type { ElementEnchant, FinisherChoice, HudButtonScale } from '@/types/GameTypes';
import {
  ARMOR,
  FIGHTERS,
  HEADGEAR,
  WEAPONS,
  getArmor,
  getFighter,
  getHeadgear,
  getWeapon
} from '@/data/GameCatalog';
import { SaveManager } from '@/state/SaveManager';
import { SkeletonRig } from '@/combat/SkeletonRig';
import { SoundEngine } from '@/audio/SoundEngine';
import { createCurrencyHeader, createSamuraiButton } from '@/ui/UiHelpers';
import { showNamePromptOverlay } from '@/ui/NamePromptOverlay';

type ArmoryTab = 'weapons' | 'headgear' | 'armor' | 'fighters' | 'style';

const PALETTE = [
  { label: 'GOLD', hex: '#ffd166' },
  { label: 'CRIMSON', hex: '#ff4d6d' },
  { label: 'ICE', hex: '#72efdd' },
  { label: 'SHADOW', hex: '#c77dff' },
  { label: 'JADE', hex: '#69f0ae' }
];

const ENCHANTS: Array<{ id: ElementEnchant; label: string; color: string; gold: number; orbs: number; desc: string }> = [
  { id: 'none', label: 'NONE', color: '#c8c2cf', gold: 0, orbs: 0, desc: 'Pure steel.' },
  { id: 'fire', label: 'FIRE', color: '#ff6a2b', gold: 0, orbs: 0, desc: 'Burn DoT.' },
  { id: 'ice', label: 'ICE', color: '#72efdd', gold: 600, orbs: 3, desc: 'Slow -34%.' },
  { id: 'lightning', label: 'BOLT', color: '#ffd166', gold: 850, orbs: 4, desc: 'Crit stun+' },
  { id: 'shadow', label: 'VOID', color: '#c77dff', gold: 1100, orbs: 6, desc: 'Poison+Energy' }
];

const FINISHERS: Array<{ id: FinisherChoice; label: string; gold: number; orbs: number }> = [
  { id: 'random', label: 'AUTO', gold: 0, orbs: 0 },
  { id: 'decapitation_rush', label: 'DECAP', gold: 0, orbs: 0 },
  { id: 'shadow_cross', label: 'CROSS', gold: 0, orbs: 0 },
  { id: 'sky_guillotine', label: 'SKY CUT', gold: 0, orbs: 0 },
  { id: 'crimson_lotus', label: 'LOTUS', gold: 900, orbs: 5 }
];

export class ArmoryScene extends Phaser.Scene {
  private activeTab: ArmoryTab = 'weapons';
  private previewRig?: SkeletonRig;
  private previewWeaponId = 'iron_katana';
  private previewHeadgearId = 'ronin_kasa';
  private previewArmorId = 'ronin_cloak';
  private previewFighterId = 'kuro_ronin';
  private elapsed = 0;

  private gridContainer?: Phaser.GameObjects.Container;
  private currencyContainer?: Phaser.GameObjects.Container;
  private tabContainer?: Phaser.GameObjects.Container;
  private nameText?: Phaser.GameObjects.Text;
  private titleText?: Phaser.GameObjects.Text;
  private statsText?: Phaser.GameObjects.Text;
  private passiveText?: Phaser.GameObjects.Text;
  private toastText?: Phaser.GameObjects.Text;

  constructor() {
    super({ key: SCENE_KEYS.ARMORY });
  }

  public init(data?: { initialTab?: ArmoryTab }): void {
    const save = SaveManager.get();
    this.activeTab = data?.initialTab ?? 'weapons';
    this.previewFighterId = save.selectedFighterId;
    this.previewWeaponId = save.selectedWeaponId;
    this.previewHeadgearId = save.selectedHeadgearId;
    this.previewArmorId = save.selectedArmorId;
  }

  public create(): void {
    const w = this.scale.width;
    const h = this.scale.height;

    this.cameras.main.setBackgroundColor('#09070d');
    const bg = this.add.graphics();
    bg.fillStyle(0x100b18, 1);
    bg.fillRect(0, 0, w, h);
    bg.fillStyle(0xffe0b5, 0.08);
    bg.fillCircle(230, 345, 220);
    bg.fillStyle(0xc91f37, 0.13);
    bg.fillCircle(230, 345, 160);
    bg.fillStyle(0x1e1629, 0.92);
    bg.fillEllipse(230, 505, 240, 36);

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
      .text(w * 0.5, 42, 'ARMORY & STYLE', {
        fontFamily: FONTS.DISPLAY,
        fontSize: '34px',
        color: '#f2ece1',
        stroke: '#06070a',
        strokeThickness: 7
      })
      .setOrigin(0.5);

    this.gridContainer = this.add.container(0, 0).setDepth(20);
    this.tabContainer = this.add.container(0, 0).setDepth(25);

    this.previewRig = new SkeletonRig(this, 18);
    this.previewRig.resetCloth(230, 500, 1);

    this.nameText = this.add
      .text(230, 118, '', {
        fontFamily: FONTS.DISPLAY,
        fontSize: '34px',
        color: '#f2ece1',
        stroke: '#06070a',
        strokeThickness: 6
      })
      .setOrigin(0.5);

    this.titleText = this.add
      .text(230, 154, '', {
        fontFamily: FONTS.UI,
        fontSize: '14px',
        color: '#f2c86b',
        letterSpacing: 2
      })
      .setOrigin(0.5);

    this.statsText = this.add
      .text(230, 540, '', {
        fontFamily: FONTS.UI,
        fontSize: '16px',
        color: '#ffd166',
        fontStyle: 'bold'
      })
      .setOrigin(0.5);

    this.passiveText = this.add
      .text(230, 574, '', {
        fontFamily: FONTS.UI,
        fontSize: '13px',
        color: '#e0cfff',
        align: 'center',
        wordWrap: { width: 350 }
      })
      .setOrigin(0.5);

    // Quick buttons under preview
    createSamuraiButton({
      scene: this,
      x: 146,
      y: 636,
      width: 162,
      height: 44,
      label: 'TEST DUEL',
      fillColor: 0x451222,
      borderColor: 0xffd166,
      fontSize: 15,
      onClick: () =>
        this.scene.start(SCENE_KEYS.DUEL, {
          mode: 'quick',
          arenaId: 'blood_moon_bridge',
          enemyFighterId: 'crimson_shogun'
        })
    });

    createSamuraiButton({
      scene: this,
      x: 318,
      y: 636,
      width: 150,
      height: 44,
      label: 'SET NAME',
      fillColor: 0x1a1524,
      borderColor: 0x9b5de5,
      fontSize: 15,
      onClick: () => {
        showNamePromptOverlay(SaveManager.get().playerName, (chosen) => {
          SaveManager.setPlayerName(chosen);
          this.refreshHeader();
          this.showToast(`NAME: ${chosen.toUpperCase()}`, '#ffd166');
        });
      }
    });

    createSamuraiButton({
      scene: this,
      x: 230,
      y: 688,
      width: 220,
      height: 40,
      label: 'TRAINING DOJO',
      fillColor: 0x132b26,
      borderColor: 0x72efdd,
      fontSize: 14,
      onClick: () =>
        this.scene.start(SCENE_KEYS.DUEL, {
          mode: 'training',
          arenaId: 'bamboo_dusk',
          enemyFighterId: 'takeda_iron'
        })
    });

    this.toastText = this.add
      .text(w * 0.5 + 180, h - 28, '', {
        fontFamily: FONTS.DISPLAY,
        fontSize: '21px',
        color: '#ffd166',
        stroke: '#06070a',
        strokeThickness: 6
      })
      .setOrigin(0.5)
      .setDepth(80)
      .setAlpha(0);

    this.refreshAll();

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.previewRig?.graphics.destroy();
      this.previewRig?.trailGraphics.destroy();
    });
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

  private refreshAll(): void {
    this.refreshCurrency();
    this.refreshHeader();
    this.refreshTabs();
    this.refreshGrid();
  }

  private refreshCurrency(): void {
    this.currencyContainer?.destroy();
    const save = SaveManager.get();
    this.currencyContainer = createCurrencyHeader(this, save.gold, save.shadowOrbs);
  }

  private refreshHeader(): void {
    const save = SaveManager.get();
    const fDef = getFighter(this.previewFighterId);
    const wDef = getWeapon(this.previewWeaponId);
    const wLv = SaveManager.getWeaponLevel(wDef.id);
    const hDef = getHeadgear(this.previewHeadgearId);
    const aDef = getArmor(this.previewArmorId);

    const totalHp = 1000 + aDef.maxHpBonus + hDef.maxHpBonus + (fDef.passiveBonus.hpBonus ?? 0);
    const totalDef = aDef.defense + hDef.defense;
    const totalAtk = Math.round(
      wDef.damage * (1 + (wLv - 1) * 0.1) * (fDef.passiveBonus.damageMult ?? 1)
    );

    this.nameText?.setText(SaveManager.getPlayerDisplayName(fDef.name).toUpperCase());
    this.titleText?.setText(`${fDef.name.toUpperCase()}  •  LV.${wLv}  •  ${save.selectedEnchant.toUpperCase()}`);
    this.statsText?.setText(`ATK ${totalAtk}   •   DEF ${totalDef}   •   HP ${totalHp}`);
    this.passiveText?.setText(`${fDef.passiveName}: ${fDef.passiveDescription}`);
  }

  private refreshTabs(): void {
    this.tabContainer?.removeAll(true);
    const w = this.scale.width;
    const panelLeft = 442;
    const panelW = w - panelLeft - 28;
    const tabs: Array<{ key: ArmoryTab; label: string }> = [
      { key: 'weapons', label: 'WEAPONS' },
      { key: 'headgear', label: 'HELMETS' },
      { key: 'armor', label: 'ARMOR' },
      { key: 'fighters', label: 'FIGHTERS' },
      { key: 'style', label: 'STYLE' }
    ];
    const gap = 8;
    const tabW = Math.floor((panelW - gap * (tabs.length - 1)) / tabs.length);

    tabs.forEach((t, idx) => {
      const selected = t.key === this.activeTab;
      const btn = createSamuraiButton({
        scene: this,
        x: panelLeft + tabW * 0.5 + idx * (tabW + gap),
        y: 112,
        width: tabW,
        height: 46,
        label: t.label,
        fillColor: selected ? 0x571128 : 0x16111c,
        borderColor: selected ? 0xffd166 : 0x70607a,
        fontSize: 14,
        onClick: () => {
          this.activeTab = t.key;
          this.refreshTabs();
          this.refreshGrid();
        }
      });
      this.tabContainer?.add(btn);
    });
  }

  private refreshGrid(): void {
    this.gridContainer?.removeAll(true);
    const w = this.scale.width;
    const save = SaveManager.get();
    const left = 442;
    const width = w - left - 28;
    const top = 152;
    const cols = 2;
    const gap = 12;
    const cardW = Math.floor((width - gap) / cols);

    if (this.activeTab === 'weapons') {
      const cardH = 118;
      WEAPONS.forEach((item, i) => {
        const col = i % cols;
        const row = Math.floor(i / cols);
        const cx = left + col * (cardW + gap) + cardW * 0.5;
        const cy = top + row * (cardH + gap) + cardH * 0.5;
        const unlocked = save.unlockedWeapons.includes(item.id);
        const equipped = save.selectedWeaponId === item.id;
        const lv = SaveManager.getWeaponLevel(item.id);
        const dmg = Math.round(item.damage * (1 + (lv - 1) * 0.1));
        const upgCost = SaveManager.getUpgradeCost(item.id);

        this.addGearCard(
          cx,
          cy,
          cardW,
          cardH,
          `${item.name}  LV.${lv}`,
          `DMG ${dmg}  •  SPD ${(item.speed * (1 + (lv - 1) * 0.03)).toFixed(2)}x  •  RNG ${item.reach}`,
          item.description,
          item.costGold,
          item.costOrbs,
          unlocked,
          equipped,
          () => {
            this.previewWeaponId = item.id;
            this.refreshHeader();
          },
          () => {
            this.previewWeaponId = item.id;
            const res = SaveManager.buyOrEquip('weapon', item.id, item.costGold, item.costOrbs);
            if (res === 'insufficient') {
              SoundEngine.playBlock();
              this.showToast(`NEED ${item.costGold}G • ${item.costOrbs}O`, '#ff4d6d');
            } else {
              SoundEngine.playParry();
              this.showToast(res === 'bought' ? `BOUGHT ${item.name.toUpperCase()}!` : `EQUIPPED`, '#69f0ae');
              this.refreshAll();
            }
          },
          unlocked
            ? {
                label: lv >= 5 ? 'MAX' : `${upgCost.gold}G•${upgCost.orbs}O`,
                canClick: lv < 5,
                onUpgrade: () => {
                  const res = SaveManager.upgradeWeapon(item.id);
                  if (res === 'upgraded') {
                    this.previewWeaponId = item.id;
                    SoundEngine.playVictory();
                    this.showToast(`UPGRADED TO LV.${lv + 1}!`, '#ffd166');
                    this.refreshAll();
                  } else if (res === 'insufficient') {
                    SoundEngine.playBlock();
                    this.showToast(`NEED ${upgCost.gold}G • ${upgCost.orbs}O`, '#ff4d6d');
                  }
                }
              }
            : undefined
        );
      });
    } else if (this.activeTab === 'headgear') {
      const cardH = 116;
      HEADGEAR.forEach((item, i) => {
        const col = i % cols;
        const row = Math.floor(i / cols);
        const cx = left + col * (cardW + gap) + cardW * 0.5;
        const cy = top + row * (cardH + gap) + cardH * 0.5;
        const unlocked = save.unlockedHeadgear.includes(item.id);
        const equipped = save.selectedHeadgearId === item.id;
        this.addGearCard(
          cx,
          cy,
          cardW,
          cardH,
          item.name,
          `DEF +${item.defense}  •  HP +${item.maxHpBonus}  •  PARRY +${item.parryBonus}f`,
          item.description,
          item.costGold,
          item.costOrbs,
          unlocked,
          equipped,
          () => {
            this.previewHeadgearId = item.id;
            this.refreshHeader();
          },
          () => {
            this.previewHeadgearId = item.id;
            const res = SaveManager.buyOrEquip('headgear', item.id, item.costGold, item.costOrbs);
            if (res === 'insufficient') {
              SoundEngine.playBlock();
              this.showToast(`NEED ${item.costGold}G • ${item.costOrbs}O`, '#ff4d6d');
            } else {
              SoundEngine.playParry();
              this.showToast(res === 'bought' ? 'BOUGHT!' : 'EQUIPPED!', '#69f0ae');
              this.refreshAll();
            }
          }
        );
      });
    } else if (this.activeTab === 'armor') {
      const cardH = 116;
      ARMOR.forEach((item, i) => {
        const col = i % cols;
        const row = Math.floor(i / cols);
        const cx = left + col * (cardW + gap) + cardW * 0.5;
        const cy = top + row * (cardH + gap) + cardH * 0.5;
        const unlocked = save.unlockedArmor.includes(item.id);
        const equipped = save.selectedArmorId === item.id;
        this.addGearCard(
          cx,
          cy,
          cardW,
          cardH,
          item.name,
          `DEF +${item.defense}  •  HP +${item.maxHpBonus}  •  SPD +${Math.round(item.moveSpeedBonus * 100)}%`,
          item.description,
          item.costGold,
          item.costOrbs,
          unlocked,
          equipped,
          () => {
            this.previewArmorId = item.id;
            this.refreshHeader();
          },
          () => {
            this.previewArmorId = item.id;
            const res = SaveManager.buyOrEquip('armor', item.id, item.costGold, item.costOrbs);
            if (res === 'insufficient') {
              SoundEngine.playBlock();
              this.showToast(`NEED ${item.costGold}G • ${item.costOrbs}O`, '#ff4d6d');
            } else {
              SoundEngine.playParry();
              this.showToast(res === 'bought' ? 'BOUGHT!' : 'EQUIPPED!', '#69f0ae');
              this.refreshAll();
            }
          }
        );
      });
    } else if (this.activeTab === 'fighters') {
      const cardH = 66;
      FIGHTERS.forEach((f, i) => {
        const col = i % cols;
        const row = Math.floor(i / cols);
        const cx = left + col * (cardW + gap) + cardW * 0.5;
        const cy = top + row * (cardH + 8) + cardH * 0.5;
        const unlocked = save.unlockedFighters.includes(f.id);
        const equipped = save.selectedFighterId === f.id;
        const isPreviewing = this.previewFighterId === f.id;

        const g = this.add.graphics();
        g.fillStyle(equipped ? 0x451225 : isPreviewing ? 0x241830 : 0x15101d, 0.96);
        g.lineStyle(equipped ? 2.8 : 1.8, equipped ? 0xffd166 : unlocked ? 0x9b88a8 : 0x3f3745, 0.95);
        g.fillRoundedRect(cx - cardW * 0.5, cy - cardH * 0.5, cardW, cardH, 8);
        g.strokeRoundedRect(cx - cardW * 0.5, cy - cardH * 0.5, cardW, cardH, 8);

        const nm = this.add
          .text(cx - cardW * 0.5 + 14, cy - 14, `${f.name.toUpperCase()} — ${f.title}`, {
            fontFamily: FONTS.HEADING,
            fontSize: '14px',
            color: unlocked ? '#f2ece1' : '#b2a8bc'
          })
          .setOrigin(0, 0.5);

        const ps = this.add
          .text(cx - cardW * 0.5 + 14, cy + 13, unlocked ? f.passiveName : `CLEAR STAGE ${f.unlockStage}`, {
            fontFamily: FONTS.UI,
            fontSize: '12px',
            color: unlocked ? '#c77dff' : '#e08e9c'
          })
          .setOrigin(0, 0.5);

        const badge = this.add
          .text(cx + cardW * 0.5 - 14, cy, equipped ? 'ACTIVE' : unlocked ? 'SELECT' : 'PREVIEW', {
            fontFamily: FONTS.HEADING,
            fontSize: '12px',
            color: equipped ? '#ffd166' : unlocked ? '#69f0ae' : '#9c92a6'
          })
          .setOrigin(1, 0.5);

        const zone = this.add.zone(cx, cy, cardW, cardH).setInteractive({ useHandCursor: true });
        zone.on('pointerup', () => {
          SoundEngine.unlock();
          this.previewFighterId = f.id;
          this.previewWeaponId = unlocked ? SaveManager.get().selectedWeaponId : f.defaultWeapon;
          this.previewHeadgearId = unlocked ? SaveManager.get().selectedHeadgearId : f.defaultHeadgear;
          this.previewArmorId = unlocked ? SaveManager.get().selectedArmorId : f.defaultArmor;
          this.refreshHeader();
          if (unlocked) {
            SaveManager.selectFighter(f.id);
            SoundEngine.playParry();
            this.showToast(`SELECTED ${f.name.toUpperCase()}`, '#ffd166');
          } else {
            SoundEngine.playUiClick();
            this.showToast(`STAGE ${f.unlockStage} TO UNLOCK`, '#c77dff');
          }
          this.refreshGrid();
        });

        this.gridContainer?.add([g, nm, ps, badge, zone]);
      });
    } else {
      this.renderStyleTab(left, top, width);
    }
  }

  private renderStyleTab(left: number, top: number, width: number): void {
    const save = SaveManager.get();
    const gc = this.gridContainer!;

    const makeLabel = (y: number, text: string): void => {
      gc.add(
        this.add
          .text(left + 6, y, text, {
            fontFamily: FONTS.HEADING,
            fontSize: '15px',
            color: '#ffd166',
            letterSpacing: 2
          })
          .setOrigin(0, 0.5)
      );
    };

    // Row 1: Elemental Blade Enchants
    makeLabel(top + 16, 'ELEMENTAL BLADE ENCHANT');
    const encW = Math.floor((width - 4 * 10) / 5);
    ENCHANTS.forEach((e, i) => {
      const unlocked = save.unlockedEnchants.includes(e.id);
      const active = save.selectedEnchant === e.id;
      gc.add(
        createSamuraiButton({
          scene: this,
          x: left + encW * 0.5 + i * (encW + 10),
          y: top + 62,
          width: encW,
          height: 54,
          label: e.label,
          sublabel: unlocked ? e.desc : `${e.gold}G•${e.orbs}O`,
          fillColor: active ? 0x451225 : 0x16111f,
          borderColor: active ? 0xffd166 : Number.parseInt(e.color.replace('#', ''), 16),
          fontSize: 13,
          onClick: () => {
            const res = SaveManager.buyOrSelectEnchant(e.id, e.gold, e.orbs);
            if (res === 'insufficient') {
              SoundEngine.playBlock();
              this.showToast(`NEED ${e.gold}G • ${e.orbs}O`, '#ff4d6d');
            } else {
              SoundEngine.playParry();
              this.showToast(`ENCHANT: ${e.label}`, e.color);
              this.refreshAll();
            }
          }
        })
      );
    });

    // Row 2: Selectable Finishers
    makeLabel(top + 124, 'EXECUTION FINISHER');
    const finW = Math.floor((width - 4 * 10) / 5);
    FINISHERS.forEach((f, i) => {
      const unlocked = save.unlockedFinishers.includes(f.id);
      const active = save.selectedFinisher === f.id;
      gc.add(
        createSamuraiButton({
          scene: this,
          x: left + finW * 0.5 + i * (finW + 10),
          y: top + 168,
          width: finW,
          height: 52,
          label: f.label,
          sublabel: unlocked ? (active ? 'ACTIVE' : 'READY') : `${f.gold}G•${f.orbs}O`,
          fillColor: active ? 0x5c1124 : 0x16111f,
          borderColor: active ? 0xffd166 : unlocked ? 0xff5d78 : 0x52485c,
          fontSize: 13,
          onClick: () => {
            const res = SaveManager.buyOrSelectFinisher(f.id, f.gold, f.orbs);
            if (res === 'insufficient') {
              SoundEngine.playBlock();
              this.showToast(`NEED ${f.gold}G • ${f.orbs}O`, '#ff4d6d');
            } else {
              SoundEngine.playParry();
              this.showToast(`FINISHER: ${f.label}`, '#ff5d78');
              this.refreshGrid();
            }
          }
        })
      );
    });

    // Rows 3–6: Per-part Color Customization (Aura, Eyes, Cape, Trail)
    const colorRows: Array<{
      title: string;
      y: number;
      current: string;
      apply: (hex: string) => void;
    }> = [
      { title: 'AURA RIM GLOW', y: top + 240, current: save.selectedAuraColor, apply: (h) => SaveManager.setAuraColor(h) },
      { title: 'EYE GLOW', y: top + 300, current: save.selectedEyeColor, apply: (h) => SaveManager.setEyeColor(h) },
      { title: 'CAPE COLOR', y: top + 360, current: save.selectedCapeColor, apply: (h) => SaveManager.setCapeColor(h) },
      { title: 'SLASH TRAIL', y: top + 420, current: save.selectedTrailColor, apply: (h) => SaveManager.setTrailColor(h) }
    ];

    colorRows.forEach((row) => {
      makeLabel(row.y, row.title);
      PALETTE.forEach((c, idx) => {
        const sx = left + 260 + idx * 72;
        const num = Number.parseInt(c.hex.replace('#', ''), 16);
        const swatch = this.add
          .circle(sx, row.y, 18, num, 1)
          .setStrokeStyle(row.current === c.hex ? 4 : 2, row.current === c.hex ? 0xffffff : 0x26222e, 1)
          .setInteractive({ useHandCursor: true });
        swatch.on('pointerup', () => {
          SoundEngine.unlock();
          SoundEngine.playUiClick();
          row.apply(c.hex);
          this.showToast(`${row.title}: ${c.label}`, c.hex);
          this.refreshGrid();
        });
        gc.add(swatch);
      });
    });

    // Row 7: Touch Button Size Customizer
    makeLabel(top + 488, 'BUTTON SIZE');
    const sizes: Array<{ id: HudButtonScale; label: string }> = [
      { id: 'small', label: 'SMALL' },
      { id: 'normal', label: 'NORMAL' },
      { id: 'large', label: 'LARGE' }
    ];
    sizes.forEach((s, i) => {
      const active = save.buttonScale === s.id;
      gc.add(
        createSamuraiButton({
          scene: this,
          x: left + 290 + i * 136,
          y: top + 488,
          width: 120,
          height: 44,
          label: s.label,
          fillColor: active ? 0x1e4a3d : 0x16111f,
          borderColor: active ? 0x69f0ae : 0x6e627a,
          fontSize: 13,
          onClick: () => {
            SaveManager.setButtonScale(s.id);
            this.showToast(`BUTTONS: ${s.label}`, '#69f0ae');
            this.refreshGrid();
          }
        })
      );
    });
  }

  private addGearCard(
    cx: number,
    cy: number,
    w: number,
    h: number,
    name: string,
    stats: string,
    desc: string,
    costGold: number,
    costOrbs: number,
    unlocked: boolean,
    equipped: boolean,
    onPreview: () => void,
    onAction: () => void,
    upgrade?: { label: string; canClick: boolean; onUpgrade: () => void }
  ): void {
    const save = SaveManager.get();
    const canAfford = save.gold >= costGold && save.shadowOrbs >= costOrbs;

    const g = this.add.graphics();
    g.fillStyle(equipped ? 0x451225 : 0x15101d, 0.96);
    g.lineStyle(equipped ? 3 : 1.8, equipped ? 0xffd166 : unlocked ? 0xa392b0 : 0x4c4054, 0.95);
    g.fillRoundedRect(cx - w * 0.5, cy - h * 0.5, w, h, 9);
    g.strokeRoundedRect(cx - w * 0.5, cy - h * 0.5, w, h, 9);

    const bodyZone = this.add
      .zone(cx - 60, cy, w - 128, h)
      .setInteractive({ useHandCursor: true });
    bodyZone.on('pointerup', () => {
      SoundEngine.unlock();
      SoundEngine.playUiClick();
      onPreview();
    });

    const nm = this.add
      .text(cx - w * 0.5 + 14, cy - h * 0.5 + 22, name.toUpperCase(), {
        fontFamily: FONTS.HEADING,
        fontSize: '15px',
        color: '#f2ece1'
      })
      .setOrigin(0, 0.5);

    const st = this.add
      .text(cx - w * 0.5 + 14, cy - h * 0.5 + 48, stats, {
        fontFamily: FONTS.UI,
        fontSize: '12px',
        color: '#f2c86b',
        fontStyle: 'bold'
      })
      .setOrigin(0, 0.5);

    const ds = this.add
      .text(cx - w * 0.5 + 14, cy - h * 0.5 + 82, desc, {
        fontFamily: FONTS.UI,
        fontSize: '11px',
        color: '#c9bfd1',
        wordWrap: { width: w - 140 }
      })
      .setOrigin(0, 0.5);

    const actionLabel = equipped
      ? 'ACTIVE'
      : unlocked
        ? 'EQUIP'
        : `${costGold}G•${costOrbs}O`;

    const btn = createSamuraiButton({
      scene: this,
      x: cx + w * 0.5 - 64,
      y: upgrade ? cy - 22 : cy + 6,
      width: 110,
      height: upgrade ? 40 : 48,
      label: actionLabel,
      fillColor: equipped ? 0x2b2416 : unlocked ? 0x1a4233 : canAfford ? 0x5c1428 : 0x1f1924,
      borderColor: equipped ? 0xffd166 : unlocked ? 0x69f0ae : canAfford ? 0xff6b81 : 0x52485c,
      textColor: !unlocked && !canAfford ? '#9e92a8' : '#f2ece1',
      fontSize: 12,
      onClick: onAction
    });

    this.gridContainer?.add([g, bodyZone, nm, st, ds, btn]);

    if (upgrade) {
      const upBtn = createSamuraiButton({
        scene: this,
        x: cx + w * 0.5 - 64,
        y: cy + 28,
        width: 110,
        height: 36,
        label: upgrade.label,
        fillColor: upgrade.canClick ? 0x3b260c : 0x1f1c18,
        borderColor: upgrade.canClick ? 0xffd166 : 0x5c5346,
        fontSize: 11,
        onClick: upgrade.onUpgrade
      });
      this.gridContainer?.add(upBtn);
    }
  }

  public override update(_time: number, delta: number): void {
    const dt = Math.min(0.05, delta / 1000);
    this.elapsed += dt;
    const save = SaveManager.get();

    this.previewRig?.updateAndDraw({
      x: 230,
      y: 500,
      vx: 0,
      facing: 1,
      state: 'IDLE',
      stateFrame: 0,
      moveProgress: 0,
      floorY: 500,
      timeSec: this.elapsed,
      dtSec: dt,
      rimColorHex: save.selectedAuraColor || '#ffd166',
      shadowOffsetX: 0,
      fighter: getFighter(this.previewFighterId),
      weapon: getWeapon(this.previewWeaponId),
      headgear: getHeadgear(this.previewHeadgearId),
      armor: getArmor(this.previewArmorId),
      showTrail: false,
      isEnemy: false,
      scaleOverride: 1.38,
      eyeColorOverride: save.selectedEyeColor || undefined,
      capeColorOverride: save.selectedCapeColor || undefined,
      trailColorOverride: save.selectedTrailColor || undefined
    });
  }
}
