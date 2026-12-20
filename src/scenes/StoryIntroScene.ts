import Phaser from 'phaser';
import { DISPLAY_CONFIG, FONTS, SCENE_KEYS } from '@/config/GameConfig';
import { ArenaRenderer } from '@/graphics/ArenaRenderer';
import { getArena, getArmor, getFighter, getHeadgear, getWeapon } from '@/data/GameCatalog';
import { SkeletonRig } from '@/combat/SkeletonRig';
import { SoundEngine } from '@/audio/SoundEngine';
import { SaveManager } from '@/state/SaveManager';
import { createSamuraiButton } from '@/ui/UiHelpers';

interface StorySlide {
  arenaId: string;
  chapterTag: string;
  headline: string;
  body: string;
  accent: string;
}

const STORY_SLIDES: StorySlide[] = [
  {
    arenaId: 'blood_moon_bridge',
    chapterTag: 'PROLOGUE  •  THE SHATTERED ECLIPSE',
    headline: 'THE NIGHT THE SUN BLED',
    body: 'Under a crimson eclipse, the fallen Shogun forged cursed blades from shadowed iron — plunging every clan into endless war.',
    accent: '#ff4d6d'
  },
  {
    arenaId: 'burning_dojo',
    chapterTag: 'ACT I  •  ASHES OF HONOR',
    headline: 'EVERY DOJO BURNED',
    body: 'Masters fell in flames and betrayals shattered the brotherhood. Only one lone Ronin stepped out of the smoke unbowed.',
    accent: '#ff9e5e'
  },
  {
    arenaId: 'volcanic_fortress',
    chapterTag: 'ACT II  •  FOUR WARLORDS',
    headline: 'TWENTY DUELS FOR DAWN',
    body: 'Across rain-soaked temples, blood-moon bridges, and volcanic citadels, four ruthless Warlords guard the Eclipse Throne.',
    accent: '#ffd166'
  },
  {
    arenaId: 'celestial_eclipse',
    chapterTag: 'YOUR OATH BEGINS',
    headline: 'DRAW STEEL. END THE ECLIPSE.',
    body: 'Master directional blades, strike down legends, and execute your foes without mercy. The realm kneels to the strongest shadow.',
    accent: '#c77dff'
  }
];

export class StoryIntroScene extends Phaser.Scene {
  private slideIdx = 0;
  private arenaRenderer?: ArenaRenderer;
  private heroRig?: SkeletonRig;
  private foeRig?: SkeletonRig;
  private elapsed = 0;

  // Typewriter state
  private headlineObj?: Phaser.GameObjects.Text;
  private bodyObj?: Phaser.GameObjects.Text;
  private fullHeadline = '';
  private fullBody = '';
  private headChars = 0;
  private bodyChars = 0;
  private typeTimer = 0;
  private typingComplete = false;

  constructor() {
    super({ key: SCENE_KEYS.STORY_INTRO });
  }

  public init(data?: { slide?: number }): void {
    this.slideIdx = data?.slide ?? 0;
    this.headChars = 0;
    this.bodyChars = 0;
    this.typeTimer = 0;
    this.typingComplete = false;
  }

  public create(): void {
    const w = this.scale.width;
    const h = this.scale.height;
    const slide = STORY_SLIDES[this.slideIdx] ?? STORY_SLIDES[0]!;

    this.fullHeadline = slide.headline;
    this.fullBody = slide.body;

    this.cameras.main.fadeIn(360, 4, 2, 6);
    this.arenaRenderer = new ArenaRenderer(this, getArena(slide.arenaId));
    this.cameras.main.centerOn(DISPLAY_CONFIG.STAGE_WORLD_WIDTH * 0.5, h * 0.5);

    const bars = this.add.graphics().setScrollFactor(0).setDepth(40);
    bars.fillStyle(0x030205, 0.9);
    bars.fillRect(0, 0, w, 68);
    bars.fillRect(0, h - 134, w, 134);

    const cx = DISPLAY_CONFIG.STAGE_WORLD_WIDTH * 0.5;
    this.heroRig = new SkeletonRig(this, 18);
    this.heroRig.resetCloth(cx - 260, DISPLAY_CONFIG.ARENA_FLOOR_Y, 1);

    this.foeRig = new SkeletonRig(this, 18);
    this.foeRig.resetCloth(cx + 260, DISPLAY_CONFIG.ARENA_FLOOR_Y, -1);

    this.add
      .text(w * 0.5, 34, slide.chapterTag, {
        fontFamily: FONTS.HEADING,
        fontSize: '18px',
        color: slide.accent,
        letterSpacing: 4
      })
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(50);

    // Typewriter-animated headline & body text
    this.headlineObj = this.add
      .text(w * 0.5, 132, '', {
        fontFamily: FONTS.DISPLAY,
        fontSize: '46px',
        color: '#f2ece1',
        stroke: '#06070a',
        strokeThickness: 9,
        align: 'center'
      })
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(50);

    this.bodyObj = this.add
      .text(w * 0.5, h - 76, '', {
        fontFamily: FONTS.UI,
        fontSize: '21px',
        color: '#f2ece1',
        align: 'center',
        wordWrap: { width: w - 420 },
        stroke: '#06070a',
        strokeThickness: 4
      })
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(50);

    // Slide progress pips
    STORY_SLIDES.forEach((_, i) => {
      this.add
        .circle(
          w * 0.5 + (i - 1.5) * 26,
          h - 154,
          i === this.slideIdx ? 8 : 5,
          i === this.slideIdx ? 0xffd166 : 0x5c5366
        )
        .setScrollFactor(0)
        .setDepth(50);
    });

    createSamuraiButton({
      scene: this,
      x: 112,
      y: h - 62,
      width: 156,
      height: 50,
      label: 'SKIP',
      fillColor: 0x160f19,
      borderColor: 0x8d7d99,
      fontSize: 18,
      scrollFactor: 0,
      depth: 60,
      onClick: () => this.finishStory()
    });

    const isLast = this.slideIdx >= STORY_SLIDES.length - 1;
    createSamuraiButton({
      scene: this,
      x: w - 140,
      y: h - 62,
      width: 210,
      height: 54,
      label: isLast ? 'BEGIN DUEL' : 'NEXT',
      fillColor: 0x4f0e22,
      borderColor: 0xffd166,
      fontSize: 20,
      scrollFactor: 0,
      depth: 60,
      onClick: () => {
        SoundEngine.unlock();
        if (!this.typingComplete) {
          // First tap finishes typing immediately so players never wait if impatient!
          this.finishTypingImmediately();
          return;
        }
        if (isLast) {
          this.finishStory();
        } else {
          SoundEngine.playSwordFlourish();
          this.scene.restart({ slide: this.slideIdx + 1 });
        }
      }
    });

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.arenaRenderer?.destroy();
      this.heroRig?.graphics.destroy();
      this.heroRig?.trailGraphics.destroy();
      this.foeRig?.graphics.destroy();
      this.foeRig?.trailGraphics.destroy();
    });
  }

  private finishTypingImmediately(): void {
    this.headChars = this.fullHeadline.length;
    this.bodyChars = this.fullBody.length;
    this.typingComplete = true;
    this.headlineObj?.setText(this.fullHeadline);
    this.bodyObj?.setText(this.fullBody);
  }

  private finishStory(): void {
    SoundEngine.unlock();
    SoundEngine.playGong();
    SaveManager.markStorySeen();
    this.scene.start(SCENE_KEYS.MAIN_MENU);
  }

  public override update(_time: number, delta: number): void {
    const dt = Math.min(0.05, delta / 1000);
    this.elapsed += dt;
    this.arenaRenderer?.update(dt, this.elapsed);

    // Smooth typewriter reveal
    if (!this.typingComplete) {
      this.typeTimer += dt;
      const charInterval = this.headChars < this.fullHeadline.length ? 0.04 : 0.024;
      while (this.typeTimer >= charInterval && !this.typingComplete) {
        this.typeTimer -= charInterval;
        if (this.headChars < this.fullHeadline.length) {
          this.headChars += 1;
          this.headlineObj?.setText(this.fullHeadline.slice(0, this.headChars) + '_');
        } else if (this.bodyChars < this.fullBody.length) {
          this.bodyChars += 1;
          this.headlineObj?.setText(this.fullHeadline);
          this.bodyObj?.setText(this.fullBody.slice(0, this.bodyChars) + '_');
          if (this.bodyChars % 6 === 0) {
            SoundEngine.playUiClick();
          }
        } else {
          this.typingComplete = true;
          this.headlineObj?.setText(this.fullHeadline);
          this.bodyObj?.setText(this.fullBody);
        }
      }
    }

    const cx = DISPLAY_CONFIG.STAGE_WORLD_WIDTH * 0.5;
    const hero = getFighter('kuro_ronin');
    const bossIds = ['crimson_shogun', 'akira_ash', 'obsidian_lord', 'eclipse_emperor'];
    const foe = getFighter(bossIds[this.slideIdx] ?? 'crimson_shogun');

    this.heroRig?.updateAndDraw({
      x: cx - 260,
      y: DISPLAY_CONFIG.ARENA_FLOOR_Y,
      vx: 0,
      facing: 1,
      state: 'INTRO_POSE',
      stateFrame: 0,
      moveProgress: 0,
      floorY: DISPLAY_CONFIG.ARENA_FLOOR_Y,
      timeSec: this.elapsed,
      dtSec: dt,
      rimColorHex: '#ffd166',
      shadowOffsetX: 0,
      fighter: hero,
      weapon: getWeapon(hero.defaultWeapon),
      headgear: getHeadgear(hero.defaultHeadgear),
      armor: getArmor(hero.defaultArmor),
      showTrail: false,
      isEnemy: false
    });

    this.foeRig?.updateAndDraw({
      x: cx + 260,
      y: DISPLAY_CONFIG.ARENA_FLOOR_Y,
      vx: 0,
      facing: -1,
      state: 'INTRO_POSE',
      stateFrame: 0,
      moveProgress: 0,
      floorY: DISPLAY_CONFIG.ARENA_FLOOR_Y,
      timeSec: this.elapsed + 1.1,
      dtSec: dt,
      rimColorHex: '#ff4d6d',
      shadowOffsetX: 0,
      fighter: foe,
      weapon: getWeapon(foe.defaultWeapon),
      headgear: getHeadgear(foe.defaultHeadgear),
      armor: getArmor(foe.defaultArmor),
      showTrail: false,
      isEnemy: true
    });
  }
}
