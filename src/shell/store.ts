/**
 * 档案仓库：读档、故障态、旧档检测，以及「先计算、再保存、成功才生效」的提交流程。
 * 不依赖 DOM 或平台对象，存储通过接口注入，读写故障可以在测试里模拟。
 */
import { abortRun, type ActionFailure, type ActionResult } from '../game/actions.ts';
import { createDefaultProfile, parseProfile, PROFILE_STORAGE_KEY, serializeProfile } from '../game/profile.ts';
import type { PlayerProfile } from '../game/types.ts';

export type StorageRead = { ok: true; value: string | null } | { ok: false };

export interface KeyValueStorage {
  get(key: string): StorageRead;
  set(key: string, value: string): boolean;
}

export type BlockReason = 'unavailable' | 'corrupt' | 'unsupported';

export type ProfileState =
  | { kind: 'unloaded' }
  /** ready：可以游玩。persistent 为 false 时不读不写存储，关闭后进度不保留。 */
  | { kind: 'ready'; profile: PlayerProfile; persistent: boolean; notice: string | null }
  /** blocked：原存档原样保留，不覆盖。 */
  | { kind: 'blocked'; reason: BlockReason; detail: string };

export type CommitFailure = ActionFailure | 'not_ready' | 'stale' | 'save_failed';

export type CommitResult<T> = { ok: true; value: T; profile: PlayerProfile } | { ok: false; reason: CommitFailure };

export const REASON_TEXT: Readonly<Record<CommitFailure, string>> = {
  not_enough_tickets: '招募券不够，通关可以再拿。',
  pool_empty: '首批乐手已经全部集齐。',
  not_owned: '还没有这名乐手。',
  max_level: '已经满级了。',
  not_enough_coins: '经费不够，再去演一场。',
  seat_mismatch: '这名乐手不属于这个席位。',
  stage_locked: '通关上一关后解锁。',
  lineup_invalid: '阵容不完整。',
  run_in_progress: '已经有一场演出在进行。',
  no_active_run: '没有进行中的演出。',
  run_mismatch: '这场演出已经失效。',
  invalid_argument: '操作无效。',
  not_ready: '存档还没准备好。',
  stale: '其他标签页更新了存档，先重载档案。',
  save_failed: '存档写入失败，请重试。',
};

export class ProfileStore {
  private state: ProfileState = { kind: 'unloaded' };
  private staleFlag = false;
  /** 最近一次和存储对上的版本号。提交前拿它和存储里的比，对不上说明别的标签页写过。 */
  private baseRevision = 0;
  private readonly storage: KeyValueStorage;

  // Node 直接跑 .ts 时不支持参数属性，这里显式赋值。
  constructor(storage: KeyValueStorage) {
    this.storage = storage;
  }

  get current(): ProfileState {
    return this.state;
  }

  get isStale(): boolean {
    return this.staleFlag;
  }

  /**
   * 读档。首次打开直接落盘；读到登记中的对局说明上一场演出随页面关闭中断了，清掉再继续，不发奖励。
   * reload 用于别的标签页写过之后重新读，这时不能动对方进行中的对局。
   */
  load(opts: { abortActiveRun?: boolean } = {}): ProfileState {
    this.staleFlag = false;
    const read = this.storage.get(PROFILE_STORAGE_KEY);
    if (!read.ok) {
      return this.set({ kind: 'blocked', reason: 'unavailable', detail: '读不到存储，可能是隐私模式或站点数据被禁用。' });
    }
    if (read.value === null || read.value === '') {
      const profile = createDefaultProfile();
      const persistent = this.storage.set(PROFILE_STORAGE_KEY, serializeProfile(profile));
      return this.set({
        kind: 'ready',
        profile,
        persistent,
        notice: persistent ? null : '存档写不进去，本次进度只在这次打开期间保留。',
      });
    }
    const parsed = parseProfile(read.value);
    if (parsed.kind === 'corrupt') return this.set({ kind: 'blocked', reason: 'corrupt', detail: `存档内容有问题：${parsed.reason}` });
    if (parsed.kind === 'unsupported') {
      return this.set({ kind: 'blocked', reason: 'unsupported', detail: `存档来自更新的版本（第 ${parsed.version} 版），当前游戏读不了。` });
    }
    this.baseRevision = parsed.profile.revision;
    if (opts.abortActiveRun === false || parsed.profile.activeRun === null) {
      return this.set({ kind: 'ready', profile: parsed.profile, persistent: true, notice: null });
    }
    const aborted = abortRun(parsed.profile, parsed.profile.activeRun.runId);
    const profile = aborted.ok ? aborted.profile : parsed.profile;
    // 清不掉也只是下次打开再清一次，不影响这次游玩。
    if (aborted.ok && this.storage.set(PROFILE_STORAGE_KEY, serializeProfile(profile))) {
      this.baseRevision = profile.revision;
    }
    return this.set({ kind: 'ready', profile, persistent: true, notice: null });
  }

  /** 存档被别的标签页改过：放弃本页的档案，重新读。 */
  reload(): ProfileState {
    return this.load({ abortActiveRun: false });
  }

  /**
   * 读不出来或版本更新时，可以不读不写地先玩一局。原存档保持原样。
   */
  playSession(): void {
    if (this.state.kind === 'ready') return;
    this.staleFlag = false;
    this.state = {
      kind: 'ready',
      profile: createDefaultProfile(),
      persistent: false,
      notice: '这次不读也不写存档，关闭后进度不保留。',
    };
  }

  /** 存档损坏时，玩家明确确认后用新档覆盖。只在损坏态可用，写入成功才生效。 */
  reset(): boolean {
    if (this.state.kind !== 'blocked' || this.state.reason !== 'corrupt') return false;
    const profile = createDefaultProfile();
    if (!this.storage.set(PROFILE_STORAGE_KEY, serializeProfile(profile))) return false;
    this.baseRevision = profile.revision;
    this.staleFlag = false;
    this.state = { kind: 'ready', profile, persistent: true, notice: '已用新存档重新开始。' };
    return true;
  }

  /** 存储里的版本号和本页对不上就标记为旧档，之后一律拒绝提交。返回当前是否旧档。 */
  checkStale(): boolean {
    if (this.state.kind !== 'ready' || !this.state.persistent) return this.staleFlag;
    const read = this.storage.get(PROFILE_STORAGE_KEY);
    if (!read.ok) return this.staleFlag;
    const parsed = read.value ? parseProfile(read.value) : null;
    // 存档被清空或改坏同样不能继续覆盖。
    if (!parsed || parsed.kind !== 'ok' || parsed.profile.revision !== this.baseRevision) this.staleFlag = true;
    return this.staleFlag;
  }

  /**
   * 提交一次局外改动：先在当前档案上计算，保存成功后才替换内存里的档案。
   * 任一步失败都不留痕迹：失败原因原样带回，档案和存储都不变。
   */
  commit<T>(action: (p: PlayerProfile) => ActionResult<T>): CommitResult<T> {
    const s = this.state;
    if (s.kind !== 'ready') return { ok: false, reason: 'not_ready' };
    if (s.persistent && this.checkStale()) return { ok: false, reason: 'stale' };
    const r = action(s.profile);
    if (!r.ok) return r;
    if (s.persistent) {
      if (!this.storage.set(PROFILE_STORAGE_KEY, serializeProfile(r.profile))) return { ok: false, reason: 'save_failed' };
      this.baseRevision = r.profile.revision;
    }
    this.state = { ...s, profile: r.profile, notice: s.notice };
    return { ok: true, value: r.value, profile: r.profile };
  }

  private set(next: ProfileState): ProfileState {
    this.state = next;
    return next;
  }
}
