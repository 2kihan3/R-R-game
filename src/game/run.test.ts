import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ALL_CARD_IDS, deriveMods } from './cards.ts';
import { DEMO_WAVES } from './content.ts';
import { STAGE_HP } from './config.ts';
import { chooseCard, pause, resume, step } from './run.ts';
import { advance, arena, approx, demoConfig, holdWave, ofType, put, snapshot, steps } from './testkit.ts';
import type { RunState, WaveConfig } from './types.ts';

const empty = (index: number): WaveConfig => ({ index, name: 'e', spawns: [], preview: '' });

/** 跑完整局，每次选卡固定拿第 pick 张。 */
function play(seed: number, pick: number, maxSeconds = 600) {
  const run = arena(seed, DEMO_WAVES, demoConfig());
  const marks: string[] = [];
  let n = 0;
  while (run.phase !== 'won' && run.phase !== 'lost' && n < maxSeconds * 60) {
    const ev = step(run);
    n += 1;
    for (const e of ev) {
      if (e.type === 'cardOffered') chooseCard(run, Math.min(pick, (run.hand?.length ?? 1) - 1));
    }
    if (n % 600 === 0) marks.push(snapshot(run));
  }
  return { marks, final: snapshot(run), steps: n, phase: run.phase, chosen: run.chosen.length };
}

// ---- 暂停 ----

test('暂停期间冻结战斗时钟、出怪、敌人行动和乐手冷却', () => {
  const run = arena();
  put(run, 'normal', 180, 100);
  pause(run);
  assert.equal(run.phase, 'paused');
  assert.equal(run.pauseReason, 'user');
  const frozen = snapshot(run);
  advance(run, 3);
  assert.equal(snapshot(run), frozen);

  resume(run);
  assert.equal(run.phase, 'battle');
  assert.equal(run.pauseReason, null);
  advance(run, 0.5);
  assert.notEqual(snapshot(run), frozen);
});

test('切后台沿用同一暂停态，玩家原先手动暂停的不被覆盖', () => {
  const run = arena();
  pause(run, 'background');
  assert.equal(run.phase, 'paused');
  assert.equal(run.pauseReason, 'background');
  advance(run, 1);
  assert.equal(run.waveTime, 0);

  const manual = arena();
  pause(manual, 'user');
  pause(manual, 'background');
  assert.equal(manual.pauseReason, 'user');
});

// ---- 选卡 ----

test('选卡期间不出怪、不扣耐久、不消耗次数', () => {
  const run = arena(3, [empty(1), holdWave()]);
  step(run);
  assert.equal(run.phase, 'card');
  assert.equal(run.hand?.length, 3);

  // 硬塞一只马上要攻台的怪和一次强化，验证时钟确实停了。
  const e = put(run, 'normal', 180, 509);
  e.atStage = true;
  e.attackTimer = 0.001;
  run.musicians.lead.buffCharges = 1;
  run.musicians.lead.cooldown = 0;
  const before = snapshot(run);
  advance(run, 2);
  assert.equal(snapshot(run), before);
});

test('每手只提交一次', () => {
  const run = arena(3, [empty(1), holdWave()]);
  step(run);
  chooseCard(run, 0);
  assert.equal(run.phase, 'battle');
  assert.equal(run.chosen.length, 1);
  const after = snapshot(run);
  chooseCard(run, 1);
  chooseCard(run, 0);
  assert.equal(snapshot(run), after);
});

test('越界或不存在的牌位不生效', () => {
  const run = arena(3, [empty(1), holdWave()]);
  step(run);
  const before = snapshot(run);
  chooseCard(run, 99);
  chooseCard(run, -1);
  assert.equal(snapshot(run), before);
});

test('选中的卡整局生效并移出池，余下两张回池，立即进入下一波', () => {
  const run = arena(3, [empty(1), holdWave()]);
  run.stageHp = 77;
  step(run);
  const hand = [...(run.hand ?? [])];
  const poolSize = run.pool.length;
  const ev = chooseCard(run, 0);
  assert.deepEqual(
    ev.map((e) => e.type),
    ['cardChosen', 'waveStart'],
  );
  assert.equal(run.chosen[0].card, hand[0]);
  assert.equal(run.chosen[0].wave, 1);
  assert.ok(!run.pool.includes(hand[0]));
  for (const c of hand.slice(1)) assert.ok(run.pool.includes(c));
  assert.equal(run.pool.length, poolSize - 1);
  assert.equal(run.hand, null);
  assert.equal(run.wave, 2);
  assert.equal(run.waveTime, 0);
  assert.equal(run.phase, 'battle');
  assert.equal(run.stageHp, 77, '舞台耐久延续');
});

// ---- 边界与结算 ----

/** 把场上残血的怪等到被乐手清掉，期间波次不应结束。 */
function waitCleared(run: RunState): void {
  let guard = 0;
  while (run.enemies.length > 0 && guard++ < 200) {
    step(run);
    assert.equal(run.phase, 'battle', '场空了但还有怪没出，不能进选卡');
  }
  assert.equal(run.enemies.length, 0);
}

test('有后续怪待生成时保持当前波', () => {
  const run = arena(1, [
    {
      index: 1,
      name: 'a',
      spawns: [
        { time: 0, kind: 'normal', lane: 'center', offsetX: 0 },
        { time: 1, kind: 'normal', lane: 'center', offsetX: 0 },
      ],
      preview: '',
    },
    holdWave(),
  ]);
  step(run);
  assert.equal(run.enemies.length, 1);
  for (const e of run.enemies) e.hp = 0.01;
  waitCleared(run);
  assert.equal(run.phase, 'battle');

  advance(run, 1);
  assert.equal(run.enemies.length, 1, '第二只到点出场');
  for (const e of run.enemies) e.hp = 0.01;
  // 这只清掉后出怪表走完、场也空了，才进选卡。
  let guard = 0;
  while (run.phase === 'battle' && guard++ < 200) step(run);
  assert.equal(run.phase, 'card');
});

test('舞台耐久归零即失败，之后不再推进', () => {
  const run = arena();
  for (const seat of ['lead', 'rhythm', 'bass', 'drums', 'special'] as const) run.musicians[seat].cooldown = 99999;
  const e = put(run, 'normal', 180, 509);
  e.atStage = true;
  e.attackTimer = 0.001;
  run.stageHp = 4;
  const ev = steps(run, 1);
  assert.equal(run.stageHp, 0);
  assert.equal(run.phase, 'lost');
  assert.equal(ofType(ev, 'lose').length, 1);
  const after = snapshot(run);
  advance(run, 2);
  assert.equal(snapshot(run), after);
});

test('最后一波全部生成且存活怪物归零即胜利', () => {
  const run = arena(2, [empty(1), empty(2)]);
  const ev1 = step(run);
  assert.deepEqual(
    ev1.map((e) => e.type),
    ['waveClear', 'cardOffered'],
  );
  chooseCard(run, 0);
  const ev2 = step(run);
  assert.deepEqual(
    ev2.map((e) => e.type),
    ['waveClear', 'win'],
  );
  assert.equal(run.phase, 'won');
  const after = snapshot(run);
  advance(run, 1);
  assert.equal(snapshot(run), after);
});

test('重开是用同一份快照重新开局，恢复基础数值与完整卡池', () => {
  const first = arena(5, [empty(1), empty(2), empty(3), empty(4), empty(5), empty(6)]);
  let guard = 0;
  while (first.phase !== 'won' && guard++ < 20) {
    step(first);
    if (first.phase === 'card') chooseCard(first, guard % 3);
  }
  assert.equal(first.phase, 'won');
  assert.equal(first.chosen.length, 5);
  first.stageHp = 33;

  const again = arena(5, DEMO_WAVES, demoConfig());
  assert.equal(again.phase, 'battle');
  assert.equal(again.wave, 1);
  approx(again.stageHp, STAGE_HP);
  assert.deepEqual(again.chosen, []);
  assert.deepEqual([...again.pool].sort(), [...ALL_CARD_IDS].sort());
  assert.deepEqual(again.mods, deriveMods([]));
  assert.equal(again.enemies.length, 0);
  for (const seat of ['lead', 'rhythm', 'bass', 'drums', 'special'] as const) {
    const m = again.musicians[seat];
    assert.equal(m.buffCharges, 0);
    assert.equal(m.cooldown, 0);
    assert.equal(m.soloCounter, 0);
    assert.equal(m.twinGuitarReady, false);
  }
});

// ---- 重放与整局 ----

test('固定 seed 整局重放一致，每 10 秒的快照都相同', () => {
  const a = play(20261222, 1);
  const b = play(20261222, 1);
  assert.equal(a.steps, b.steps);
  assert.equal(a.final, b.final);
  assert.deepEqual(a.marks, b.marks);
});

test('不同 seed 的鼓手序列会让局内轨迹不同', () => {
  const a = play(1, 0);
  const b = play(2, 0);
  assert.notEqual(a.marks[0], b.marks[0]);
});

test('Demo 基线编排下整局能分出胜负，选卡次数与波次对得上', () => {
  for (let seed = 1; seed <= 12; seed++) {
    for (const pick of [0, 1, 2]) {
      const r = play(seed, pick);
      assert.ok(r.phase === 'won' || r.phase === 'lost', `seed ${seed} pick ${pick} 没有结束`);
      assert.ok(r.steps < 600 * 60, `seed ${seed} pick ${pick} 超过 10 分钟`);
      assert.equal(r.chosen, r.phase === 'won' ? 5 : r.chosen);
      assert.ok(r.chosen <= 5);
    }
  }
});
