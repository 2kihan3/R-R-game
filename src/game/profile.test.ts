import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  PROFILE_SCHEMA_VERSION,
  characterLevel,
  createDefaultProfile,
  currentStage,
  discoveredStyles,
  isStageUnlocked,
  lineupBonds,
  ownedCount,
  parseProfile,
  recruitPool,
  serializeProfile,
  styleMembers,
  styleOwned,
} from './profile.ts';
import { STAGES } from './content.ts';
import type { PlayerProfile } from './types.ts';

test('新存档：五名 Lv.1 初始乐手、默认阵容、1 张券、0 经费，第 1 关可打', () => {
  const p = createDefaultProfile();
  assert.equal(p.schemaVersion, PROFILE_SCHEMA_VERSION);
  assert.equal(p.tickets, 1);
  assert.equal(p.coins, 0);
  assert.equal(ownedCount(p), 5);
  assert.deepEqual(Object.values(p.roster), [1, 1, 1, 1, 1]);
  assert.equal(p.lineup.lead, 'liexian');
  assert.deepEqual(p.cleared, []);
  assert.equal(p.activeRun, null);
  assert.equal(isStageUnlocked(p, 'underground'), true);
  assert.equal(isStageUnlocked(p, 'faststrike'), false);
  assert.equal(currentStage(p).id, 'underground');
  assert.equal(recruitPool(p).length, 5);
  assert.deepEqual(lineupBonds(p), ['punk', 'hardrock']);
});

test('序列化后能原样解析回来', () => {
  const p = createDefaultProfile();
  p.coins = 120;
  p.revision = 7;
  p.cleared = ['underground'];
  p.activeRun = { runId: 'r1', stageId: 'faststrike' };
  p.lastRecruit = { characterId: 'tieshou' };
  p.lastSettle = { runId: 'r0', stageId: 'underground', outcome: 'won', wavesCleared: 6, firstClear: true, coins: 100, tickets: 1 };
  const back = parseProfile(serializeProfile(p));
  assert.equal(back.kind, 'ok');
  assert.deepEqual(back.kind === 'ok' && back.profile, p);
});

test('损坏的存档：不是 JSON、缺字段、类型不对', () => {
  assert.equal(parseProfile('{oops').kind, 'corrupt');
  assert.equal(parseProfile('null').kind, 'corrupt');
  assert.equal(parseProfile('[]').kind, 'corrupt');
  assert.equal(parseProfile('{}').kind, 'corrupt');
  assert.equal(parseProfile(JSON.stringify({ ...createDefaultProfile(), coins: -1 })).kind, 'corrupt');
  assert.equal(parseProfile(JSON.stringify({ ...createDefaultProfile(), tickets: 1.5 })).kind, 'corrupt');
  assert.equal(parseProfile(JSON.stringify({ ...createDefaultProfile(), revision: 'x' })).kind, 'corrupt');
});

test('损坏的存档：引用了未知或不一致的内容', () => {
  const base = createDefaultProfile();
  assert.equal(parseProfile(JSON.stringify({ ...base, roster: { ...base.roster, ghost: 1 } })).kind, 'corrupt', '未知角色');
  assert.equal(parseProfile(JSON.stringify({ ...base, roster: { ...base.roster, liexian: 9 } })).kind, 'corrupt', '等级越界');
  assert.equal(parseProfile(JSON.stringify({ ...base, lineup: { ...base.lineup, lead: 'houqiang' } })).kind, 'corrupt', '席位不匹配');
  assert.equal(parseProfile(JSON.stringify({ ...base, lineup: { ...base.lineup, lead: 'tieshou' } })).kind, 'corrupt', '上阵了未拥有的角色');
  assert.equal(parseProfile(JSON.stringify({ ...base, cleared: ['nowhere'] })).kind, 'corrupt', '未知关卡');
  assert.equal(parseProfile(JSON.stringify({ ...base, lastStage: 3 })).kind, 'corrupt');
  assert.equal(parseProfile(JSON.stringify({ ...base, activeRun: { runId: '', stageId: 'underground' } })).kind, 'corrupt');
  assert.equal(parseProfile(JSON.stringify({ ...base, lastSettle: { runId: 'r', stageId: 'underground', outcome: 'tie' } })).kind, 'corrupt');
});

test('版本不兼容：更高版本的存档原样保留并报 unsupported', () => {
  const newer = JSON.stringify({ ...createDefaultProfile(), schemaVersion: PROFILE_SCHEMA_VERSION + 1 });
  assert.deepEqual(parseProfile(newer), { kind: 'unsupported', version: PROFILE_SCHEMA_VERSION + 1 });
  assert.equal(parseProfile(JSON.stringify({ ...createDefaultProfile(), schemaVersion: 0 })).kind, 'corrupt');
});

test('解析时丢弃未知字段并去重已通关列表', () => {
  const base = createDefaultProfile();
  const raw = JSON.stringify({ ...base, cleared: ['underground', 'underground'], hacker: true });
  const back = parseProfile(raw);
  assert.equal(back.kind, 'ok');
  if (back.kind === 'ok') {
    assert.deepEqual(back.profile.cleared, ['underground']);
    assert.equal('hacker' in back.profile, false);
  }
});

test('关卡解锁与推荐关卡', () => {
  const p = createDefaultProfile();
  assert.equal(isStageUnlocked(p, 'heavysiege'), false);
  // 首通第 1 关后，结算会把最近选关顺延到第 2 关。
  const cleared: PlayerProfile = { ...p, cleared: ['underground'], lastStage: 'faststrike' };
  assert.equal(isStageUnlocked(cleared, 'faststrike'), true);
  assert.equal(isStageUnlocked(cleared, 'heavysiege'), false, '要通关第 2 关才解锁第 3 关');
  assert.equal(currentStage(cleared).id, 'faststrike');
  assert.equal(currentStage({ ...cleared, lastStage: 'heavysiege' }).id, 'faststrike', '最近选的关被锁时回退到可挑战的');
  assert.equal(currentStage({ ...cleared, lastStage: 'underground' }).id, 'underground', '主动重打已通关的关会被尊重');
  const all = { ...cleared, cleared: STAGES.map((s) => s.id) };
  assert.equal(currentStage({ ...all, lastStage: 'finale' }).id, 'finale');
});

test('图鉴计数：拥有数、每种曲风的发现与集齐、未招募不改变收集', () => {
  const p = createDefaultProfile();
  assert.deepEqual(styleMembers('punk'), ['liexian', 'kuaipai']);
  assert.deepEqual(styleOwned(p, 'punk'), ['liexian', 'kuaipai']);
  assert.deepEqual(styleOwned(p, 'grunge'), []);
  // 初始阵容里的雾键是迷幻摇滚，所以新存档已发现三种曲风。
  assert.deepEqual(discoveredStyles(p), ['punk', 'hardrock', 'psychedelic']);
  p.roster = { ...p.roster, shaxian: 1 };
  assert.deepEqual(styleOwned(p, 'grunge'), ['shaxian']);
  assert.deepEqual(discoveredStyles(p), ['punk', 'hardrock', 'psychedelic', 'grunge']);
  assert.equal(ownedCount(p), 6);
  assert.equal(characterLevel(p, 'shaxian'), 1);
  assert.equal(characterLevel(p, 'maobian'), undefined);
  // 只拥有但没上阵不激活羁绊
  assert.equal(lineupBonds(p).includes('grunge'), false);
});
