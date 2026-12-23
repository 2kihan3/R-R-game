import { test } from 'node:test';
import assert from 'node:assert/strict';
import { beginRun, recruit, settle, upgrade } from '../game/actions.ts';
import { PROFILE_STORAGE_KEY, createDefaultProfile, parseProfile, serializeProfile } from '../game/profile.ts';
import { createRng } from '../game/rng.ts';
import { ProfileStore, type KeyValueStorage } from './store.ts';
import type { PlayerProfile } from '../game/types.ts';

/** 可注入故障的内存存储。 */
class MemStorage implements KeyValueStorage {
  map = new Map<string, string>();
  failRead = false;
  failWrite = false;
  writes = 0;

  get(key: string) {
    if (this.failRead) return { ok: false as const };
    return { ok: true as const, value: this.map.get(key) ?? null };
  }

  set(key: string, value: string) {
    this.writes += 1;
    if (this.failWrite) return false;
    this.map.set(key, value);
    return true;
  }

  saved(): PlayerProfile | null {
    const raw = this.map.get(PROFILE_STORAGE_KEY);
    if (!raw) return null;
    const p = parseProfile(raw);
    return p.kind === 'ok' ? p.profile : null;
  }
}

const ready = (s: ProfileStore): PlayerProfile => {
  assert.equal(s.current.kind, 'ready');
  if (s.current.kind === 'ready') return s.current.profile;
  throw new Error('unreachable');
};

// ---- 读档 ----

test('没有存档：生成默认档案并立刻落盘', () => {
  const mem = new MemStorage();
  const store = new ProfileStore(mem);
  const state = store.load();
  assert.equal(state.kind, 'ready');
  assert.equal(state.kind === 'ready' && state.persistent, true);
  const saved = mem.saved();
  assert.ok(saved);
  assert.equal(saved.tickets, 1);
  assert.equal(saved.revision, 0);
});

test('存档写不进去：仍可游玩，但标记为本次会话内有效并给出提示', () => {
  const mem = new MemStorage();
  mem.failWrite = true;
  const store = new ProfileStore(mem);
  const state = store.load();
  assert.equal(state.kind, 'ready');
  if (state.kind !== 'ready') return;
  assert.equal(state.persistent, false);
  assert.match(state.notice ?? '', /写不进去/);
  // 会话模式下的改动只改内存，不碰存储。
  const r = store.commit((p) => upgrade(p, 'liexian'));
  assert.equal(r.ok, false, '经费 0 升不了级，原样带回原因');
  if (!r.ok) assert.equal(r.reason, 'not_enough_coins');
  assert.equal(mem.writes, 1, '只有开局那一次写入');
});

test('读不到存储：进入阻塞态，可以选择不读不写地先玩', () => {
  const mem = new MemStorage();
  mem.failRead = true;
  const store = new ProfileStore(mem);
  const state = store.load();
  assert.deepEqual(state, { kind: 'blocked', reason: 'unavailable', detail: state.kind === 'blocked' ? state.detail : '' });
  assert.equal(store.commit((p) => upgrade(p, 'liexian')).ok, false);
  store.playSession();
  const s = store.current;
  assert.equal(s.kind, 'ready');
  if (s.kind === 'ready') {
    assert.equal(s.persistent, false);
    assert.equal(s.profile.tickets, 1);
    const r = store.commit((p) => recruit(p, createRng(1)));
    assert.equal(r.ok, true);
    assert.equal(ready(store).tickets, 0, '扣券在内存里生效');
  }
  assert.equal(mem.writes, 0, '会话模式不写存储');
});

test('存档损坏：原存档原样保留，确认后才能覆盖', () => {
  const mem = new MemStorage();
  mem.map.set(PROFILE_STORAGE_KEY, '{oops');
  const store = new ProfileStore(mem);
  const state = store.load();
  assert.equal(state.kind, 'blocked');
  if (state.kind === 'blocked') assert.equal(state.reason, 'corrupt');
  assert.equal(mem.writes, 0, '读档不写');
  assert.equal(store.reset(), true);
  assert.equal(mem.map.get(PROFILE_STORAGE_KEY), serializeProfile(createDefaultProfile()));
  assert.equal(store.current.kind, 'ready');
});

test('存档损坏：选择不读不写地先玩，旧存档不被改动', () => {
  const mem = new MemStorage();
  mem.map.set(PROFILE_STORAGE_KEY, '{"schemaVersion": 1, "coins": -5}');
  const store = new ProfileStore(mem);
  store.load();
  store.playSession();
  store.commit((p) => ({ ok: true, profile: { ...p, coins: 999 }, value: 1 }));
  assert.equal(mem.map.get(PROFILE_STORAGE_KEY), '{"schemaVersion": 1, "coins": -5}');
});

test('存档来自更新的版本：不提供清除，原存档保留', () => {
  const mem = new MemStorage();
  const newer = JSON.stringify({ ...createDefaultProfile(), schemaVersion: 99 });
  mem.map.set(PROFILE_STORAGE_KEY, newer);
  const store = new ProfileStore(mem);
  const state = store.load();
  assert.equal(state.kind, 'blocked');
  if (state.kind === 'blocked') assert.equal(state.reason, 'unsupported');
  assert.equal(store.reset(), false, '更新版本的存档不能被旧游戏清除');
  assert.equal(mem.map.get(PROFILE_STORAGE_KEY), newer);
});

test('读到登记中的对局：按中断处理，清掉后保存，不发奖励', () => {
  const mem = new MemStorage();
  const p = createDefaultProfile();
  p.coins = 30;
  p.activeRun = { runId: 'old', stageId: 'underground' };
  p.revision = 4;
  mem.map.set(PROFILE_STORAGE_KEY, serializeProfile(p));
  const store = new ProfileStore(mem);
  store.load();
  const s = ready(store);
  assert.equal(s.activeRun, null);
  assert.equal(s.coins, 30, '中断的对局不发奖励');
  assert.equal(s.revision, 5);
  assert.equal(mem.saved()?.activeRun, null, '清理结果已落盘');
  // 版本号已经和存储对上，之后可以正常提交。
  assert.equal(store.commit((x) => beginRun(x, 'new')).ok, true);
});

test('重载时不接管别的标签页进行中的对局', () => {
  const mem = new MemStorage();
  const store = new ProfileStore(mem);
  store.load();
  // 另一个标签页开了一局并保存。
  const other = { ...createDefaultProfile(), revision: 7, activeRun: { runId: 'theirs', stageId: 'underground' as const } };
  mem.map.set(PROFILE_STORAGE_KEY, serializeProfile(other));
  store.reload();
  assert.equal(ready(store).activeRun?.runId, 'theirs');
  assert.equal(mem.saved()?.activeRun?.runId, 'theirs');
  // 本页此时开不了局，也不会把对方的那局结算掉。
  const r = store.commit((p) => settle(p, 'theirs', 'won', 6));
  assert.equal(r.ok, true, '同一 runId 的结算是合法的，但版本号以存储为准');
  assert.equal(mem.saved()?.activeRun, null);
});

// ---- 提交流程 ----

test('提交：计算、保存、生效三步一起完成', () => {
  const mem = new MemStorage();
  const store = new ProfileStore(mem);
  store.load();
  store.commit((p) => ({ ...beginRun(p, 'r1'), ok: true as const, profile: { ...p, coins: 100 }, value: 0 }));
  const r = store.commit((p) => upgrade(p, 'liexian'));
  assert.equal(r.ok, true);
  assert.equal(r.ok && r.value.level, 2);
  assert.equal(ready(store).coins, 40);
  assert.equal(mem.saved()?.coins, 40);
  assert.equal(mem.saved()?.roster.liexian, 2);
});

test('提交失败不留痕迹：档案和存储都不变', () => {
  const mem = new MemStorage();
  const store = new ProfileStore(mem);
  store.load();
  const before = mem.map.get(PROFILE_STORAGE_KEY);
  const r = store.commit((p) => upgrade(p, 'liexian'));
  assert.deepEqual(r, { ok: false, reason: 'not_enough_coins' });
  assert.equal(mem.map.get(PROFILE_STORAGE_KEY), before);
  assert.equal(ready(store).revision, 0);
});

test('保存失败：返回 save_failed，内存档案不变，存储恢复后可以重试', () => {
  const mem = new MemStorage();
  const store = new ProfileStore(mem);
  store.load();
  store.commit((p) => ({ ok: true, profile: { ...p, coins: 100 }, value: 0 }));
  mem.failWrite = true;
  const r = store.commit((p) => upgrade(p, 'liexian'));
  assert.deepEqual(r, { ok: false, reason: 'save_failed' });
  assert.equal(ready(store).coins, 100, '内存里还是旧档案');
  assert.equal(mem.saved()?.roster.liexian, 1);
  mem.failWrite = false;
  assert.equal(store.commit((p) => upgrade(p, 'liexian')).ok, true);
  assert.equal(mem.saved()?.roster.liexian, 2);
});

test('旧档：别的标签页写过之后拒绝提交，重载后恢复', () => {
  const mem = new MemStorage();
  const a = new ProfileStore(mem);
  const b = new ProfileStore(mem);
  a.load();
  b.load();
  // A 升了一级并保存。
  a.commit((p) => ({ ok: true, profile: { ...p, coins: 100 }, value: 0 }));
  assert.equal(a.commit((p) => upgrade(p, 'liexian')).ok, true);
  // B 收到存储变更通知。
  assert.equal(b.checkStale(), true);
  assert.equal(b.isStale, true);
  const before = serializeProfile(ready(b));
  const r = b.commit((p) => ({ ok: true, profile: { ...p, coins: 555 }, value: 0 }));
  assert.deepEqual(r, { ok: false, reason: 'stale' });
  assert.equal(serializeProfile(ready(b)), before, '旧页面的档案没被改动');
  assert.equal(mem.saved()?.coins, 40, '也没覆盖掉 A 的进度');
  // 重载拿到 A 的进度。
  b.reload();
  assert.equal(b.isStale, false);
  assert.equal(ready(b).roster.liexian, 2);
  assert.equal(b.commit((p) => ({ ok: true, profile: { ...p, coins: 41 }, value: 0 })).ok, true);
});

test('旧档：版本号没变时不算旧档；存档被清空也算旧档', () => {
  const mem = new MemStorage();
  const store = new ProfileStore(mem);
  store.load();
  assert.equal(store.checkStale(), false);
  // 自己提交后存储版本跟着变，仍然对得上。
  store.commit((p) => ({ ok: true, profile: { ...p, coins: 1 }, value: 0 }));
  assert.equal(store.checkStale(), false);
  mem.map.delete(PROFILE_STORAGE_KEY);
  assert.equal(store.checkStale(), true);
  assert.equal(store.commit((p) => ({ ok: true, profile: p, value: 0 })).ok, false);
});

test('旧档：中途清不掉对局的写入失败，也不影响之后提交', () => {
  const mem = new MemStorage();
  const p = createDefaultProfile();
  p.activeRun = { runId: 'old', stageId: 'underground' };
  p.revision = 3;
  mem.map.set(PROFILE_STORAGE_KEY, serializeProfile(p));
  mem.failWrite = true;
  const store = new ProfileStore(mem);
  store.load();
  assert.equal(ready(store).activeRun, null, '内存里已经清掉');
  mem.failWrite = false;
  assert.equal(store.commit((x) => beginRun(x, 'new')).ok, true, '不会误判成旧档');
  assert.equal(mem.saved()?.activeRun?.runId, 'new');
});

test('结算同一局只发一次奖励（仓库层）', () => {
  const mem = new MemStorage();
  const store = new ProfileStore(mem);
  store.load();
  store.commit((p) => beginRun(p, 'run-1'));
  const first = store.commit((p) => settle(p, 'run-1', 'won', 6));
  assert.equal(first.ok, true);
  assert.equal(first.ok && first.value.firstClear, true);
  const coinsAfterFirst = ready(store).coins;
  const again = store.commit((p) => settle(p, 'run-1', 'won', 6));
  assert.equal(again.ok, true);
  assert.equal(ready(store).coins, coinsAfterFirst, '重复提交不再加钱');
  assert.equal(mem.saved()?.cleared.length, 1);
});
