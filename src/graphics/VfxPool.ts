import Phaser from 'phaser';
import { FONTS } from '@/config/GameConfig';

interface ParticleItem {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  life: number;
  maxLife: number;
  color: number;
  gravity: number;
  kind: 'spark' | 'ink' | 'dust';
}

interface RingItem {
  active: boolean;
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  life: number;
  maxLife: number;
  color: number;
}

interface SlashArcItem {
  active: boolean;
  x: number;
  y: number;
  radius: number;
  facing: number;
  angleOffset: number;
  life: number;
  maxLife: number;
  color: number;
}

export class VfxPool {
  private readonly scene: Phaser.Scene;
  private readonly graphics: Phaser.GameObjects.Graphics;
  private readonly particles: ParticleItem[] = [];
  private readonly rings: RingItem[] = [];
  private readonly arcs: SlashArcItem[] = [];
  private readonly maxParticles = 280;
  private readonly maxRings = 16;
  private readonly maxArcs = 12;

  constructor(scene: Phaser.Scene, depth = 30) {
    this.scene = scene;
    this.graphics = scene.add.graphics().setDepth(depth);

    for (let i = 0; i < this.maxParticles; i += 1) {
      this.particles.push({
        active: false,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        size: 3,
        life: 0,
        maxLife: 0.4,
        color: 0xffffff,
        gravity: 0,
        kind: 'spark'
      });
    }
    for (let i = 0; i < this.maxRings; i += 1) {
      this.rings.push({
        active: false,
        x: 0,
        y: 0,
        radius: 10,
        maxRadius: 120,
        life: 0,
        maxLife: 0.3,
        color: 0xffffff
      });
    }
    for (let i = 0; i < this.maxArcs; i += 1) {
      this.arcs.push({
        active: false,
        x: 0,
        y: 0,
        radius: 90,
        facing: 1,
        angleOffset: 0,
        life: 0,
        maxLife: 0.22,
        color: 0xffffff
      });
    }
  }

  private allocParticle(): ParticleItem | null {
    for (const p of this.particles) {
      if (!p.active) return p;
    }
    return null;
  }

  public spawnSparks(x: number, y: number, count: number, color = 0xffe29a): void {
    for (let i = 0; i < count; i += 1) {
      const p = this.allocParticle();
      if (!p) break;
      const angle = Math.random() * Math.PI * 2;
      const speed = 190 + Math.random() * 560;
      p.active = true;
      p.x = x;
      p.y = y;
      p.vx = Math.cos(angle) * speed;
      p.vy = Math.sin(angle) * speed - 70;
      p.size = 2 + Math.random() * 2.8;
      p.life = 0;
      p.maxLife = 0.18 + Math.random() * 0.26;
      p.color = color;
      p.gravity = 540;
      p.kind = 'spark';
    }
  }

  public spawnDust(x: number, y: number, dirX: number, count = 8, color = 0xc9c2d1): void {
    for (let i = 0; i < count; i += 1) {
      const p = this.allocParticle();
      if (!p) break;
      p.active = true;
      p.x = x + (Math.random() - 0.5) * 36;
      p.y = y - 4 - Math.random() * 12;
      p.vx = -dirX * (40 + Math.random() * 140) + (Math.random() - 0.5) * 90;
      p.vy = -35 - Math.random() * 95;
      p.size = 10 + Math.random() * 16;
      p.life = 0;
      p.maxLife = 0.36 + Math.random() * 0.34;
      p.color = color;
      p.gravity = -40;
      p.kind = 'dust';
    }
  }

  public spawnInkSplash(
    x: number,
    y: number,
    dirX: number,
    count: number,
    crimson = true
  ): void {
    for (let i = 0; i < count; i += 1) {
      const p = this.allocParticle();
      if (!p) break;
      const spread = (Math.random() - 0.5) * 1.45;
      const baseAngle = dirX >= 0 ? -0.15 : Math.PI + 0.15;
      const angle = baseAngle + spread;
      const speed = 150 + Math.random() * 520;
      p.active = true;
      p.x = x;
      p.y = y;
      p.vx = Math.cos(angle) * speed;
      p.vy = Math.sin(angle) * speed - 120;
      p.size = 2.8 + Math.random() * 5.6;
      p.life = 0;
      p.maxLife = 0.28 + Math.random() * 0.38;
      p.color = crimson ? (i % 3 === 0 ? 0x160408 : 0xd91f38) : 0x12151e;
      p.gravity = 940;
      p.kind = 'ink';
    }
  }

  public spawnSlashArc(
    x: number,
    y: number,
    facing: number,
    radius = 128,
    angleOffset = 0,
    color = 0xffe5a8
  ): void {
    for (const a of this.arcs) {
      if (!a.active) {
        a.active = true;
        a.x = x;
        a.y = y;
        a.radius = radius;
        a.facing = facing;
        a.angleOffset = angleOffset;
        a.life = 0;
        a.maxLife = 0.22;
        a.color = color;
        break;
      }
    }
  }

  public spawnShockwave(x: number, y: number, color: number, maxRadius = 115): void {
    for (const r of this.rings) {
      if (!r.active) {
        r.active = true;
        r.x = x;
        r.y = y;
        r.radius = 14;
        r.maxRadius = maxRadius;
        r.life = 0;
        r.maxLife = 0.3;
        r.color = color;
        break;
      }
    }
  }

  public spawnCallout(
    x: number,
    y: number,
    label: string,
    color = '#fbe285',
    fontSize = 28
  ): void {
    if (!this.scene?.sys?.isActive()) return;
    const txt = this.scene.add
      .text(x, y, label, {
        fontFamily: FONTS.DISPLAY,
        fontSize: `${fontSize}px`,
        color,
        stroke: '#06070a',
        strokeThickness: 6
      })
      .setOrigin(0.5)
      .setDepth(40)
      .setScale(0.65);

    this.scene.tweens.add({
      targets: txt,
      y: y - 64,
      scale: 1.08,
      alpha: { from: 1, to: 0 },
      duration: 700,
      ease: 'Cubic.easeOut',
      onComplete: () => {
        if (txt.scene) txt.destroy();
      }
    });
  }

  public update(dtSec: number, floorY: number): void {
    const g = this.graphics;
    g.clear();

    for (const p of this.particles) {
      if (!p.active) continue;
      p.life += dtSec;
      if (p.life >= p.maxLife) {
        p.active = false;
        continue;
      }
      p.vy += p.gravity * dtSec;
      p.x += p.vx * dtSec;
      p.y += p.vy * dtSec;
      if (p.kind !== 'dust' && p.y > floorY + 2) {
        p.y = floorY + 2;
        p.vx *= 0.4;
        p.vy = 0;
      }
      const alpha = 1 - p.life / p.maxLife;
      if (p.kind === 'spark') {
        g.lineStyle(p.size, p.color, alpha);
        g.lineBetween(p.x, p.y, p.x - p.vx * 0.028, p.y - p.vy * 0.028);
      } else if (p.kind === 'dust') {
        g.fillStyle(p.color, alpha * 0.24);
        g.fillCircle(p.x, p.y, p.size * (0.75 + (1 - alpha) * 1.1));
      } else {
        g.fillStyle(p.color, alpha * 0.94);
        g.fillCircle(p.x, p.y, p.size * (0.4 + 0.6 * alpha));
      }
    }

    for (const a of this.arcs) {
      if (!a.active) continue;
      a.life += dtSec;
      if (a.life >= a.maxLife) {
        a.active = false;
        continue;
      }
      const t = a.life / a.maxLife;
      const alpha = 1 - t;
      const start = (a.facing > 0 ? -1.15 : Math.PI - 0.15) + a.angleOffset;
      const end = (a.facing > 0 ? 0.95 : Math.PI + 1.15) + a.angleOffset;
      g.lineStyle(Math.max(2, 16 * alpha), a.color, alpha * 0.62);
      g.beginPath();
      g.arc(a.x, a.y, a.radius * (0.94 + t * 0.12), start, end, a.facing < 0);
      g.strokePath();

      g.lineStyle(Math.max(1, 6 * alpha), 0xffffff, alpha * 0.9);
      g.beginPath();
      g.arc(a.x, a.y, a.radius * (0.98 + t * 0.12), start, end, a.facing < 0);
      g.strokePath();
    }

    for (const r of this.rings) {
      if (!r.active) continue;
      r.life += dtSec;
      if (r.life >= r.maxLife) {
        r.active = false;
        continue;
      }
      const t = r.life / r.maxLife;
      const rad = r.radius + (r.maxRadius - r.radius) * (1 - (1 - t) * (1 - t));
      g.lineStyle(Math.max(1.5, 6.5 * (1 - t)), r.color, (1 - t) * 0.88);
      g.strokeCircle(r.x, r.y, rad);
    }
  }

  public destroy(): void {
    this.graphics.destroy();
  }
}
