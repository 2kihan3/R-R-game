import { test } from 'node:test';
import assert from 'node:assert/strict';
import { activeBonds, buildBattleConfig, effectiveStats, nextStageId, scaleByLevel } from './battle.ts';
import { noMods } from './cards.ts';
import { CHARACTERS, STARTER_LINEUP, stageById } from './content.ts';
import { BOND_EFFECTS, CARD_EFFECTS, LEVEL_RULES } from './config.ts';
import { advance, arena, approx, grant, hits, only, put, steps } from './testkit.ts';
import type { BattleConfig, CharacterId, Modifiers, SeatId } from './types.ts';

const DT = 1 / 60;
const FAR = -100000;

type Lineup = Record<SeatId, CharacterId>;

/** 默认阵容加局部替换，保持字面量类型。 */
const L = (patch: Partial<Lineup> = {}): Lineup => ({ ...STARTER_LINEUP, ...patch });

function cfgWith(lineup: Lineup = L(), level = 1, stage: BattleConfig['stageId'] = 'underground'): BattleConfig {
  return buildBattleConfig(stage, lineup, () => level);
}

const num = (s: unknown, key: string): number => (s as Record<string, number>)[key];

test('内容表：十名角色，每席一初始一招募，每种曲风恰两人', () => {
  const all = Object.values(CHARACTERS);
  assert.equal(all.length, 10);
  const seats = new Map<string, number>();
  const styles = new Map<string, number>();
  for (const c of all) {
    seats.set(c.seat, (seats.get(c.seat) ?? 0) + 1);
    styles.set(c.style, (styles.get(c.style) ?? 0) + 1);
  }
  assert.deepEqual(
    [...seats.entries()].sort(),
    [
      ['bass', 2],
      ['drums', 2],
      ['lead', 2],
      ['rhythm', 2],
      ['special', 2],
    ],
  );
  assert.deepEqual(
    [...styles.entries()].sort(),
    [
      ['grunge', 2],
      ['hardrock', 2],
      ['metal', 2],
      ['psychedelic', 2],
      ['punk', 2],
    ],
  );
  for (const seat of ['lead', 'rhythm', 'bass', 'drums', 'special'] as const) {
    const starters = all.filter((c) => c.seat === seat && c.starter);
    assert.equal(starters.length, 1, `${seat} 应有一名初始角色`);
    assert.equal(starters[0].id, STARTER_LINEUP[seat]);
  }
});

// ---- 等级 ----

test('升级换算：吉他每级伤害 +6%，Bass 标记 +2 个百分点，鼓手强化 +5 个百分点，特殊乐器时长 +6%', () => {
  const lead = scaleByLevel(CHARACTERS.liexian, 5);
  approx(num(lead, 'interval'), 0.9);
  approx(num(lead, 'damage'), 14 * (1 + 0.06 * 4));
  approx(num(lead, 'heavyBonus'), 1);

  const rhythm = scaleByLevel(CHARACTERS.shaxian, 3);
  approx(num(rhythm, 'damage'), 8 * 1.12);
  approx(num(rhythm, 'spreadDamage'), 3 * 1.12);
  assert.equal(num(rhythm, 'spreadCount'), 3, '只数不随等级变化');

  const bass = scaleByLevel(CHARACTERS.dipin, 4);
  approx(num(bass, 'markAmp'), 0.2 + 0.02 * 3);
  approx(num(bass, 'damage'), 4);

  approx(num(scaleByLevel(CHARACTERS.zhongpai, 2), 'empowerAmp'), 0.75);

  const special = scaleByLevel(CHARACTERS.wujian, 3);
  approx(num(special, 'slowDuration'), 1.5 * 1.12);
  assert.equal(num(special, 'slowAmount'), 0.25, '减速比例不随等级变化');

  assert.deepEqual(scaleByLevel(CHARACTERS.liexian, 99), scaleByLevel(CHARACTERS.liexian, LEVEL_RULES.maxLevel), '等级封顶');
  assert.deepEqual(scaleByLevel(CHARACTERS.liexian, 0), scaleByLevel(CHARACTERS.liexian, 1), '等级下限');
});

// ---- 羁绊与卡牌换算 ----

test('同曲风上阵两人激活羁绊，默认阵容自带朋克与硬摇滚', () => {
  assert.deepEqual(activeBonds(['liexian', 'houqiang', 'dipin', 'kuaipai', 'wujian']), ['punk', 'hardrock']);
  assert.deepEqual(cfgWith().bonds, ['punk', 'hardrock']);
  // 全招募阵容：重金属与 Grunge 各两人，迷幻只有回声一人不激活。
  assert.deepEqual(activeBonds(['tieshou', 'shaxian', 'huisheng', 'zhongpai', 'maobian']), ['metal', 'grunge']);
  assert.deepEqual(activeBonds(['liexian', 'shaxian', 'huisheng', 'kuaipai', 'maobian']), ['punk', 'grunge']);
  // 五席最多同时激活两种羁绊。
  assert.deepEqual(activeBonds(['tieshou', 'shaxian', 'dipin', 'zhongpai', 'maobian']), ['metal', 'grunge']);
  assert.deepEqual(activeBonds(['liexian', 'houqiang', 'dipin', 'kuaipai', 'wujian']).length, 2);
});

test('朋克羁绊让朋克队员的间隔乘 0.90，其他人不变', () => {
  const cfg = cfgWith();
  approx(effectiveStats(cfg.musicians.lead, cfg.bonds, noMods()).interval, 0.9 * BOND_EFFECTS.punkInterval);
  approx(effectiveStats(cfg.musicians.drums, cfg.bonds, noMods()).interval, 4 * BOND_EFFECTS.punkInterval);
  approx(effectiveStats(cfg.musicians.rhythm, cfg.bonds, noMods()).interval, 1.1);
});

test('硬摇滚羁绊放大和弦扩散半径；宽扫弦先加后乘', () => {
  const cfg = cfgWith();
  const base = effectiveStats(cfg.musicians.rhythm, cfg.bonds, noMods());
  approx(num(base, 'spreadRadius'), 48 * BOND_EFFECTS.hardrockRadius);
  const wide = effectiveStats(cfg.musicians.rhythm, cfg.bonds, { ...noMods(), rhythm: { extraSpread: 0, radiusBonus: 20 } });
  approx(num(wide, 'spreadRadius'), (48 + 20) * BOND_EFFECTS.hardrockRadius);
});

test('迷幻羁绊放大减速时长；延音先加后乘', () => {
  const cfg = cfgWith(L({ bass: 'huisheng' }));
  assert.ok(cfg.bonds.includes('psychedelic'));
  approx(
    num(effectiveStats(cfg.musicians.special, cfg.bonds, noMods()), 'slowDuration'),
    1.5 * BOND_EFFECTS.psychedelicSlowDuration,
  );
  const mods: Modifiers = { ...noMods(), special: { durationBonus: 0.75, extraSlow: 0 } };
  approx(
    num(effectiveStats(cfg.musicians.special, cfg.bonds, mods), 'slowDuration'),
    (1.5 + 0.75) * BOND_EFFECTS.psychedelicSlowDuration,
  );
});

test('双踩减 1 秒，再叠朋克羁绊', () => {
  const mods = { ...noMods(), drums: { intervalCut: 1, charges: 1 } };
  const cfg = cfgWith();
  approx(effectiveStats(cfg.musicians.drums, cfg.bonds, mods).interval, (4 - 1) * BOND_EFFECTS.punkInterval);
  const heavy = cfgWith(L({ drums: 'zhongpai' }));
  approx(effectiveStats(heavy.musicians.drums, heavy.bonds, mods).interval, 4.8 - 1);
});

test('Slap 在角色自身标记增伤上加 10 个百分点', () => {
  const slap: Modifiers = { ...noMods(), bass: { markAmpBonus: 0.1, syncopation: false } };
  const dipin = effectiveStats(cfgWith().musicians.bass, [], slap);
  approx(num(dipin, 'markAmp'), 0.3);
  const huisheng = effectiveStats(cfgWith(L({ bass: 'huisheng' })).musicians.bass, [], slap);
  approx(num(huisheng, 'markAmp'), 0.26);
});

test('战斗快照带上关卡敌人参数、波次和舞台耐久', () => {
  const cfg = cfgWith();
  assert.equal(cfg.stageId, 'underground');
  assert.equal(cfg.waves.length, 6);
  assert.equal(cfg.stageHp, 100);
  assert.equal(cfg.enemies.elite.hp, 520, '第 1 关精英用候选值');
  assert.equal(stageById('finale').enemies.elite.hp, 560, '第 4 关精英更厚');
  const tuned = buildBattleConfig('underground', STARTER_LINEUP, () => 1, { stageHp: 120, enemies: { elite: { hp: 999 } } });
  assert.equal(tuned.stageHp, 120);
  assert.equal(tuned.enemies.elite.hp, 999);
  assert.equal(tuned.enemies.elite.speed, 28, '只覆盖指定字段');
  assert.equal(nextStageId('underground'), 'faststrike');
  assert.equal(nextStageId('finale'), null);
});

// ---- 羁绊与特性进入实战 ----

function tanky(run: ReturnType<typeof arena>, x: number) {
  const e = put(run, 'tank', x, FAR);
  e.hp = e.maxHp = 1e6;
  return e;
}

test('重金属羁绊：全队对厚血与精英的直接伤害乘 1.12', () => {
  const run = arena(1, undefined, cfgWith(L({ lead: 'tieshou', rhythm: 'shaxian', bass: 'huisheng', drums: 'zhongpai', special: 'maobian' })));
  only(run, 'rhythm');
  tanky(run, 180);
  const hit = hits(steps(run, 1), 'rhythm').find((h) => h.via === 'main');
  assert.ok(hit);
  approx(hit.amount, 8 * BOND_EFFECTS.metalHeavyDamage);
});

test('铁手打厚血与精英额外乘 1.15，打普通怪不乘', () => {
  const run = arena(1, undefined, cfgWith(L({ lead: 'tieshou' })));
  only(run, 'lead');
  const tank = tanky(run, 180);
  approx(hits(steps(run, 1), 'lead')[0].amount, 18 * 1.15);
  tank.alive = false;
  const normal = put(run, 'normal', 285, FAR);
  normal.hp = normal.maxHp = 1e6;
  const later = hits(steps(run, 69), 'lead');
  approx(later[later.length - 1].amount, 18);
});

test('Grunge 羁绊：带 Bass 标记的敌人对舞台伤害打八折，无标记不打折', () => {
  const run = arena(1, undefined, cfgWith(L({ rhythm: 'shaxian', special: 'maobian' })));
  assert.ok(run.config.bonds.includes('grunge'));
  const e = put(run, 'normal', 180, 509);
  e.atStage = true;
  e.attackTimer = 0.001;
  e.markRemaining = 5;
  steps(run, 1);
  approx(run.stageHp, 100 - 4 * BOND_EFFECTS.grungeMarkedStageDamage);
  e.markRemaining = 0;
  e.attackTimer = 0.001;
  steps(run, 1);
  approx(run.stageHp, 100 - 4 * BOND_EFFECTS.grungeMarkedStageDamage - 4);
});

test('减速同时延缓移动和贴台后的攻台计时', () => {
  const run = arena();
  // 血量拉满，确保怪在攻台前不会被乐队打死。
  const e = put(run, 'normal', 180, 509, 1e6);
  e.atStage = true;
  e.attackTimer = run.config.enemies.normal.attackInterval;
  e.slowRemaining = 10;
  steps(run, 96);
  approx(run.stageHp, 100);
  steps(run, 32);
  // 1.6 / 0.75 = 128 步后第一次攻台。
  approx(run.stageHp, 96, 1e-6);
});

test('减速中的怪移动变慢，减速结束后恢复', () => {
  const run = arena();
  const e = put(run, 'fast', 180, FAR);
  e.slowRemaining = 0.1;
  steps(run, 1);
  const y0 = e.y;
  steps(run, 1);
  approx(e.y - y0, 83 * 0.75 * DT);
  e.slowRemaining = 0;
  const y1 = e.y;
  steps(run, 1);
  approx(e.y - y1, 83 * DT);
});

test('Lv.5 的主音在实战里每击更重，但间隔不变', () => {
  const run = arena(1, undefined, cfgWith(L(), 5));
  only(run, 'lead');
  tanky(run, 180);
  const h = hits(advance(run, 3), 'lead');
  assert.equal(h.length, 4);
  approx(h[0].amount, 14 * (1 + 0.06 * 4));
});

test('卡牌按当前角色演算：选了延音后特殊乐器的减速时长实时变长', () => {
  const run = arena();
  only(run, 'special');
  const e = put(run, 'normal', 180, FAR);
  steps(run, 1);
  approx(e.slowRemaining, 1.5 - DT);
  grant(run, 'special_sustain');
  run.musicians.special.cooldown = 0;
  e.slowRemaining = 0;
  steps(run, 1);
  approx(e.slowRemaining, 1.5 + CARD_EFFECTS.sustainDurationBonus - DT);
});
