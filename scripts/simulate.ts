/**
 * 数值模拟：按关卡、阵容、等级和策略跑整局，走和实战相同的开局入口（buildBattleConfig → startRun → step）。
 * 用法：
 *   npm run simulate -- --stage 1 --level 1 --seeds 200
 *   npm run simulate -- --stage all --lineup liexian,houqiang,dipin,kuaipai,wujian
 * 临时覆盖（不改源码）：
 *   --set enemy.elite.hp=520 --set char.liexian.damage=16 --set effect.bendMult=1.3 --stage-hp 120
 * 临时替换某一波的出怪表（对照编排用）：
 *   --wave 6 --spawns "0:1:0:elite:center+2:4:0.4:fast:left:6+7:4:0.4:fast:right:6"
 */
import {
  CARD_EFFECTS,
  CHARACTERS,
  SEAT_IDS,
  STAGES,
  STAGE_Y,
  STARTER_LINEUP,
  buildBattleConfig,
  chooseCard,
  startRun,
  step,
} from '../src/game/index.ts';
import type {
  BattleConfig,
  CardId,
  CharacterId,
  EnemyConfig,
  EnemyKind,
  SeatId,
  SpawnSpec,
  StageId,
} from '../src/game/types.ts';
import { parseSpawns } from './lib/spawn-spec.ts';

// ---- 策略 ----

type Strategy = { name: string; pick: (hand: readonly CardId[]) => number };

const byPriority = (...order: CardId[]): Strategy['pick'] => (hand) => {
  for (const c of order) {
    const i = hand.indexOf(c);
    if (i >= 0) return i;
  }
  return 0;
};

const STRATEGIES: Strategy[] = [
  { name: '总选第一张', pick: () => 0 },
  { name: '总选第二张', pick: () => 1 },
  { name: '总选第三张', pick: () => 2 },
  {
    name: '前排爆发',
    pick: byPriority('lead_solo', 'drums_double_kick', 'lead_bend', 'drums_fill', 'bass_slap', 'synergy_twin_guitars'),
  },
  {
    name: '范围控场',
    pick: byPriority('rhythm_power_chord', 'rhythm_wide_sweep', 'special_sustain', 'special_stacked_chord', 'bass_syncopation', 'drums_double_kick'),
  },
  {
    name: '标记集火',
    pick: byPriority('bass_slap', 'lead_bend', 'bass_syncopation', 'synergy_rhythm_section', 'drums_double_kick', 'lead_solo'),
  },
];

// ---- 参数 ----

const args = process.argv.slice(2);
const opt = (name: string): string | undefined => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const SEEDS = Number(opt('--seeds') ?? 200);
const LEVEL = Number(opt('--level') ?? 1);
const stageArg = opt('--stage') ?? '1';
const stageHpArg = opt('--stage-hp');
const onlyNames = opt('--strategies')?.split(',');

const ENEMY_KINDS: readonly EnemyKind[] = ['normal', 'fast', 'tank', 'elite'];
const isEnemyKind = (v: string): v is EnemyKind => (ENEMY_KINDS as readonly string[]).includes(v);

function parseLineup(raw: string | undefined): Record<SeatId, CharacterId> {
  if (!raw) return { ...STARTER_LINEUP };
  const ids = raw.split(',');
  const lineup = {} as Record<SeatId, CharacterId>;
  SEAT_IDS.forEach((seat, i) => {
    const id = ids[i] as CharacterId;
    if (!id || !(id in CHARACTERS) || CHARACTERS[id].seat !== seat) throw new Error(`--lineup 第 ${i + 1} 位应为 ${seat} 席位的角色`);
    lineup[seat] = id;
  });
  return lineup;
}

const lineup = parseLineup(opt('--lineup'));

const stages: readonly StageId[] =
  stageArg === 'all' ? STAGES.map((s) => s.id) : [STAGES[Number(stageArg) - 1]?.id ?? STAGES[0].id];

const enemyOverrides: Partial<Record<EnemyKind, Partial<EnemyConfig>>> = {};
const charOverrides: Partial<Record<CharacterId, Record<string, number>>> = {};

// 可重复写多组 --wave N --spawns "…"，一次对照多波编排。
const wavePatches: { index: number; spawns: SpawnSpec[] }[] = [];
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--wave' && args[i + 2] === '--spawns' && args[i + 3]) {
    wavePatches.push({ index: Number(args[i + 1]), spawns: parseSpawns(args[i + 3]) });
  }
}

for (const item of args.flatMap((a, i) => (a === '--set' ? [args[i + 1]] : []))) {
  const eq = item.lastIndexOf('=');
  const parts = item.slice(0, eq).split('.');
  const value = Number(item.slice(eq + 1));
  const [group, id, field] = parts;
  if (group === 'enemy' && parts.length === 3 && isEnemyKind(id) && field in STAGES[0].enemies[id] && Number.isFinite(value)) {
    (enemyOverrides[id] ??= {})[field as keyof EnemyConfig] = value as never;
  } else if (group === 'char' && parts.length === 3 && id in CHARACTERS && Number.isFinite(value)) {
    (charOverrides[id as CharacterId] ??= {})[field] = value;
  } else if (group === 'effect' && parts.length === 2 && id in CARD_EFFECTS && Number.isFinite(value)) {
    (CARD_EFFECTS as unknown as Record<string, number>)[id] = value;
  } else {
    throw new Error(`无法解析 --set ${item}`);
  }
}

// ---- 模拟 ----

interface WaveStat {
  dmg: number;
  maxAlive: number;
  closest: number;
  seconds: number;
}

const configCache = new Map<StageId, BattleConfig>();

function configFor(stageId: StageId): BattleConfig {
  const hit = configCache.get(stageId);
  if (hit) return hit;
  const cfg = buildBattleConfig(stageId, lineup, () => LEVEL, {
    enemies: enemyOverrides,
    stageHp: stageHpArg ? Number(stageHpArg) : undefined,
  });
  // 角色数值覆盖直接写进快照。
  const musicians = { ...cfg.musicians };
  for (const seat of SEAT_IDS) {
    const m = musicians[seat];
    const o = charOverrides[m.characterId];
    if (o) musicians[seat] = { ...m, stats: { ...m.stats, ...o } } as typeof m;
  }
  const full = { ...cfg, musicians };
  if (wavePatches.length) {
    const waves = cfg.waves.map((w, i) => {
      const patch = wavePatches.find((p) => p.index === i + 1);
      return patch ? { ...w, name: `调参第${patch.index}波`, spawns: patch.spawns, preview: '' } : w;
    });
    const patched = { ...full, waves };
    configCache.set(stageId, patched);
    return patched;
  }
  configCache.set(stageId, full);
  return full;
}

function simulate(seed: number, stageId: StageId, strategy: Strategy) {
  const run = startRun(configFor(stageId), seed).run;
  const perWave: WaveStat[] = run.config.waves.map(() => ({ dmg: 0, maxAlive: 0, closest: Infinity, seconds: 0 }));
  let n = 0;
  while (run.phase !== 'won' && run.phase !== 'lost' && n < 60 * 600) {
    const ev = step(run);
    n += 1;
    const w = perWave[run.wave - 1];
    for (const e of ev) {
      if (e.type === 'stageHit') w.dmg += e.amount;
      if (e.type === 'waveClear') w.seconds = run.waveTime;
      if (e.type === 'cardOffered' && run.hand) chooseCard(run, strategy.pick(run.hand));
    }
    w.maxAlive = Math.max(w.maxAlive, run.enemies.length);
    for (const e of run.enemies) w.closest = Math.min(w.closest, STAGE_Y - e.y);
  }
  return { phase: run.phase, wave: run.wave, seconds: run.runTime, stageHp: run.stageHp, perWave };
}

// ---- 输出 ----

const fmt = (v: number, d = 1) => v.toFixed(d);
const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const pad = (s: string, n: number) => (s.length >= n ? s : s + ' '.repeat(n - s.length));

const lineupText = SEAT_IDS.map((seat) => `${CHARACTERS[lineup[seat]].name}·Lv.${LEVEL}`).join(' ');
const overridesText = [
  Object.keys(enemyOverrides).length ? `敌人覆盖 ${JSON.stringify(enemyOverrides)}` : '',
  Object.keys(charOverrides).length ? `角色覆盖 ${JSON.stringify(charOverrides)}` : '',
  stageHpArg ? `舞台耐久 ${stageHpArg}` : '',
  wavePatches.length
    ? wavePatches.map((p) => `第 ${p.index} 波替换为 ${p.spawns.length} 只怪`).join('，')
    : '',
]
  .filter(Boolean)
  .join('，');

console.log(`\n阵容：${lineupText}`);
console.log(`每关 seed 1–${SEEDS}${overridesText ? `，${overridesText}` : ''}\n`);

let anyBelow = false;
for (const stageId of stages) {
  const stage = STAGES.find((s) => s.id === stageId)!;
  const cfg = configFor(stageId);
  console.log(`==== 第 ${stage.index} 关 · ${stage.name} ====`);
  console.log(`  怪物：${ENEMY_KINDS.map((k) => `${k} ${cfg.enemies[k].hp}血/${cfg.enemies[k].speed}速/${cfg.enemies[k].damage}伤`).join('  ')}`);
  console.log(`  羁绊：${cfg.bonds.length ? cfg.bonds.join('、') : '无'}`);
  for (const p of wavePatches) {
    console.log(`  调参：第 ${p.index} 波共 ${p.spawns.length} 只怪、${p.spawns.reduce((s, x) => s + cfg.enemies[x.kind].hp, 0)} 血`);
  }

  const strategies = onlyNames ? STRATEGIES.filter((s) => onlyNames.includes(s.name)) : STRATEGIES;
  let reference: ReturnType<typeof simulate>[] = [];
  const perStrategy: { name: string; list: ReturnType<typeof simulate>[] }[] = [];
  for (const s of strategies) {
    const list: ReturnType<typeof simulate>[] = [];
    for (let seed = 1; seed <= SEEDS; seed++) list.push(simulate(seed, stageId, s));
    perStrategy.push({ name: s.name, list });
    if (!reference.length) reference = list;
    const wins = list.filter((r) => r.phase === 'won');
    const lossWaves = new Map<number, number>();
    for (const r of list) if (r.phase === 'lost') lossWaves.set(r.wave, (lossWaves.get(r.wave) ?? 0) + 1);
    const lossText = [...lossWaves.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([w, c]) => `第${w}波 ${c}`)
      .join('、');
    const rate = (wins.length / SEEDS) * 100;
    if (stage.index === 1 && rate < 90) anyBelow = true;
    console.log(
      `  ${pad(s.name, 6)}  通关 ${String(wins.length).padStart(3)}/${SEEDS} (${fmt(rate, 0)}%)` +
        `  用时 ${fmt(avg(wins.map((w) => w.seconds)))}s` +
        `  通关余耐久 ${fmt(avg(wins.map((w) => w.stageHp)), 0)}` +
        `  最低耐久 ${fmt(Math.min(...list.map((r) => r.stageHp)), 0)}` +
        (lossText ? `\n          失败分布：${lossText}` : ''),
    );
  }

  if (reference.length) {
    console.log('  每波压力（第一个策略）：清波用时 / 舞台承伤 / 同时最多怪 / 怪物最近离台边');
    reference[0].perWave.forEach((_, i) => {
      const rows = reference.map((r) => r.perWave[i]).filter((w) => w.maxAlive > 0);
      const closest = rows.map((w) => w.closest).filter((v) => Number.isFinite(v));
      console.log(
        `    ${i + 1}   ${fmt(avg(rows.map((w) => w.seconds)))}s   ${fmt(avg(rows.map((w) => w.dmg)))}   ${fmt(avg(rows.map((w) => w.maxAlive)))}   ` +
          (closest.length ? `${fmt(Math.min(...closest), 0)}（均值 ${fmt(avg(closest), 0)}）` : '-'),
      );
    });
  }
  // --per-wave：每个策略在每一波的平均承伤，用来找流派拉开差距的波。
  if (args.includes('--per-wave') && cfg.waves.length) {
    console.log('  各策略每波平均承伤（全部 seed；没打到该波的按 0 计）');
    console.log('  ' + pad('策略', 8) + cfg.waves.map((w) => `第${w.index}波`.padStart(8)).join(''));
    for (const { name, list } of perStrategy) {
      const cells = cfg.waves.map((_, i) => avg(list.map((r) => r.perWave[i].dmg)).toFixed(1).padStart(8));
      console.log('  ' + pad(name, 8) + cells.join('') + '   合计 ' + avg(list.map((r) => r.perWave.reduce((a, w) => a + w.dmg, 0))).toFixed(1));
    }
  }
  console.log('');
}

if (stages.includes('underground')) {
  console.log(anyBelow ? '第 1 关有策略低于 90% 通关门槛' : '第 1 关所有策略均达到 90% 通关门槛');
}
