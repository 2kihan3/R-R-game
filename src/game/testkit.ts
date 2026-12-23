/**
 * 测试与模拟共用的工具。不属于运行时逻辑。
 */
import { buildBattleConfig } from './battle.ts';
import { deriveMods } from './cards.ts';
import { DEMO_ENEMIES, DEMO_WAVES, STARTER_LINEUP } from './content.ts';
import { SEAT_IDS, STAGE_HP } from './config.ts';
import { refreshStats, spawnEnemyAt, startRun, step } from './run.ts';
import type { BattleConfig, CardId, Enemy, EnemyKind, GameEvent, RunState, SeatId, WaveConfig } from './types.ts';

/**
 * Demo 基线快照：初始五人 Lv.1、无羁绊、Demo 敌人与波次。
 * 现有回归测试都跑在这份快照上，保证重构前后数值不变。
 */
export function demoConfig(): BattleConfig {
  const base = buildBattleConfig('underground', STARTER_LINEUP, () => 1);
  return { ...base, bonds: [], enemies: DEMO_ENEMIES, waves: DEMO_WAVES, stageHp: STAGE_HP };
}

/** 一只很晚才出的怪，让受控局面不会因为清场而进入选卡。 */
export function holdWave(): WaveConfig {
  return {
    index: 1,
    name: 'test',
    spawns: [{ time: 99999, kind: 'normal', lane: 'center', offsetX: 0 }],
    preview: '',
  };
}

/** 开一局 Demo 基线并换成指定波次，默认是一个不会清场的波次。 */
export function arena(seed = 1, waves: readonly WaveConfig[] = [holdWave()], config = demoConfig()): RunState {
  return startRun({ ...config, waves }, seed).run;
}

/** 放一只怪。y 传很大的负数可以让它在测试期间到不了舞台。 */
export function put(run: RunState, kind: EnemyKind, x: number, y: number, hp?: number): Enemy {
  const e = spawnEnemyAt(run, kind, x, y);
  if (hp !== undefined) {
    e.hp = hp;
    e.maxHp = hp;
  }
  return e;
}

/** 只让指定席位行动，其他人冷却拉满。 */
export function only(run: RunState, ...seats: SeatId[]): void {
  for (const seat of SEAT_IDS) run.musicians[seat].cooldown = seats.includes(seat) ? 0 : 99999;
}

/** 直接把卡发给本局，走和正式选牌一样的数值重算。 */
export function grant(run: RunState, ...cards: CardId[]): void {
  for (const card of cards) run.chosen.push({ wave: 1, card });
  run.pool = run.pool.filter((c) => !cards.includes(c));
  run.mods = deriveMods(run.chosen.map((c) => c.card));
  refreshStats(run);
}

export function advance(run: RunState, seconds: number): GameEvent[] {
  const out: GameEvent[] = [];
  const n = Math.round(seconds * 60);
  for (let i = 0; i < n; i++) out.push(...step(run));
  return out;
}

export function steps(run: RunState, n: number): GameEvent[] {
  const out: GameEvent[] = [];
  for (let i = 0; i < n; i++) out.push(...step(run));
  return out;
}

export function hits(events: readonly GameEvent[], source?: SeatId) {
  return events.filter(
    (e): e is Extract<GameEvent, { type: 'hit' }> => e.type === 'hit' && (source === undefined || e.source === source),
  );
}

export function ofType<T extends GameEvent['type']>(events: readonly GameEvent[], type: T) {
  return events.filter((e): e is Extract<GameEvent, { type: T }> => e.type === type);
}

export function approx(actual: number, expected: number, eps = 1e-9): void {
  if (Math.abs(actual - expected) > eps) {
    throw new Error(`期望 ${expected}，实际 ${actual}（差 ${Math.abs(actual - expected)}）`);
  }
}

/** 可比较的局内快照，用于重放一致性。 */
export function snapshot(run: RunState): string {
  return JSON.stringify({
    phase: run.phase,
    wave: run.wave,
    waveTime: run.waveTime,
    stageHp: run.stageHp,
    nextSpawn: run.nextSpawn,
    enemies: run.enemies.map((e) => [e.id, e.x, e.y, e.hp, e.alive, e.atStage, e.markRemaining, e.slowRemaining]),
    musicians: SEAT_IDS.map((seat) => {
      const m = run.musicians[seat];
      return [m.seat, m.characterId, m.cooldown, m.buffCharges, m.soloCounter, m.twinGuitarReady, m.stats];
    }),
    chosen: run.chosen,
    hand: run.hand,
    rngCards: run.rngCards.s,
    rngDrums: run.rngDrums.s,
    stats: run.stats,
  });
}
