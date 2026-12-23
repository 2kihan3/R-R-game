import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CARD_EFFECTS } from './config.ts';
import { advance, approx, arena, grant, hits, ofType, only, put, steps } from './testkit.ts';
import type { SeatId } from './types.ts';

const FAR = -100000;
const DT = 1 / 60;

function tanky(run: ReturnType<typeof arena>, x: number) {
  const e = put(run, 'tank', x, FAR);
  e.hp = e.maxHp = 1e6;
  return e;
}

// ---- 主音吉他 ----

test('主音吉他每 0.9 秒打 14 点', () => {
  const run = arena();
  only(run, 'lead');
  tanky(run, 180);
  const h = hits(advance(run, 3), 'lead');
  assert.equal(h.length, 4);
  assert.deepEqual(
    h.map((x) => x.amount),
    [14, 14, 14, 14],
  );
});

test('即兴 Solo：每第 3 次攻击追加一击，伤害等同主音当前伤害', () => {
  const run = arena();
  only(run, 'lead');
  grant(run, 'lead_solo');
  tanky(run, 180);
  const h = hits(advance(run, 3), 'lead');
  assert.equal(h.filter((x) => x.via === 'main').length, 4);
  const solo = h.filter((x) => x.via === 'solo');
  assert.equal(solo.length, 1);
  assert.equal(solo[0].amount, 14);
});

test('即兴 Solo：原目标死亡时追加击改打新的最前方', () => {
  const run = arena();
  only(run, 'lead');
  grant(run, 'lead_solo');
  const victim = put(run, 'normal', 180, FAR, 40);
  const next = put(run, 'normal', 285, FAR - 10);
  const ev = advance(run, 2);
  assert.equal(victim.alive, false);
  assert.equal(next.hp, 48 - 14);
  assert.equal(ofType(ev, 'kill').length, 1);
});

test('推弦：打带 Bass 标记的怪时伤害乘 1.25', () => {
  const run = arena();
  only(run, 'lead');
  grant(run, 'lead_bend');
  const marked = tanky(run, 180);
  marked.markRemaining = 5;
  const plain = tanky(run, 285);
  plain.hp = plain.maxHp = 1e6;
  plain.y = FAR - 10;
  // 第一次打带标记的：标记自身 1.2 再乘推弦 1.25
  const first = hits(steps(run, 1), 'lead')[0];
  approx(first.amount, 14 * 1.2 * CARD_EFFECTS.bendMult);
  marked.markRemaining = 0;
  marked.alive = false;
  const second = hits(steps(run, 55), 'lead');
  approx(second[second.length - 1].amount, 14);
});

// ---- Bass ----

test('Bass 先打 4 点，再给存活主目标挂 2 秒标记；被标记者多受 20% 伤害', () => {
  const run = arena();
  only(run, 'bass');
  const e = tanky(run, 180);
  const h = hits(steps(run, 1), 'bass');
  assert.equal(h.length, 1);
  assert.equal(h[0].amount, 4);
  approx(e.markRemaining, 2 - DT);

  only(run, 'lead');
  approx(hits(steps(run, 1), 'lead')[0].amount, 14 * 1.2);
});

test('主目标被 Bass 打死时不再挂标记', () => {
  const run = arena();
  only(run, 'bass');
  put(run, 'normal', 180, FAR, 3);
  const ev = steps(run, 1);
  assert.equal(ofType(ev, 'mark').length, 0);
  assert.equal(ofType(ev, 'kill').length, 1);
});

test('Slap：标记增伤提到 30%', () => {
  const run = arena();
  only(run, 'bass');
  grant(run, 'bass_slap');
  tanky(run, 180);
  steps(run, 1);
  only(run, 'lead');
  approx(hits(steps(run, 1), 'lead')[0].amount, 14 * 1.3);
});

test('切分：额外给主目标旁边最近的一只怪挂同类标记', () => {
  const run = arena();
  only(run, 'bass');
  grant(run, 'bass_syncopation');
  const main = tanky(run, 180);
  const near = tanky(run, 200);
  const far = tanky(run, 300);
  steps(run, 1);
  assert.ok(main.markRemaining > 0);
  assert.ok(near.markRemaining > 0, '最近的那只应有标记');
  assert.equal(far.markRemaining, 0, '更远的那只不该有标记');
});

test('节奏组：Bass 消耗鼓手强化时，本次标记延长 1 秒，直伤仍乘 1.5', () => {
  const run = arena();
  only(run, 'bass');
  grant(run, 'synergy_rhythm_section');
  run.musicians.bass.buffCharges = 1;
  const e = tanky(run, 180);
  const ev = steps(run, 1);
  assert.equal(hits(ev, 'bass')[0].amount, 4 * 1.5);
  approx(e.markRemaining, 2 + CARD_EFFECTS.rhythmSectionMarkBonus - DT);
  assert.equal(run.musicians.bass.buffCharges, 0);
  assert.equal(ofType(ev, 'buffConsume').length, 1);
});

// ---- 节奏吉他 ----

/** 同种怪保证速度一致，相对位置在测试期间不变。第一只是高血量的主目标。 */
function chordDummies(run: ReturnType<typeof arena>, xs: number[]) {
  return xs.map((x, i) => {
    const e = put(run, 'normal', x, FAR);
    if (i === 0) e.hp = e.maxHp = 1e6;
    return e;
  });
}

test('节奏吉他：主目标 8 点，48 内最多两只各 4 点', () => {
  const run = arena();
  only(run, 'rhythm');
  const [main, a, b, out] = chordDummies(run, [180, 200, 220, 240]);
  steps(run, 1);
  assert.equal(main.hp, 1e6 - 8);
  assert.equal(a.hp, 44);
  assert.equal(b.hp, 44);
  assert.equal(out.hp, 48, '半径外的怪不该被扫到');
});

test('强力和弦多扫 1 只，宽扫弦把半径扩到 68', () => {
  const run = arena();
  only(run, 'rhythm');
  grant(run, 'rhythm_power_chord', 'rhythm_wide_sweep');
  const [main, a, b, c, out] = chordDummies(run, [180, 200, 220, 240, 260]);
  steps(run, 1);
  assert.equal(main.hp, 1e6 - 8);
  assert.equal(a.hp, 44);
  assert.equal(b.hp, 44);
  assert.equal(c.hp, 44, '60 距离应落在 68 半径内');
  assert.equal(out.hp, 48, '80 距离应落在半径外');
});

test('和弦及其扩散是同一次演奏，只扣一次鼓手强化', () => {
  const run = arena();
  only(run, 'rhythm');
  run.musicians.rhythm.buffCharges = 1;
  const [main, a, b] = chordDummies(run, [180, 200, 220]);
  const ev = steps(run, 1);
  assert.equal(main.hp, 1e6 - 12);
  assert.equal(a.hp, 48 - 6);
  assert.equal(b.hp, 48 - 6);
  assert.equal(ofType(ev, 'buffConsume').length, 1);
  assert.equal(run.musicians.rhythm.buffCharges, 0);
});

test('双吉他：主音击杀后，节奏吉他下一次和弦多命中 1 个扩散目标', () => {
  const run = arena();
  only(run, 'lead', 'rhythm');
  grant(run, 'synergy_twin_guitars');
  const victim = put(run, 'normal', 180, FAR, 1);
  const [next, a, b, c] = chordDummies(run, [200, 220, 240, 245]);
  // 同一步里主音先出手击杀，节奏随后以新的最前方为目标弹下一个小节。
  const ev = steps(run, 1);
  assert.equal(victim.alive, false);
  assert.equal(next.hp, 1e6 - 8);
  assert.equal(a.hp, 44);
  assert.equal(b.hp, 44);
  assert.equal(c.hp, 44, '双吉他的那次和弦应多扫一只');
  assert.equal(run.musicians.rhythm.twinGuitarReady, false, '待用效果用掉后清空');
  void ev;
});

test('双吉他的待用效果用掉后，下一次和弦恢复原样', () => {
  const run = arena();
  only(run, 'lead', 'rhythm');
  grant(run, 'synergy_twin_guitars');
  const victim = put(run, 'normal', 180, FAR, 1);
  const [next, a, b, c] = chordDummies(run, [200, 220, 240, 245]);
  steps(run, 1);
  a.hp = b.hp = c.hp = 48;
  // 节奏每 1.1 秒一次。主音每 0.9 秒会打 next（1e6 血打不死），不会再触发击杀。
  steps(run, 66);
  assert.equal(a.hp + b.hp, 48 + 48 - 8);
  assert.equal(c.hp, 48, '待用效果已清空，这次只扫两只');
  void victim;
  void next;
});

// ---- 键盘手 ----

test('键盘手：主目标与 52 内最多两只减速 25%，持续 1.5 秒', () => {
  const run = arena();
  only(run, 'special');
  const [main, a, b, out] = chordDummies(run, [180, 200, 230, 240]);
  const ev = steps(run, 1);
  for (const e of [main, a, b]) approx(e.slowRemaining, 1.5 - DT);
  assert.equal(out.slowRemaining, 0, '60 距离应落在 52 半径外');
  assert.equal(ofType(ev, 'slow').length, 3);

  // 被减速的普通怪速度 45 → 33.75。
  const y0 = a.y;
  steps(run, 1);
  approx(a.y - y0, 45 * 0.75 * DT);
});

test('重复减速取较长剩余时间', () => {
  const run = arena();
  only(run, 'special');
  const main = tanky(run, 180);
  main.slowRemaining = 3;
  steps(run, 1);
  approx(main.slowRemaining, 3 - DT);
});

test('延音加 0.75 秒，叠和弦多减速 1 只，鼓手强化时本次时长乘 1.5', () => {
  const run = arena();
  only(run, 'special');
  grant(run, 'special_sustain', 'special_stacked_chord');
  run.musicians.special.buffCharges = 1;
  const [main, a, b, c, out] = chordDummies(run, [180, 200, 215, 230, 240]);
  steps(run, 1);
  const expected = (1.5 + CARD_EFFECTS.sustainDurationBonus) * 1.5 - DT;
  for (const e of [main, a, b, c]) approx(e.slowRemaining, expected);
  assert.equal(out.slowRemaining, 0);
  assert.equal(run.musicians.special.buffCharges, 0);
});

// ---- 鼓手 ----

function grants(seed: number, seconds = 20): SeatId[] {
  const run = arena(seed);
  only(run, 'drums');
  tanky(run, 180);
  return ofType(advance(run, seconds), 'drumGrant').map((g) => g.to);
}

test('鼓手每 4 秒发一次，每次只选一名队友', () => {
  const run = arena();
  only(run, 'drums');
  tanky(run, 180);
  const ev = advance(run, 20);
  const g = ofType(ev, 'drumGrant');
  assert.equal(g.length, 5);
  assert.equal(run.stats.drumGrants, 5);
  for (const x of g) {
    assert.notEqual(x.to, 'drums');
    const charged = Object.values(run.musicians).filter((m) => m.seat === x.to);
    assert.equal(charged.length, 1);
  }
});

test('固定 seed 可复现受益者序列', () => {
  const a = grants(7);
  assert.deepEqual(a, grants(7));
  assert.notDeepEqual(a, grants(8));
  for (const to of a) assert.ok(['lead', 'rhythm', 'bass', 'special'].includes(to));
});

test('四名队友都会被抽到，分布大致均匀', () => {
  const count: Record<string, number> = {};
  for (let seed = 1; seed <= 400; seed++) {
    const to = grants(seed, 0.1)[0];
    count[to] = (count[to] ?? 0) + 1;
  }
  assert.equal(Object.keys(count).length, 4);
  for (const to of Object.keys(count)) {
    assert.ok(count[to] > 60 && count[to] < 140, `${to} 抽中 ${count[to]} 次，偏离等概率`);
  }
});

test('双踩：发放间隔从 4 秒降到 3 秒', () => {
  const run = arena();
  only(run, 'drums');
  grant(run, 'drums_double_kick');
  tanky(run, 180);
  assert.equal(ofType(advance(run, 12), 'drumGrant').length, 4);
});

test('通鼓过门：每次发 2 次；重复抽中同一人刷新到较大值，不会增长到 3', () => {
  const run = arena();
  only(run, 'drums');
  grant(run, 'drums_fill');
  tanky(run, 180);
  const mates: SeatId[] = ['lead', 'rhythm', 'bass', 'special'];

  for (const id of mates) run.musicians[id].buffCharges = 1;
  steps(run, 1);
  const after = mates.map((id) => run.musicians[id].buffCharges);
  assert.equal(after.filter((c) => c === 2).length, 1, '被抽中的人应拿到 2 次');
  assert.equal(after.filter((c) => c === 1).length, 3, '其他三人不变');

  for (const id of mates) run.musicians[id].buffCharges = 3;
  steps(run, 4 * 60);
  assert.deepEqual(
    mates.map((id) => run.musicians[id].buffCharges),
    [3, 3, 3, 3],
    '已持有 3 次的人被再次抽中不应变成 5',
  );
});

test('鼓手强化让下一次直伤乘 1.5，并只消耗一次', () => {
  const run = arena();
  only(run, 'lead');
  run.musicians.lead.buffCharges = 1;
  tanky(run, 180);
  const ev = advance(run, 2);
  assert.deepEqual(
    hits(ev, 'lead').map((x) => x.amount),
    [21, 14, 14],
  );
  assert.equal(ofType(ev, 'buffConsume').length, 1);
  assert.equal(run.musicians.lead.buffCharges, 0);
});

test('主音的攻击与 Solo 附加击是同一次演奏，只扣一次强化', () => {
  const run = arena();
  only(run, 'lead');
  grant(run, 'lead_solo');
  run.musicians.lead.buffCharges = 1;
  tanky(run, 180);
  const ev = advance(run, 2);
  assert.deepEqual(
    hits(ev, 'lead').map((x) => [x.via, x.amount]),
    [
      ['main', 21],
      ['main', 14],
      ['main', 14],
      ['solo', 14],
    ],
  );
  assert.equal(ofType(ev, 'buffConsume').length, 1);
});

test('纯空放不消耗：没有目标时不出手，强化次数与冷却都保留', () => {
  const run = arena();
  only(run, 'lead', 'drums');
  run.musicians.lead.buffCharges = 1;
  const ev = advance(run, 2);
  assert.equal(hits(ev).length, 0);
  assert.equal(run.musicians.lead.buffCharges, 1);
  assert.equal(run.musicians.lead.cooldown, 0);
});

test('鼓手空场时不发放，场上出现活怪后再发', () => {
  const run = arena();
  only(run, 'drums');
  assert.equal(ofType(advance(run, 5), 'drumGrant').length, 0);
  tanky(run, 180);
  assert.equal(ofType(steps(run, 1), 'drumGrant').length, 1);
});

// ---- 怪物攻台 ----

test('贴台的怪等一个攻击间隔后首次扣耐久，此后按间隔攻击', () => {
  const run = arena();
  only(run);
  const e = put(run, 'normal', 180, 509);
  steps(run, 1);
  assert.ok(e.atStage);
  steps(run, 94);
  approx(run.stageHp, 100);
  steps(run, 1);
  approx(run.stageHp, 96, 1e-6);
  steps(run, 96);
  approx(run.stageHp, 92, 1e-6);
});
