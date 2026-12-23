import { test } from 'node:test';
import assert from 'node:assert/strict';
import { abortRun, beginRun, deploy, recruit, selectStage, settle, upgrade } from './actions.ts';
import { LEVEL_RULES, REWARD_RULES } from './config.ts';
import { STAGES } from './content.ts';
import { createDefaultProfile, isStageUnlocked, ownedCount, recruitPool } from './profile.ts';
import { createRng } from './rng.ts';
import type { ActionResult } from './actions.ts';
import type { CharacterId, PlayerProfile } from './types.ts';

/** 断言成功并取出结果。 */
function pass<T>(_p: PlayerProfile, r: ActionResult<T>): { profile: PlayerProfile; value: T } {
  if (!r.ok) throw new Error(`期望成功，实际失败：${r.reason}`);
  return { profile: r.profile, value: r.value };
}

function fail(r: { ok: boolean; reason?: string }, reason: string): void {
  assert.equal(r.ok, false, '期望失败');
  assert.equal(r.reason, reason);
}

/** 开一局并返回登记了活动场次的档案。 */
function started(p = createDefaultProfile(), runId = 'run-1'): PlayerProfile {
  return pass(p, beginRun(p, runId)).profile;
}

test('每个成功的动作让 revision 加一，且不改入参', () => {
  const p = createDefaultProfile();
  const before = JSON.stringify(p);
  const { profile } = pass(p, recruit(p, createRng(1)));
  assert.equal(JSON.stringify(p), before, '入参不应被修改');
  assert.equal(profile.revision, p.revision + 1);
});

// ---- 招募 ----

test('招募：扣 1 张券，获得 Lv.1 的新角色，阵容不自动改变', () => {
  const p = createDefaultProfile();
  const { profile, value: id } = pass(p, recruit(p, createRng(42)));
  assert.equal(profile.tickets, 0);
  assert.equal(profile.roster[id], 1);
  assert.equal(profile.lineup.lead, p.lineup.lead, '只在玩家主动换人时改变阵容');
  assert.deepEqual(profile.lastRecruit, { characterId: id });
});

test('招募等概率且固定 seed 可复现，五名候选都能被抽到', () => {
  const a = pass(createDefaultProfile(), recruit(createDefaultProfile(), createRng(9))).value;
  const b = pass(createDefaultProfile(), recruit(createDefaultProfile(), createRng(9))).value;
  assert.equal(a, b);
  const seen = new Set<CharacterId>();
  for (let seed = 1; seed <= 200; seed++) {
    const p = createDefaultProfile();
    seen.add(pass(p, recruit(p, createRng(seed))).value);
  }
  assert.equal(seen.size, 5);
});

test('五张券可以集齐，没有重复；之后提示已集齐', () => {
  let p: PlayerProfile = { ...createDefaultProfile(), tickets: 5 };
  for (let i = 0; i < 5; i++) {
    const r = recruit(p, createRng(100 + i));
    const { profile, value: id } = pass(p, r);
    assert.equal(p.roster[id], undefined, '不应抽到已有的');
    p = profile;
  }
  assert.equal(ownedCount(p), 10);
  assert.equal(p.tickets, 0);
  assert.deepEqual(recruitPool(p), []);
  fail(recruit(p, createRng(1)), 'pool_empty');
});

test('券不足时拒绝招募', () => {
  const p = createDefaultProfile();
  p.tickets = 0;
  fail(recruit(p, createRng(1)), 'not_enough_tickets');
});

// ---- 升级 ----

test('升级：按 60 / 90 / 130 / 180 扣经费，最高 Lv.5', () => {
  let p: PlayerProfile = { ...createDefaultProfile(), coins: 1000 };
  for (let level = 1; level < LEVEL_RULES.maxLevel; level++) {
    const cost = LEVEL_RULES.upgradeCosts[level - 1];
    const r = upgrade(p, 'liexian');
    const { profile, value } = pass(p, r);
    assert.deepEqual(value, { level: level + 1, cost });
    p = profile;
    assert.equal(p.coins, 1000 - LEVEL_RULES.upgradeCosts.slice(0, level).reduce((a, b) => a + b, 0));
    assert.equal(p.roster.liexian, level + 1);
  }
  fail(upgrade(p, 'liexian'), 'max_level');
  assert.equal(p.coins, 540, '满级后不再扣钱');
});

test('未拥有、经费不足时拒绝升级', () => {
  const p = createDefaultProfile();
  fail(upgrade(p, 'tieshou'), 'not_owned');
  fail(upgrade({ ...p, coins: 59 }, 'liexian'), 'not_enough_coins');
  assert.equal(pass(p, upgrade({ ...p, coins: 60 }, 'liexian')).value.level, 2);
});

// ---- 换人与选关 ----

test('只能用已拥有的同席位角色填席', () => {
  const p = createDefaultProfile();
  fail(deploy(p, 'lead', 'tieshou'), 'not_owned');
  fail(deploy(p, 'lead', 'houqiang'), 'seat_mismatch');
  const owned: PlayerProfile = { ...p, roster: { ...p.roster, huisheng: 1 } };
  const { profile } = pass(owned, deploy(owned, 'bass', 'huisheng'));
  assert.equal(profile.lineup.bass, 'huisheng');
  assert.equal(profile.revision, owned.revision + 1);
});

test('换上已在阵的人不产生新档案', () => {
  const p = createDefaultProfile();
  const r = deploy(p, 'drums', 'kuaipai');
  assert.equal(r.ok, true);
  assert.equal(r.profile, p, '没有变化就不该增加 revision');
});

test('只能选择已解锁的关卡', () => {
  const p = createDefaultProfile();
  fail(selectStage(p, 'finale'), 'stage_locked');
  const cleared: PlayerProfile = { ...p, cleared: ['underground'] };
  assert.equal(isStageUnlocked(cleared, 'faststrike'), true);
  assert.equal(pass(cleared, selectStage(cleared, 'faststrike')).profile.lastStage, 'faststrike');
});

// ---- 开局 ----

test('开局：登记活动场次并生成快照，快照里的阵容和等级来自档案', () => {
  const p: PlayerProfile = { ...createDefaultProfile(), roster: { ...createDefaultProfile().roster, tieshou: 2 }, lineup: { ...createDefaultProfile().lineup, lead: 'tieshou' } };
  const { profile, value: cfg } = pass(p, beginRun(p, 'run-1'));
  assert.equal(cfg.stageId, 'underground');
  assert.equal(cfg.musicians.lead.characterId, 'tieshou');
  assert.equal(cfg.musicians.lead.level, 2);
  assert.deepEqual(profile.activeRun, { runId: 'run-1', stageId: 'underground' });
});

test('阵容不完整、关卡被锁或已有对局时拒绝开局', () => {
  const p = createDefaultProfile();
  fail(beginRun(p, ''), 'invalid_argument');
  fail(beginRun({ ...p, lastStage: 'finale' }, 'r'), 'stage_locked');
  fail(beginRun({ ...p, lineup: { ...p.lineup, bass: 'houqiang' } }, 'r'), 'lineup_invalid');
  fail(beginRun({ ...p, activeRun: { runId: 'x', stageId: 'underground' } }, 'r'), 'run_in_progress');
});

// ---- 结算 ----

test('首通：一次性发首通经费和券，解锁下一关', () => {
  const p = started();
  const { profile, value: receipt } = pass(p, settle(p, 'run-1', 'won', 6));
  const stage = STAGES[0];
  assert.deepEqual(receipt, {
    runId: 'run-1',
    stageId: 'underground',
    outcome: 'won',
    wavesCleared: 6,
    firstClear: true,
    coins: stage.rewards.firstClearCoins,
    tickets: stage.rewards.firstClearTickets,
  });
  assert.equal(profile.coins, stage.rewards.firstClearCoins);
  assert.equal(profile.tickets, 2);
  assert.deepEqual(profile.cleared, ['underground']);
  assert.equal(profile.activeRun, null);
  assert.equal(isStageUnlocked(profile, 'faststrike'), true);
  assert.equal(profile.lastStage, 'faststrike', '首通后推荐关卡顺延到下一关');
});

test('重复通关只发重打额，不再发券；重打后推荐关卡停在所选的关', () => {
  const firstActive = started();
  const first = pass(firstActive, settle(firstActive, 'run-1', 'won', 6)).profile;
  const replayBase = pass(first, selectStage(first, 'underground')).profile;
  const secondActive = started(replayBase, 'run-2');
  const second = pass(secondActive, settle(secondActive, 'run-2', 'won', 6));
  assert.equal(second.value.stageId, 'underground');
  assert.equal(second.value.firstClear, false);
  assert.equal(second.value.coins, STAGES[0].rewards.repeatCoins);
  assert.equal(second.value.tickets, 0);
  assert.equal(second.profile.lastStage, 'underground', '不是首通就不顺延');
});

test('失败按已清波数发经费，每波 4，最多 20', () => {
  const a = started();
  const three = pass(a, settle(a, 'run-1', 'lost', 3)).value;
  assert.equal(three.coins, 3 * REWARD_RULES.failCoinsPerWave);
  const b = started(createDefaultProfile(), 'r2');
  const capped = pass(b, settle(b, 'r2', 'lost', 9)).value;
  assert.equal(capped.coins, REWARD_RULES.failCoinsMax);
  const c = started(createDefaultProfile(), 'r3');
  const zero = pass(c, settle(c, 'r3', 'lost', 0)).value;
  assert.equal(zero.coins, 0);
  assert.equal(zero.tickets, 0);
});

test('同一 runId 只结算一次：重复提交拿回同一张凭证，钱包不再增加', () => {
  const active = started();
  const first = settle(active, 'run-1', 'won', 6);
  assert.equal(first.ok, true);
  if (!first.ok) return;
  const again = settle(first.profile, 'run-1', 'won', 6);
  assert.equal(again.ok, true);
  if (!again.ok) return;
  assert.deepEqual(again.value, first.value);
  assert.equal(again.profile, first.profile, '重复结算不产生新档案');
});

test('没有活动场次或 runId 对不上时拒绝结算', () => {
  fail(settle(createDefaultProfile(), 'ghost', 'won', 6), 'no_active_run');
  fail(settle(started(), 'wrong', 'won', 6), 'run_mismatch');
  const settled = { ...started(), activeRun: null };
  fail(settle(settled, 'run-1', 'won', 6), 'no_active_run');
});

test('主动退出：清掉活动场次，不发奖励，钱包不变', () => {
  const p = { ...started(), coins: 50 };
  const { profile } = pass(p, abortRun(p, 'run-1'));
  assert.equal(profile.activeRun, null);
  assert.equal(profile.coins, 50);
  assert.equal(profile.tickets, 1);
  fail(abortRun(p, 'other'), 'run_mismatch');
  const idle = createDefaultProfile();
  assert.equal(pass(idle, abortRun(idle, 'any')).profile, idle, '没有活动场次时不产生新档案');
});

test('非法参数被拒绝', () => {
  fail(settle(started(), 'run-1', 'draw' as 'won', 6), 'invalid_argument');
  fail(settle(started(), 'run-1', 'won', -1), 'invalid_argument');
  fail(settle(started(), 'run-1', 'won', 1.5), 'invalid_argument');
});
