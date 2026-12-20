export interface VerletNode {
  x: number;
  y: number;
  px: number;
  py: number;
}

/**
 * Lightweight Verlet chain used for flowing headbands, sashes, and Ronin capes.
 * Zero allocations per frame after construction.
 */
export class VerletChain {
  public readonly nodes: VerletNode[];
  private readonly segmentLength: number;
  private readonly gravityY: number;
  private readonly damping: number;

  constructor(count: number, segmentLength: number, gravityY = 620, damping = 0.94) {
    this.segmentLength = segmentLength;
    this.gravityY = gravityY;
    this.damping = damping;
    this.nodes = [];
    for (let i = 0; i < count; i += 1) {
      this.nodes.push({ x: 0, y: i * segmentLength, px: 0, py: i * segmentLength });
    }
  }

  public reset(anchorX: number, anchorY: number, facing: number): void {
    for (let i = 0; i < this.nodes.length; i += 1) {
      const node = this.nodes[i];
      if (!node) continue;
      node.x = anchorX - facing * i * this.segmentLength * 0.65;
      node.y = anchorY + i * this.segmentLength * 0.72;
      node.px = node.x;
      node.py = node.y;
    }
  }

  public update(
    anchorX: number,
    anchorY: number,
    windX: number,
    windY: number,
    dtSec: number,
    floorY: number
  ): void {
    const first = this.nodes[0];
    if (!first) return;

    first.x = anchorX;
    first.y = anchorY;
    first.px = anchorX;
    first.py = anchorY;

    if (!Number.isFinite(anchorX) || !Number.isFinite(anchorY) || !Number.isFinite(dtSec)) {
      return;
    }

    const safeDt = Math.max(0.001, Math.min(0.04, dtSec));
    const dtSq = safeDt * safeDt;

    for (let i = 1; i < this.nodes.length; i += 1) {
      const n = this.nodes[i];
      if (!n) continue;
      if (!Number.isFinite(n.x) || !Number.isFinite(n.y)) {
        n.x = anchorX;
        n.y = anchorY + i * this.segmentLength;
        n.px = n.x;
        n.py = n.y;
        continue;
      }
      const vx = Math.max(-45, Math.min(45, (n.x - n.px) * this.damping));
      const vy = Math.max(-45, Math.min(45, (n.y - n.py) * this.damping));
      n.px = n.x;
      n.py = n.y;
      n.x += vx + Math.max(-1200, Math.min(1200, windX)) * dtSq;
      n.y += vy + (this.gravityY + Math.max(-800, Math.min(800, windY))) * dtSq;
      if (n.y > floorY - 2) {
        n.y = floorY - 2;
      }
    }

    // Distance constraint iterations
    for (let iter = 0; iter < 3; iter += 1) {
      first.x = anchorX;
      first.y = anchorY;
      for (let i = 0; i < this.nodes.length - 1; i += 1) {
        const a = this.nodes[i];
        const b = this.nodes[i + 1];
        if (!a || !b) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.hypot(dx, dy) || 0.0001;
        const diff = (dist - this.segmentLength) / dist;
        if (i === 0) {
          b.x -= dx * diff;
          b.y -= dy * diff;
        } else {
          const half = diff * 0.5;
          a.x += dx * half;
          a.y += dy * half;
          b.x -= dx * half;
          b.y -= dy * half;
        }
      }
    }
  }
}
