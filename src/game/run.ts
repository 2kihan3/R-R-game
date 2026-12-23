import {
  ACTION_ORDER,
  BOND_EFFECTS,
  CARD_EFFECTS,
  DRUM_CANDIDATES,
  LANE_X,
  SEAT_IDS,
  SPAWN_Y,
  STAGE_Y,
  STEP_HZ,
} from './config.ts';
import { ALL_CARD_IDS, deriveMods, drawHand } from './cards.ts';
import { effectiveStats } from './battle.ts';
import { createRng, nextInt } from './rng.ts';
import { frontMost, hasAlive, nearestOther, nearestOthers } from './targeting.ts';
import type {
  BattleConfig,
  Enemy,
  EnemyKind,
  GameEvent,
  HitVia,
  MusicianState,
  SeatId,
  RunState,
  SpawnSpec,
  WaveConfig,
} from './types.ts';

const DT = 1 / STEP_HZ;
const EPS = 1e-9;

type StateFor<S extends SeatId> = Extract<MusicianState, { seat: S }>;

/** 按席位取状态，并把数值类型收窄到该席位。 */
function at<S extends SeatId>(run: RunState, seat: S): StateFor<S> {
  return run.musicians[seat] as StateFor<S>;
}

// ---- 建局 ----

/** 开局 seed。固定 seed 传入 startRun 即可重放。 */
export function createSeed(): number {
  return ((Date.now() & 0xffffffff) ^ Math.floor(Math.random() * 0xffffffff)) >>> 0;
}

function makeMusicians(config: Readonly<BattleConfig>): Record<SeatId, MusicianState> {
  const mods = deriveMods([]);
  const m = {} as Record<SeatId, MusicianState>;
  for (const seat of SEAT_IDS) {
    const base = config.musicians[seat];
    m[seat] = {
      seat,
      characterId: base.characterId,
      cooldown: 0,
      buffCharges: 0,
      soloCounter: 0,
      twinGuitarReady: false,
      stats: effectiveStats(base, config.bonds, mods),
    } as MusicianState;
  }
  return m;
}

/** 用开局快照建一局。快照由 buildBattleConfig 生成，整局只读。 */
export function startRun(config: Readonly<BattleConfig>, seed: number): { run: RunState; events: GameEvent[] } {
  const run: RunState = {
    seed,
    phase: 'battle',
    pauseReason: null,
    config,
    wave: 1,
    waveTime: 0,
    runTime: 0,
    stageHp: config.stageHp,
    enemies: [],
    musicians: makeMusicians(config),
    mods: deriveMods([]),
    chosen: [],
    pool: [...ALL_CARD_IDS],
    hand: null,
    nextSpawn: 0,
    nextEnemyId: 1,
    spawnCounter: 0,
    stats: { damageDealt: 0, kills: 0, stageDamageTaken: 0, drumGrants: 0 },
    rngCards: createRng(seed ^ 0x9e3779b9),
    rngDrums: createRng(seed ^ 0x85ebca6b),
  };
  return { run, events: [{ type: 'waveStart', wave: 1 }] };
}

export function getWave(run: RunState): WaveConfig {
  return run.config.waves[run.wave - 1];
}

/** 乐手当前的有效演奏间隔，鼓手受「双踩」影响。 */
export function intervalOf(run: RunState, seat: SeatId): number {
  return run.musicians[seat].stats.interval;
}

/** 直接放一只怪到指定位置，测试和正式出怪共用。 */
export function spawnEnemyAt(run: RunState, kind: EnemyKind, x: number, y: number): Enemy {
  const cfg = run.config.enemies[kind];
  const e: Enemy = {
    id: run.nextEnemyId++,
    kind,
    x,
    y,
    hp: cfg.hp,
    maxHp: cfg.hp,
    alive: true,
    atStage: false,
    attackTimer: 0,
    markRemaining: 0,
    slowRemaining: 0,
    spawnOrder: run.spawnCounter++,
  };
  run.enemies.push(e);
  return e;
}

function spawnFromSpec(run: RunState, spec: SpawnSpec, events: GameEvent[]): void {
  const e = spawnEnemyAt(run, spec.kind, LANE_X[spec.lane] + spec.offsetX, SPAWN_Y);
  events.push({ type: 'spawn', enemyId: e.id, kind: e.kind, x: e.x, y: e.y });
}

// ---- 玩家动作 ----

/** 只在战斗中生效。切后台时沿用同一个暂停态，回来后由玩家手动继续。 */
export function pause(run: RunState, reason: 'user' | 'background' = 'user'): GameEvent[] {
  if (run.phase === 'battle') {
    run.phase = 'paused';
    run.pauseReason = reason;
  }
  return [];
}

export function resume(run: RunState): GameEvent[] {
  if (run.phase === 'paused') {
    run.phase = 'battle';
    run.pauseReason = null;
  }
  return [];
}

/** 按当前已选卡重算五个席位的有效数值。 */
export function refreshStats(run: RunState): void {
  for (const seat of SEAT_IDS) {
    run.musicians[seat].stats = effectiveStats(run.config.musicians[seat], run.config.bonds, run.mods);
  }
}

/** 每手只提交一次。 */
export function chooseCard(run: RunState, handIndex: number): GameEvent[] {
  if (run.phase !== 'card' || run.hand === null) return [];
  const card = run.hand[handIndex];
  if (card === undefined) return [];

  run.chosen.push({ wave: run.wave, card });
  run.pool = run.pool.filter((c) => c !== card);
  run.mods = deriveMods(run.chosen.map((c) => c.card));
  refreshStats(run);
  run.hand = null;
  run.wave += 1;
  run.waveTime = 0;
  run.nextSpawn = 0;
  run.phase = 'battle';
  return [{ type: 'cardChosen', card }, { type: 'waveStart', wave: run.wave }];
}

// ---- 单步结算 ----

/** 被减速的怪，移动和贴台后的攻台计时都按这个倍率放慢。 */
function speedFactor(run: RunState, e: Enemy): number {
  return e.slowRemaining > 0 ? 1 - at(run, 'special').stats.slowAmount : 1;
}

/**
 * 推进一步。顺序：出怪 → 移动 → 乐手演奏（Bass、鼓手、主音、节奏、特殊乐器）
 * → 移除死亡 → 存活怪攻台 → 状态计时 → 胜负与波次结算。
 */
export function step(run: RunState): GameEvent[] {
  if (run.phase !== 'battle') return [];
  const events: GameEvent[] = [];
  run.waveTime += DT;
  run.runTime += DT;
  const wave = getWave(run);

  while (run.nextSpawn < wave.spawns.length && wave.spawns[run.nextSpawn].time <= run.waveTime + EPS) {
    spawnFromSpec(run, wave.spawns[run.nextSpawn], events);
    run.nextSpawn += 1;
  }

  for (const e of run.enemies) {
    if (!e.alive || e.atStage) continue;
    const cfg = run.config.enemies[e.kind];
    e.y += cfg.speed * speedFactor(run, e) * DT;
    const stopY = STAGE_Y - cfg.radius;
    if (e.y >= stopY - EPS) {
      e.y = stopY;
      e.atStage = true;
      e.attackTimer = cfg.attackInterval;
    }
  }

  for (const seat of ACTION_ORDER) act(run, seat, events);

  if (run.enemies.some((e) => !e.alive)) run.enemies = run.enemies.filter((e) => e.alive);

  for (const e of run.enemies) {
    if (!e.atStage) continue;
    e.attackTimer -= DT * speedFactor(run, e);
    if (e.attackTimer <= EPS) {
      const cfg = run.config.enemies[e.kind];
      // 重置用未缩放的间隔；每步按减速倍率递减，所以被减速的怪攻台同样变慢。
      e.attackTimer += cfg.attackInterval;
      let damage = cfg.damage;
      // Grunge 羁绊：带 Bass 标记的敌人对舞台的单次伤害打折。
      if (e.markRemaining > 0 && run.config.bonds.includes('grunge')) damage *= BOND_EFFECTS.grungeMarkedStageDamage;
      // 只统计实际扣掉的耐久，最后一击不把溢出部分算进承伤。
      const applied = Math.min(damage, Math.max(0, run.stageHp));
      run.stageHp -= applied;
      run.stats.stageDamageTaken += applied;
      events.push({ type: 'stageHit', enemyId: e.id, amount: applied });
    }
  }

  for (const e of run.enemies) {
    if (e.markRemaining > 0) e.markRemaining = Math.max(0, e.markRemaining - DT);
    if (e.slowRemaining > 0) e.slowRemaining = Math.max(0, e.slowRemaining - DT);
  }

  if (run.stageHp <= EPS) {
    run.stageHp = 0;
    run.phase = 'lost';
    events.push({ type: 'lose' });
    return events;
  }

  if (run.nextSpawn >= wave.spawns.length && run.enemies.length === 0) {
    events.push({ type: 'waveClear', wave: run.wave });
    if (run.wave >= run.config.waves.length) {
      run.phase = 'won';
      events.push({ type: 'win' });
    } else {
      run.hand = drawHand(run.pool, run.rngCards);
      run.phase = 'card';
      events.push({ type: 'cardOffered', cards: [...run.hand] });
    }
  }
  return events;
}

// ---- 乐手演奏 ----

/** 消耗一次鼓手强化，返回这次演奏是否带强化。 */
function consumeBuff(m: MusicianState, events: GameEvent[]): boolean {
  if (m.buffCharges <= 0) return false;
  m.buffCharges -= 1;
  events.push({ type: 'buffConsume', musician: m.seat });
  return true;
}

/** 结算一次直接伤害。返回是否由这一击击杀。 */
function dealDamage(
  run: RunState,
  source: SeatId,
  target: Enemy,
  base: number,
  empowered: boolean,
  via: HitVia,
  events: GameEvent[],
  extraMult = 1,
): boolean {
  // 养成与局内加法已在有效数值里，这里依次叠鼓手强化、标记、推弦，最后是条件倍率。
  let mult = empowered ? 1 + at(run, 'drums').stats.empowerAmp : 1;
  if (target.markRemaining > 0) mult *= 1 + at(run, 'bass').stats.markAmp;
  mult *= extraMult;
  if (target.kind === 'tank' || target.kind === 'elite') {
    if (run.config.bonds.includes('metal')) mult *= BOND_EFFECTS.metalHeavyDamage;
    if (source === 'lead') mult *= at(run, 'lead').stats.heavyBonus;
  }
  const amount = base * mult;
  const applied = Math.min(amount, Math.max(0, target.hp));
  target.hp -= amount;
  run.stats.damageDealt += applied;
  events.push({ type: 'hit', source, enemyId: target.id, amount, x: target.x, y: target.y, empowered, via });
  if (target.hp <= EPS) {
    target.hp = 0;
    target.alive = false;
    run.stats.kills += 1;
    events.push({ type: 'kill', enemyId: target.id, kind: target.kind, x: target.x, y: target.y });
    return true;
  }
  return false;
}

function applyMark(e: Enemy, duration: number, events: GameEvent[]): void {
  // 同类标记刷新时长，已有更长的保留。
  e.markRemaining = Math.max(e.markRemaining, duration);
  events.push({ type: 'mark', enemyId: e.id, duration: e.markRemaining });
}

function applySlow(e: Enemy, duration: number, events: GameEvent[]): void {
  // 重复减速取较长剩余时间。
  e.slowRemaining = Math.max(e.slowRemaining, duration);
  events.push({ type: 'slow', enemyId: e.id, duration: e.slowRemaining });
}

function act(run: RunState, seat: SeatId, events: GameEvent[]): void {
  const m = run.musicians[seat];
  if (m.cooldown > 0) m.cooldown = Math.max(0, m.cooldown - DT);
  if (m.cooldown > EPS) return;

  if (seat === 'drums') {
    // 鼓手不需要目标，但空场时到期后要等到有活怪才发放。不消耗、不重置。
    if (!hasAlive(run)) return;
    const d = at(run, 'drums');
    const to = DRUM_CANDIDATES[nextInt(run.rngDrums, DRUM_CANDIDATES.length)];
    const mate = run.musicians[to];
    // 重复抽中同一人：刷新到较大值，不叠加。
    mate.buffCharges = Math.max(mate.buffCharges, run.mods.drums.charges);
    run.stats.drumGrants += 1;
    events.push({ type: 'drumGrant', to, charges: mate.buffCharges });
    m.cooldown = d.stats.interval;
    return;
  }

  // 攻击与控场要有一个最前方目标。空场不出手：不消耗、不重置。
  const target = frontMost(run);
  if (target === null) return;

  const empowered = consumeBuff(m, events);

  switch (seat) {
    case 'bass': {
      const s = at(run, 'bass').stats;
      const markDuration = s.markDuration + (empowered && run.mods.rhythmSection ? CARD_EFFECTS.rhythmSectionMarkBonus : 0);
      dealDamage(run, 'bass', target, s.damage, empowered, 'main', events);
      if (target.alive) applyMark(target, markDuration, events);
      if (run.mods.bass.syncopation) {
        const other = nearestOther(run, target);
        if (other) applyMark(other, markDuration, events);
      }
      break;
    }
    case 'lead': {
      const s = at(run, 'lead').stats;
      const bend = (t: Enemy) => (run.mods.lead.bend && t.markRemaining > 0 ? CARD_EFFECTS.bendMult : 1);
      m.soloCounter += 1;
      let killed = dealDamage(run, 'lead', target, s.damage, empowered, 'main', events, bend(target));
      if (run.mods.lead.solo && m.soloCounter % CARD_EFFECTS.soloEvery === 0) {
        const second = target.alive ? target : frontMost(run);
        if (second) killed = dealDamage(run, 'lead', second, s.damage, empowered, 'solo', events, bend(second)) || killed;
      }
      if (killed && run.mods.twinGuitars) run.musicians.rhythm.twinGuitarReady = true;
      break;
    }
    case 'rhythm': {
      const s = at(run, 'rhythm').stats;
      dealDamage(run, 'rhythm', target, s.damage, empowered, 'main', events);
      const count = s.spreadCount + (m.twinGuitarReady ? CARD_EFFECTS.twinGuitarsExtra : 0);
      m.twinGuitarReady = false;
      for (const other of nearestOthers(run, target, s.spreadRadius, count)) {
        dealDamage(run, 'rhythm', other, s.spreadDamage, empowered, 'spread', events);
      }
      break;
    }
    case 'special': {
      const s = at(run, 'special').stats;
      const duration = s.slowDuration * (empowered ? 1 + at(run, 'drums').stats.empowerAmp : 1);
      applySlow(target, duration, events);
      for (const other of nearestOthers(run, target, s.slowRadius, s.slowCount)) {
        applySlow(other, duration, events);
      }
      break;
    }
  }

  m.cooldown = intervalOf(run, seat);
}

/** 已选卡的精简快照，写技术日志用。 */
export function chosenSummary(run: RunState): string {
  return run.chosen.map((c) => `W${c.wave}:${c.card}`).join(' ');
}
