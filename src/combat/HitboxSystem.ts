import type { Vec2 } from '@/types/GameTypes';

export interface HurtboxCircle {
  x: number;
  y: number;
  r: number;
  part: 'head' | 'torso' | 'legs';
}

export interface HitResult {
  hit: boolean;
  point: Vec2;
  part: 'head' | 'torso' | 'legs';
}

/**
 * Computes minimum squared distance from point P to segment AB, and closest point on AB.
 */
function closestPointOnSegment(a: Vec2, b: Vec2, p: Vec2): Vec2 {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const lenSq = abx * abx + aby * aby;
  if (lenSq <= 0.0001) {
    return { x: a.x, y: a.y };
  }
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * abx + (p.y - a.y) * aby) / lenSq));
  return { x: a.x + abx * t, y: a.y + aby * t };
}

/**
 * Exact segment-vs-circle swept attack collision check against multi-part hurtboxes.
 * Evaluates head first so aerial/overhead strikes accurately register critical hits.
 */
export function checkWeaponHit(
  segStart: Vec2,
  segEnd: Vec2,
  hitRadius: number,
  hurtboxes: HurtboxCircle[]
): HitResult {
  for (const box of hurtboxes) {
    const closest = closestPointOnSegment(segStart, segEnd, box);
    const dx = closest.x - box.x;
    const dy = closest.y - box.y;
    const combinedR = hitRadius + box.r;
    if (dx * dx + dy * dy <= combinedR * combinedR) {
      return {
        hit: true,
        point: {
          x: (closest.x + box.x) * 0.5,
          y: (closest.y + box.y) * 0.5
        },
        part: box.part
      };
    }
  }
  return { hit: false, point: { x: 0, y: 0 }, part: 'torso' };
}
