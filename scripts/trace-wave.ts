/**
 * 单局追踪：打印某一波里每只怪的出场、到台与离场时间，用来对照波次编排。
 * 用法：node scripts/trace-wave.ts --stage 2 --wave 6 --seed 3 --strategy 范围控场 --level 1 [--spawns "0:1:0:elite:center+…"]
 */
import { CHARACTERS, SEAT_IDS, STAGES, STARTER_LINEUP, buildBattleConfig, chooseCard, startRun, step } from '../src/game/index.ts';
import type { CardId, CharacterId, GameEvent, SeatId, StageId } from '../src/game/types.ts';
import { parseSpawns } from './lib/spawn-spec.ts';
import { frontMost } from '../src/game/targeting.ts';

const args = process.argv.slice(2);
const opt = (name: string): string | undefined => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const LEVEL = Number(opt('--level') ?? 1);
const SEED = Number(opt('--seed') ?? 1);
const WAVE = Number(opt('--wave') ?? 6);
const stageIndex = Number(opt('--stage') ?? 1) - 1;
const stage = STAGES[stageIndex];

const byPriority =
  (...order: CardId[]) =>
  (hand: readonly CardId[]): number => {
    for (const c of order) {
      const i = hand.indexOf(c);
      if (i >= 0) return i;
    }
    return 0;
  };
const STRATEGIES: Record<string, (hand: readonly CardId[]) => number> = {
  总选第一张: () => 0,
  总选第二张: () => 1,
  总选第三张: () => 2,
  前排爆发: byPriority('lead_solo', 'drums_double_kick', 'lead_bend', 'drums_fill', 'bass_slap', 'synergy_twin_guitars'),
  范围控场: byPriority('rhythm_power_chord', 'rhythm_wide_sweep', 'special_sustain', 'special_stacked_chord', 'bass_syncopation', 'drums_double_kick'),
  标记集火: byPriority('bass_slap', 'lead_bend', 'bass_syncopation', 'synergy_rhythm_section', 'drums_double_kick', 'lead_solo'),
};
const strategyName = opt('--strategy') ?? '总选第一张';
const pick = STRATEGIES[strategyName];

const lineup = (() => {
  if (!opt('--lineup')) return { ...STARTER_LINEUP };
  const ids = opt('--lineup')!.split(',');
  const l = {} as Record<SeatId, CharacterId>;
  SEAT_IDS.forEach((seat, i) => (l[seat] = ids[i] as CharacterId));
  return l;
})();

const spawnsArg = opt('--spawns');
const base = buildBattleConfig(stage.id as StageId, lineup, () => LEVEL);
const config = spawnsArg
  ? { ...base, waves: base.waves.map((w, i) => (i === WAVE - 1 ? { ...w, spawns: parseSpawns(spawnsArg) } : w)) }
  : base;
const run = startRun(config, SEED).run;

interface Rec {
  kind: string;
  lane: string;
  spawn: number;
  arrival: number | null;
  death: number | null;
  dmg: number;
}
const timeline: string[] = [];
let lastSample = -1;
const info = new Map<number, Rec>();
const chosen: string[] = [];
let hpAtWaveStart = run.stageHp;
let endTime = 0;

const handle = (ev: GameEvent[]): boolean => {
  const t = run.waveTime;
  for (const e of ev) {
    if (e.type === 'spawn' && run.wave === WAVE) {
      info.set(e.enemyId, { kind: e.kind, lane: run.enemies.find((x) => x.id === e.enemyId)?.lane ?? '?', spawn: t, arrival: null, death: null, dmg: 0 });
    }
    if (e.type === 'kill') {
      const rec = info.get(e.enemyId);
      if (rec) rec.death = t;
    }
    if (e.type === 'stageHit' && run.wave === WAVE) {
      const rec = info.get(e.enemyId);
      if (rec) rec.dmg += e.amount;
    }
    if (e.type === 'waveStart' && e.wave === WAVE) hpAtWaveStart = run.stageHp;
    if (e.type === 'cardOffered' && run.hand) {
      chosen.push(run.hand[pick(run.hand)]);
      chooseCard(run, pick(run.hand));
    }
  }
  for (const e of run.enemies) {
    const rec = info.get(e.id);
    if (rec && e.atStage && rec.arrival === null) rec.arrival = t;
  }
  endTime = t;
  if (run.wave === WAVE && Math.floor(t) > lastSample) {
    lastSample = Math.floor(t);
    const target = frontMost(run);
    const elite = run.enemies.find((x) => x.kind === 'elite');
    timeline.push(
      `${lastSample.toString().padStart(3)}s  存活 ${run.enemies.length}  台边 ${run.enemies.filter((x) => x.atStage).length}  精英血 ${elite ? elite.hp.toFixed(0).padStart(3) : '  -'}  耐久 ${run.stageHp.toFixed(0).padStart(3)}  主目标 ${target ? `${target.kind}@${target.y.toFixed(0)}` : '-'}`,
    );
  }
  return ev.some((e) => e.type === 'waveClear' && e.wave === WAVE) || run.phase === 'won' || run.phase === 'lost';
};

let n = 0;
while (run.phase !== 'won' && run.phase !== 'lost' && n < 60 * 600) {
  n += 1;
  if (handle(step(run))) break;
}

const f = (v: number | null) => (v === null ? '    -' : v.toFixed(1).padStart(5));
console.log(
  `第 ${stage.index} 关「${stage.name}」第 ${WAVE} 波「${stage.waves[WAVE - 1].name}」  seed ${SEED}  ${strategyName}  Lv.${LEVEL}`,
);
console.log(`阵容 ${SEAT_IDS.map((s) => CHARACTERS[lineup[s]].name).join('/')}  羁绊 ${run.config.bonds.join('、') || '无'}`);
console.log(`选牌 ${chosen.join(' → ') || '无'}`);
console.log(`结果 ${run.phase === 'won' ? '通关' : run.phase === 'lost' ? '失败' : '进行中'}  进波耐久 ${hpAtWaveStart.toFixed(0)} → 结束 ${run.stageHp.toFixed(0)}  波内用时 ${endTime.toFixed(1)}s`);
const rows = [...info.values()].sort((a, b) => a.spawn - b.spawn);
console.log('  种类   路      出场   到台   离场  台边停留  对台伤害');
let totalStay = 0;
for (const r of rows) {
  const stay = r.arrival !== null && r.death !== null ? r.death - r.arrival : null;
  if (stay !== null) totalStay += stay;
  console.log(
    `  ${r.kind.padEnd(6)} ${r.lane.padEnd(6)} ${f(r.spawn)} ${f(r.arrival)} ${f(r.death)}  ${stay === null ? (r.arrival === null ? '  未到台' : '  存活') : stay.toFixed(1).padStart(6)}   ${r.dmg.toFixed(0).padStart(4)}`,
  );
}
console.log(`台边停留合计 ${totalStay.toFixed(1)} 秒·只`);
if (args.includes('--timeline')) console.log(timeline.join('\n'));
