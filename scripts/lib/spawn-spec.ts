/**
 * 调参用的出怪表速记：--spawns "0:1:0:elite:center+2:4:0.4:fast:left:6"
 * 每段是 起点:数量:间隔:种类:车道[:左右错位]，多段用 + 连接。写法与 content.ts 里的 line() 一致。
 */
import type { EnemyKind, SpawnSpec } from '../../src/game/types.ts';

const KINDS: readonly EnemyKind[] = ['normal', 'fast', 'tank', 'elite'];
const LANES: readonly SpawnSpec['lane'][] = ['left', 'center', 'right'];

export function parseSpawns(spec: string): SpawnSpec[] {
  return spec.split('+').flatMap((seg) => {
    const [start, count, gap, kind, lane, jitter] = seg.split(':');
    if (!kind || !(KINDS as readonly string[]).includes(kind) || !lane || !(LANES as readonly string[]).includes(lane)) {
      throw new Error(`无法解析出怪段 ${seg}`);
    }
    const j = Number(jitter ?? 0);
    return Array.from({ length: Number(count) }, (_, i) => ({
      time: Number(start) + i * Number(gap),
      kind: kind as EnemyKind,
      lane: lane as SpawnSpec['lane'],
      offsetX: j === 0 ? 0 : i % 2 === 0 ? -j : j,
    }));
  });
}
