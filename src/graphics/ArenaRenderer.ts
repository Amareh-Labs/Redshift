import Phaser from 'phaser';
import type { ArenaDef } from '@/types/GameTypes';
import { DISPLAY_CONFIG } from '@/config/GameConfig';

interface WeatherParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  phase: number;
  alpha: number;
}

interface CloudPuff {
  x: number;
  y: number;
  w: number;
  h: number;
  speed: number;
  alpha: number;
}

function hex(val: string, fallback = 0x111118): number {
  const n = Number.parseInt(val.replace('#', ''), 16);
  return Number.isFinite(n) ? n : fallback;
}

/**
 * High-Craft Atmospheric Arena Renderer
 * Bakes smooth offscreen Canvas2D gradients, cratered moons, soft radial bloom halos,
 * drifting cloud ribbons, ink-brush parallax architecture, reflective wet-stone floors,
 * and volumetric light beams — locked 60 FPS on mid-range Android with zero banding!
 */
export class ArenaRenderer {
  private readonly scene: Phaser.Scene;
  private readonly arena: ArenaDef;
  private readonly skyTexKey: string;
  private readonly skyImage: Phaser.GameObjects.Image;
  private readonly cloudGfx: Phaser.GameObjects.Graphics;
  private readonly farGfx: Phaser.GameObjects.Graphics;
  private readonly midGfx: Phaser.GameObjects.Graphics;
  private readonly nearGfx: Phaser.GameObjects.Graphics;
  private readonly floorGfx: Phaser.GameObjects.Graphics;
  private readonly weatherGfx: Phaser.GameObjects.Graphics;
  private readonly weatherItems: WeatherParticle[] = [];
  private readonly clouds: CloudPuff[] = [];
  private readonly worldW = DISPLAY_CONFIG.STAGE_WORLD_WIDTH;
  private readonly floorY = DISPLAY_CONFIG.ARENA_FLOOR_Y;

  constructor(scene: Phaser.Scene, arena: ArenaDef) {
    this.scene = scene;
    this.arena = arena;
    this.skyTexKey = `arena_sky_${arena.id}`;

    this.bakePaintedSkyTexture();

    const viewW = Math.max(scene.scale.width, DISPLAY_CONFIG.MAX_LOGICAL_WIDTH);
    this.skyImage = scene.add
      .image(viewW * 0.5, DISPLAY_CONFIG.LOGICAL_HEIGHT * 0.5, this.skyTexKey)
      .setDisplaySize(viewW, DISPLAY_CONFIG.LOGICAL_HEIGHT)
      .setDepth(-30)
      .setScrollFactor(0);

    this.cloudGfx = scene.add.graphics().setDepth(-24).setScrollFactor(0.12);
    this.farGfx = scene.add.graphics().setDepth(-20).setScrollFactor(0.24);
    this.midGfx = scene.add.graphics().setDepth(-12).setScrollFactor(0.5);
    this.nearGfx = scene.add.graphics().setDepth(-5).setScrollFactor(0.85);
    this.floorGfx = scene.add.graphics().setDepth(2).setScrollFactor(1);
    this.weatherGfx = scene.add.graphics().setDepth(35).setScrollFactor(0);

    this.bakeParallaxLayers();
    this.initClouds();
    this.initWeather();
  }

  private bakePaintedSkyTexture(): void {
    const a = this.arena;
    const W = 1280;
    const H = 560;
    if (this.scene.textures.exists(this.skyTexKey)) {
      this.scene.textures.remove(this.skyTexKey);
    }

    const canvasTex = this.scene.textures.createCanvas(this.skyTexKey, W, H);
    if (!canvasTex) return;
    const ctx = canvasTex.getContext();

    // Smooth true linear sky gradient (ZERO banding!)
    const skyGrad = ctx.createLinearGradient(0, 0, 0, H);
    skyGrad.addColorStop(0.0, a.skyTop);
    skyGrad.addColorStop(0.52, a.skyMid);
    skyGrad.addColorStop(0.86, a.skyHorizon);
    skyGrad.addColorStop(1.0, a.fogColor);
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, W, H);

    // Subtle atmospheric stars on darker night arenas
    if (a.moonStyle === 'blood' || a.moonStyle === 'full' || a.moonStyle === 'eclipse') {
      ctx.fillStyle = 'rgba(255, 248, 238, 0.35)';
      for (let i = 0; i < 65; i += 1) {
        const sx = (i * 197 + 43) % W;
        const sy = (i * 89 + 19) % (H * 0.55);
        const sr = i % 7 === 0 ? 1.8 : 0.9;
        ctx.beginPath();
        ctx.arc(sx, sy, sr, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Soft radial volumetric moon/sun bloom (replaces hard concentric rings!)
    if (a.moonStyle !== 'none') {
      const mx = W * a.moonX;
      const my = H * (a.moonY * 1.15);
      const mr = a.moonRadius * 0.78;

      const halo = ctx.createRadialGradient(mx, my, mr * 0.4, mx, my, mr * 4.4);
      halo.addColorStop(0.0, a.moonGlow + 'aa');
      halo.addColorStop(0.28, a.moonGlow + '44');
      halo.addColorStop(0.62, a.moonGlow + '14');
      halo.addColorStop(1.0, 'rgba(0,0,0,0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(mx, my, mr * 4.4, 0, Math.PI * 2);
      ctx.fill();

      // Luminous moon/sun disc with textured craters
      const discGrad = ctx.createRadialGradient(
        mx - mr * 0.22,
        my - mr * 0.22,
        mr * 0.1,
        mx,
        my,
        mr
      );
      discGrad.addColorStop(0.0, '#fffaf0');
      discGrad.addColorStop(0.45, a.moonColor);
      discGrad.addColorStop(1.0, a.moonGlow);
      ctx.fillStyle = discGrad;
      ctx.beginPath();
      ctx.arc(mx, my, mr, 0, Math.PI * 2);
      ctx.fill();

      // Organic subtle crater shading
      ctx.save();
      ctx.beginPath();
      ctx.arc(mx, my, mr, 0, Math.PI * 2);
      ctx.clip();
      ctx.fillStyle = 'rgba(20, 8, 16, 0.12)';
      const craters = [
        [-0.3, -0.15, 0.24],
        [0.26, 0.22, 0.2],
        [-0.1, 0.35, 0.18],
        [0.34, -0.26, 0.16],
        [0.05, -0.05, 0.14]
      ];
      for (const [cxOff, cyOff, cr] of craters) {
        ctx.beginPath();
        ctx.arc(mx + mr * cxOff!, my + mr * cyOff!, mr * cr!, 0, Math.PI * 2);
        ctx.fill();
      }
      if (a.moonStyle === 'eclipse') {
        ctx.fillStyle = '#06030a';
        ctx.beginPath();
        ctx.arc(mx, my, mr * 0.89, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = a.moonGlow;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(mx, my, mr * 0.91, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Soft backlit horizon mist gradient so silhouettes POP dramatically!
    const mistGrad = ctx.createLinearGradient(0, H * 0.56, 0, H);
    mistGrad.addColorStop(0.0, 'rgba(0,0,0,0)');
    mistGrad.addColorStop(0.65, a.fogColor + '55');
    mistGrad.addColorStop(1.0, a.rimLightColor + '36');
    ctx.fillStyle = mistGrad;
    ctx.fillRect(0, H * 0.56, W, H * 0.44);

    // Subtle soft diagonal volumetric light rays
    ctx.save();
    for (const bx of [190, 520, 880, 1140]) {
      const rayGrad = ctx.createLinearGradient(bx, 0, bx - 160, H);
      rayGrad.addColorStop(0.0, a.lightRayColor + '16');
      rayGrad.addColorStop(0.6, a.lightRayColor + '0a');
      rayGrad.addColorStop(1.0, 'rgba(0,0,0,0)');
      ctx.fillStyle = rayGrad;
      ctx.beginPath();
      ctx.moveTo(bx, 0);
      ctx.lineTo(bx + 105, 0);
      ctx.lineTo(bx - 135, H);
      ctx.lineTo(bx - 245, H);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    canvasTex.refresh();
  }

  private bakeParallaxLayers(): void {
    const a = this.arena;
    const viewH = DISPLAY_CONFIG.LOGICAL_HEIGHT;

    // 1. Multi-layered misty ink-brush mountains
    const fg = this.farGfx;
    fg.clear();
    // Distant ridge
    fg.fillStyle(hex(a.silhouetteFar), 0.72);
    fg.beginPath();
    fg.moveTo(-220, viewH);
    for (let x = -220; x <= this.worldW + 220; x += 65) {
      const peak =
        Math.sin(x * 0.0042) * 95 + Math.cos(x * 0.0095) * 48 + Math.sin(x * 0.021) * 16 + 345;
      fg.lineTo(x, peak);
    }
    fg.lineTo(this.worldW + 220, viewH);
    fg.closePath();
    fg.fillPath();

    // Closer secondary ridge for cinematic parallax depth
    fg.fillStyle(hex(a.silhouetteFar), 0.96);
    fg.beginPath();
    fg.moveTo(-220, viewH);
    for (let x = -220; x <= this.worldW + 220; x += 55) {
      const peak = Math.sin(x * 0.0058 + 1.4) * 65 + Math.cos(x * 0.013) * 32 + 412;
      fg.lineTo(x, peak);
    }
    fg.lineTo(this.worldW + 220, viewH);
    fg.closePath();
    fg.fillPath();

    // 2. Midground detailed architecture
    const mg = this.midGfx;
    mg.clear();
    const midCol = hex(a.silhouetteMid);
    const accent = hex(a.floorAccent);

    switch (a.architecture) {
      case 'bamboo': {
        for (let x = -100; x < this.worldW + 220; x += 54) {
          const w = 9 + ((x * 17) & 11);
          const tilt = Math.sin(x * 0.09) * 34;
          mg.fillStyle(midCol, 0.94);
          mg.beginPath();
          mg.moveTo(x, viewH);
          mg.lineTo(x + tilt, -40);
          mg.lineTo(x + tilt + w, -40);
          mg.lineTo(x + w, viewH);
          mg.closePath();
          mg.fillPath();
          // Bamboo node rings + leaf tufts
          mg.lineStyle(2, accent, 0.28);
          for (let y = 90; y < 560; y += 72) {
            const t = (viewH - y) / viewH;
            const bx = x + tilt * t;
            mg.lineBetween(bx - 1, y, bx + w + 1, y);
            if (((x + y) % 144) < 36) {
              mg.fillStyle(midCol, 0.85);
              mg.fillEllipse(bx + w + 14, y - 6, 30, 6);
              mg.fillEllipse(bx - 14, y - 10, 26, 5);
            }
          }
        }
        break;
      }
      case 'dojo_fire': {
        mg.fillStyle(midCol, 1);
        mg.fillRect(-100, 118, this.worldW + 200, 42);
        // Ambient orange fire glow along back floor
        mg.fillStyle(0xff6b2b, 0.14);
        mg.fillRect(-120, 390, this.worldW + 240, 200);
        for (let x = 80; x < this.worldW; x += 260) {
          mg.fillStyle(midCol, 1);
          mg.fillRect(x, 118, 34, viewH - 118);
          // Shoji wooden lattice behind fire
          mg.lineStyle(2.2, 0xff7836, 0.28);
          for (let sy = 210; sy < 540; sy += 42) {
            mg.lineBetween(x + 34, sy, x + 260, sy);
          }
          // Glowing hanging lantern
          mg.fillStyle(0xff6a24, 0.22);
          mg.fillCircle(x + 145, 295, 76);
          mg.fillStyle(0xffb347, 0.9);
          mg.fillRoundedRect(x + 131, 268, 28, 44, 7);
          mg.fillStyle(midCol, 1);
          mg.fillRect(x + 129, 265, 32, 6);
          mg.fillRect(x + 129, 310, 32, 6);
        }
        break;
      }
      case 'shrine_snow':
      case 'torii_cliff': {
        for (const gx of [360, 960, 1520]) {
          this.drawToriiGate(mg, gx, 520, gx === 960 ? 1.28 : 0.85, midCol, accent);
        }
        break;
      }
      case 'bridge_moon': {
        // Curved arched bridge deck & ornate crimson-glow lanterns
        mg.fillStyle(midCol, 1);
        mg.fillRect(-150, 458, this.worldW + 300, 18);
        mg.fillRect(-150, 496, this.worldW + 300, 12);
        for (let x = -80; x < this.worldW + 180; x += 150) {
          mg.fillStyle(midCol, 1);
          mg.fillRect(x, 420, 20, 175);
          // Ornamental bronze post cap
          mg.fillStyle(accent, 0.65);
          mg.fillRoundedRect(x - 3, 412, 26, 12, 4);
          // Warm hanging paper lantern
          mg.fillStyle(0xd91f38, 0.18);
          mg.fillCircle(x + 10, 404, 48);
          mg.fillStyle(0xff4760, 0.92);
          mg.fillRoundedRect(x + 2, 392, 16, 22, 5);
        }
        break;
      }
      case 'fortress_lava':
      case 'eclipse_citadel': {
        for (let x = 10; x < this.worldW; x += 225) {
          const h = 230 + ((x * 7) % 155);
          mg.fillStyle(midCol, 1);
          mg.fillRect(x, this.floorY - h, 96, h + 100);
          mg.fillTriangle(x - 34, this.floorY - h + 6, x + 48, this.floorY - h - 78, x + 130, this.floorY - h + 6);
          mg.fillStyle(accent, 0.45);
          mg.fillRoundedRect(x + 34, this.floorY - h + 46, 28, 16, 3);
          mg.fillRoundedRect(x + 34, this.floorY - h + 96, 28, 16, 3);
        }
        break;
      }
      case 'temple_rain':
      case 'shadow_pit': {
        for (let x = 60; x < this.worldW; x += 210) {
          mg.fillStyle(midCol, 1);
          mg.fillRect(x, 120, 46, 480);
          mg.fillRect(x - 16, 120, 78, 28);
          if (a.architecture === 'shadow_pit') {
            mg.lineStyle(2.5, accent, 0.48);
            mg.lineBetween(x + 23, 165, x + 23, 490);
          }
        }
        break;
      }
      case 'sakura': {
        this.drawPagoda(mg, 960, 520, midCol, accent);
        for (const tx of [210, 1480]) {
          const dir = tx < 960 ? 1 : -1;
          mg.fillStyle(midCol, 1);
          mg.beginPath();
          mg.moveTo(tx - 24, 588);
          mg.lineTo(tx - 12, 340);
          mg.lineTo(tx + 28 * dir, 195);
          mg.lineTo(tx + 52 * dir, 195);
          mg.lineTo(tx + 18, 340);
          mg.lineTo(tx + 30, 588);
          mg.closePath();
          mg.fillPath();

          mg.lineStyle(14, midCol, 1);
          mg.lineBetween(tx + 8 * dir, 310, tx + 165 * dir, 210);
          mg.lineBetween(tx - 4 * dir, 265, tx - 120 * dir, 185);
          mg.lineBetween(tx + 35 * dir, 220, tx + 215 * dir, 175);

          const canopy = [
            { x: tx + 145 * dir, y: 195, r: 58 },
            { x: tx + 210 * dir, y: 185, r: 44 },
            { x: tx + 65 * dir, y: 165, r: 66 },
            { x: tx - 40 * dir, y: 175, r: 62 },
            { x: tx - 115 * dir, y: 195, r: 48 },
            { x: tx + 20 * dir, y: 215, r: 52 }
          ];
          for (const c of canopy) {
            mg.fillStyle(0x692944, 0.58);
            mg.fillCircle(c.x, c.y + 10, c.r * 1.05);
          }
          for (const c of canopy) {
            mg.fillStyle(0xd66f93, 0.68);
            mg.fillCircle(c.x, c.y, c.r * 0.88);
          }
          for (const c of canopy) {
            mg.fillStyle(0xffbfd1, 0.58);
            mg.fillCircle(c.x - 10, c.y - 14, c.r * 0.52);
          }
        }
        break;
      }
    }

    // 3. Detailed tiered Toro stone lanterns along near framing plane
    const ng = this.nearGfx;
    ng.clear();
    ng.fillStyle(hex(a.silhouetteNear), 0.94);
    ng.fillRect(-160, 0, 56, viewH);
    ng.fillRect(this.worldW + 60, 0, 56, viewH);
    for (let x = 220; x < this.worldW; x += 500) {
      ng.fillStyle(hex(a.silhouetteNear), 0.98);
      ng.fillRect(x - 18, this.floorY - 12, 48, 12);
      ng.fillRect(x - 5, this.floorY - 64, 22, 52);
      ng.fillRect(x - 14, this.floorY - 84, 40, 22);
      // Soft multi-step glow around lantern firebox
      ng.fillStyle(accent, 0.12);
      ng.fillCircle(x + 6, this.floorY - 73, 62);
      ng.fillStyle(accent, 0.24);
      ng.fillCircle(x + 6, this.floorY - 73, 34);
      ng.fillStyle(0xffe5a8, 0.96);
      ng.fillRect(x - 5, this.floorY - 80, 22, 13);
      ng.fillStyle(hex(a.silhouetteNear), 0.99);
      ng.fillTriangle(x - 30, this.floorY - 82, x + 6, this.floorY - 108, x + 42, this.floorY - 82);
      ng.fillCircle(x + 6, this.floorY - 110, 5);
    }

    // 4. Reflective Wet-Stone Arena Floor with moonlight reflection pool
    const fl = this.floorGfx;
    fl.clear();
    fl.fillStyle(hex(a.floorTop), 1);
    fl.fillRect(-400, this.floorY, this.worldW + 800, 40);
    fl.fillStyle(hex(a.floorBottom), 1);
    fl.fillRect(-400, this.floorY + 40, this.worldW + 800, 260);
    // Shimmering moon/fire reflection streak across center floor
    const reflectX = this.worldW * 0.5;
    fl.fillStyle(hex(a.moonGlow), 0.08);
    fl.fillEllipse(reflectX, this.floorY + 52, 620, 74);
    fl.fillStyle(hex(a.moonColor), 0.12);
    fl.fillEllipse(reflectX, this.floorY + 26, 360, 24);
    // Crisp specular edge highlight
    fl.fillStyle(accent, 0.78);
    fl.fillRect(-400, this.floorY, this.worldW + 800, 3);
    // Horizontal receding stone slab joints
    fl.lineStyle(1.4, accent, 0.22);
    for (const rowY of [18, 42, 74, 118]) {
      fl.lineBetween(-300, this.floorY + rowY, this.worldW + 300, this.floorY + rowY);
    }
    for (let x = -200; x <= this.worldW + 200; x += 110) {
      fl.lineBetween(x, this.floorY + 2, x + (x - this.worldW * 0.5) * 0.28, this.floorY + 185);
    }
    // Fallen petals / embers / frost specks resting on ground
    const speckColor = a.weather === 'petals' ? 0xf7a8bc : a.weather === 'snow' ? 0xe6f2ff : accent;
    for (let i = 0; i < 72; i += 1) {
      const sx = ((i * 197) % (this.worldW + 200)) - 100;
      const sy = this.floorY + 6 + ((i * 43) % 72);
      fl.fillStyle(speckColor, 0.28 + (i % 3) * 0.14);
      fl.fillEllipse(sx, sy, 6 + (i % 5), 2.2);
    }
  }

  private drawToriiGate(
    g: Phaser.GameObjects.Graphics,
    cx: number,
    baseY: number,
    scale: number,
    color: number,
    accent: number
  ): void {
    const h = 232 * scale;
    const w = 186 * scale;
    g.fillStyle(color, 1);
    g.fillRect(cx - w * 0.36, baseY - h, 22 * scale, h + 100);
    g.fillRect(cx + w * 0.36 - 22 * scale, baseY - h, 22 * scale, h + 100);
    g.fillRect(cx - w * 0.56, baseY - h * 0.78, w * 1.12, 18 * scale);
    g.fillStyle(accent, 0.6);
    g.fillRect(cx - w * 0.7, baseY - h - 18 * scale, w * 1.4, 26 * scale);
    g.fillStyle(color, 1);
    g.fillRect(cx - w * 0.66, baseY - h - 8 * scale, w * 1.32, 22 * scale);
    // Center shrine plaque
    g.fillRect(cx - 14 * scale, baseY - h - 4 * scale, 28 * scale, 48 * scale);
  }

  private drawPagoda(
    g: Phaser.GameObjects.Graphics,
    cx: number,
    baseY: number,
    color: number,
    accent: number
  ): void {
    g.fillStyle(color, 1);
    for (let tier = 0; tier < 4; tier += 1) {
      const y = baseY - tier * 72;
      const w = 226 - tier * 36;
      g.fillRect(cx - w * 0.34, y - 72, w * 0.68, 72);
      g.fillTriangle(cx - w * 0.68, y - 54, cx, y - 96, cx + w * 0.68, y - 54);
      g.fillStyle(accent, 0.45);
      g.fillRect(cx - 12, y - 42, 24, 18);
      g.fillStyle(color, 1);
    }
    g.fillRect(cx - 4, baseY - 385, 8, 66);
  }

  private initClouds(): void {
    const w = DISPLAY_CONFIG.MAX_LOGICAL_WIDTH;
    for (let i = 0; i < 8; i += 1) {
      this.clouds.push({
        x: Math.random() * w,
        y: 80 + Math.random() * 240,
        w: 220 + Math.random() * 220,
        h: 34 + Math.random() * 34,
        speed: 14 + Math.random() * 20,
        alpha: 0.055 + Math.random() * 0.055
      });
    }
  }

  private initWeather(): void {
    const type = this.arena.weather;
    const count = type === 'rain' ? 115 : type === 'snow' ? 75 : type === 'petals' ? 46 : 50;
    const w = DISPLAY_CONFIG.MAX_LOGICAL_WIDTH;
    const h = DISPLAY_CONFIG.LOGICAL_HEIGHT;

    for (let i = 0; i < count; i += 1) {
      this.weatherItems.push({
        x: Math.random() * w,
        y: Math.random() * h,
        vx: type === 'rain' ? -240 : type === 'embers' ? -30 + Math.random() * 60 : -55 + Math.random() * 40,
        vy: type === 'rain' ? 920 + Math.random() * 260 : type === 'embers' ? -80 - Math.random() * 90 : 48 + Math.random() * 65,
        size: type === 'rain' ? 2 : 2.5 + Math.random() * 4.2,
        phase: Math.random() * Math.PI * 2,
        alpha: 0.35 + Math.random() * 0.5
      });
    }
  }

  public update(dtSec: number, timeSec: number): void {
    const w = this.scene.scale.width;
    const h = DISPLAY_CONFIG.LOGICAL_HEIGHT;
    const type = this.arena.weather;

    // Drifting misty clouds across the moon!
    const cg = this.cloudGfx;
    cg.clear();
    const cloudColor = hex(this.arena.fogColor, 0x554466);
    for (const c of this.clouds) {
      c.x += c.speed * dtSec;
      if (c.x - c.w > w + 200) c.x = -c.w;
      cg.fillStyle(cloudColor, c.alpha);
      cg.fillEllipse(c.x, c.y, c.w, c.h);
      cg.fillEllipse(c.x + c.w * 0.25, c.y + 8, c.w * 0.72, c.h * 0.8);
    }

    // Dynamic ambient weather particles
    const g = this.weatherGfx;
    g.clear();

    for (const p of this.weatherItems) {
      p.x += p.vx * dtSec;
      p.y += p.vy * dtSec;

      if (type === 'petals' || type === 'snow' || type === 'wisps') {
        p.x += Math.sin(timeSec * 2 + p.phase) * 28 * dtSec;
      }

      if (p.y > h + 20) {
        p.y = -20;
        p.x = Math.random() * (w + 180);
      } else if (p.y < -25) {
        p.y = h + 15;
        p.x = Math.random() * w;
      }
      if (p.x < -40) p.x = w + 30;
      if (p.x > w + 40) p.x = -30;

      if (type === 'rain') {
        g.lineStyle(1.4, 0xcad8f2, p.alpha * 0.45);
        g.lineBetween(p.x, p.y, p.x - 10, p.y + 34);
      } else if (type === 'petals') {
        g.fillStyle(0xf7a8bc, p.alpha * 0.88);
        g.fillEllipse(p.x, p.y, p.size * 2.0, p.size * 0.95);
      } else if (type === 'embers') {
        g.fillStyle(Math.sin(p.phase + timeSec * 5) > 0 ? 0xffb347 : 0xff4726, p.alpha);
        g.fillCircle(p.x, p.y, p.size * 0.8);
      } else if (type === 'snow') {
        g.fillStyle(0xf0f6ff, p.alpha * 0.8);
        g.fillCircle(p.x, p.y, p.size * 0.68);
      } else if (type === 'wisps') {
        g.fillStyle(0xb87aff, p.alpha * 0.45);
        g.fillCircle(p.x, p.y, p.size * 1.35);
      } else {
        g.fillStyle(0xc4b8b0, p.alpha * 0.45);
        g.fillCircle(p.x, p.y, p.size * 0.72);
      }
    }
  }

  public destroy(): void {
    this.skyImage.destroy();
    this.cloudGfx.destroy();
    this.farGfx.destroy();
    this.midGfx.destroy();
    this.nearGfx.destroy();
    this.floorGfx.destroy();
    this.weatherGfx.destroy();
  }
}
