import { STAGE_Y } from './config.ts';
import type { Enemy, RunState } from './types.ts';

interface Point {
  x: number;
  y: number;
}

function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/**
 * 统一的选敌规则：存活且离舞台边缘最近的怪物。同距时取先生成的。
 * 每次演奏开始时调用，已死亡的自然不在范围内。
 */
export function frontMost(run: RunState): Enemy | null {
  let best: Enemy | null = null;
  for (const e of run.enemies) {
    if (!e.alive) continue;
    if (best === null) {
      best = e;
    } else if (e.y > best.y + 1e-9) {
      best = e;
    } else if (Math.abs(e.y - best.y) <= 1e-9 && e.spawnOrder < best.spawnOrder) {
      best = e;
    }
  }
  return best;
}

export function hasAlive(run: RunState): boolean {
  return run.enemies.some((e) => e.alive);
}

/**
 * 主目标附近（以主目标为圆心）最近的 count 只其他怪，按距离升序，超出 radius 的不算。
 * 距离相同的按生成顺序。
 */
export function nearestOthers(run: RunState, target: Enemy, radius: number, count: number): Enemy[] {
  const candidates: { e: Enemy; d: number }[] = [];
  for (const e of run.enemies) {
    if (!e.alive || e === target) continue;
    const d = distance(e, target);
    if (d <= radius + 1e-9) candidates.push({ e, d });
  }
  candidates.sort((a, b) => a.d - b.d || a.e.spawnOrder - b.e.spawnOrder);
  return candidates.slice(0, count).map((c) => c.e);
}

/** 离主目标最近的一只其他怪，不限半径。 */
export function nearestOther(run: RunState, target: Enemy): Enemy | null {
  const list = nearestOthers(run, target, Number.POSITIVE_INFINITY, 1);
  return list[0] ?? null;
}

/** 台边纵向距离，供测试和呈现使用。 */
export function distanceToStage(e: Enemy): number {
  return STAGE_Y - e.y;
}
