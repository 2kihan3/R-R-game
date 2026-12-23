/**
 * 应用壳：档案仓库、视图路由、固定步长主循环、输入映射和静音偏好。
 * 大厅页面只读档案；局外改动一律走仓库的 commit（先算、再存、成功才生效）。
 * 战斗逻辑全在 game 层，这里只负责调度和把事件分给特效与音频。
 */
import { abortRun, beginRun, deploy, recruit, selectStage, settle, upgrade } from '../game/actions.ts';
import { nextStageId } from '../game/battle.ts';
import { CHARACTERS, stageById } from '../game/content.ts';
import { STEP_HZ } from '../game/config.ts';
import { PROFILE_STORAGE_KEY } from '../game/profile.ts';
import { createRng } from '../game/rng.ts';
import { chooseCard, chosenSummary, createSeed, getWave, pause, resume, startRun, step } from '../game/run.ts';
import { ProfileStore, REASON_TEXT, type CommitFailure, type CommitResult } from './store.ts';
import { backView, homeView, tabRoot, type CharacterFrom, type NavTab, type View } from './views.ts';
import { Renderer, type BattleUi } from '../render/renderer.ts';
import { Effects } from '../render/effects.ts';
import type { Banner, Toast } from '../render/screens.ts';
import type { AudioCue, Platform } from '../platform/types.ts';
import type { ActionResult } from '../game/actions.ts';
import type { CharacterId, GameEvent, Outcome, PlayerProfile, RunState, SeatId, SettlementReceipt, StageId, StyleId } from '../game/types.ts';

const STEP_MS = 1000 / STEP_HZ;
/** 每帧最多补的步数，长暂停后不追赶。 */
const MAX_STEPS = 5;
const MUTE_KEY = 'rrtd.muted';
/** 一次提交之后的锁定时间，挡掉双击造成的两次升级或两次招募。 */
const COMMIT_LOCK_MS = 350;
const TOAST_LIFE = 2.2;
/** 清除存档的二次确认有效期。 */
const RESET_ARM_MS = 4000;

export interface AppOptions {
  /** 固定 seed，便于复现和对比选卡。招募也从这个数派生。 */
  fixedSeed?: number;
  /** 生成对局编号，测试里可替换成固定值。 */
  newRunId?: () => string;
}

export interface App {
  start(): void;
  debug: {
    state(): RunState | null;
    view(): string;
    profile(): PlayerProfile | null;
    storeState(): string;
    receipt(): SettlementReceipt | null;
    muted(): boolean;
    layout(): { scale: number; ox: number; oy: number };
    hits(): { id: string; label: string; x: number; y: number; w: number; h: number }[];
    advance(seconds: number): void;
  };
}

function defaultRunId(): string {
  return `${Date.now().toString(36)}-${Math.floor(Math.random() * 0xffffff).toString(36)}`;
}

function cueFor(e: GameEvent): AudioCue | null {
  switch (e.type) {
    case 'hit':
      return e.via === 'solo' ? 'solo' : 'hit';
    case 'kill':
      return 'kill';
    case 'mark':
      return 'mark';
    case 'slow':
      return 'slow';
    case 'drumGrant':
      return 'drum';
    case 'buffConsume':
      return 'buff';
    case 'stageHit':
      return 'stageHit';
    case 'waveClear':
      return 'waveClear';
    case 'cardChosen':
      return 'cardChosen';
    case 'win':
      return 'win';
    case 'lose':
      return 'lose';
    default:
      return null;
  }
}

function characterFrom(view: View): CharacterFrom {
  switch (view.name) {
    case 'lineup':
    case 'seat':
      return 'lineup';
    case 'codex':
      return 'codex';
    case 'style':
      return 'style';
    case 'gacha':
    case 'recruit':
      return 'gacha';
    default:
      return 'lineup';
  }
}

export function createApp(platform: Platform, opts: AppOptions = {}): App {
  const renderer = new Renderer(
    platform.canvas,
    platform.createOffscreenCanvas ? () => platform.createOffscreenCanvas!() : undefined,
  );
  const applyViewport = (): void => {
    renderer.resize(platform.getViewport());
    const l = renderer.layout();
    platform.a11y?.setLayout(l.scale, l.ox, l.oy);
  };
  applyViewport();
  platform.onResize(applyViewport);

  const newRunId = opts.newRunId ?? defaultRunId;
  const store = new ProfileStore(platform.storage);
  store.load();

  const muteRead = platform.storage.get(MUTE_KEY);
  let muted = muteRead.ok && muteRead.value === '1';
  platform.audio.setMuted(muted);

  let view: View = homeView();
  let battle: BattleUi | null = null;
  let pressed: string | null = null;
  let focused: string | null = null;
  let banner: Banner | null = null;
  let toast: Toast | null = null;
  let lockUntil = -1;
  let resetArmedAt = -1;
  let acc = 0;
  let last = 0;
  let clock = 0;
  let started = false;
  let resetClock = true;
  let recruitSeq = 0;

  const log = (...args: unknown[]): void => platform.log(...args);

  const showToast = (text: string): void => {
    toast = { text, t: 0, life: TOAST_LIFE };
  };

  const ingest = (e: GameEvent): void => {
    if (battle) battle.effects.handle(e);
    const cue = cueFor(e);
    if (cue) platform.audio.play(cue);
    if (e.type === 'waveStart' && battle) {
      // 第一波的横幅顺带报出这是第几关。
      const stage = stageById(battle.run.config.stageId);
      banner =
        e.wave === 1
          ? { title: `第 ${stage.index} 关 · ${stage.name}`, sub: `第 1 波 · ${getWave(battle.run).name}`, t: 0, life: 1.9 }
          : { title: `第 ${e.wave} 波`, sub: getWave(battle.run).name, t: 0, life: 1.6 };
    } else if (e.type === 'cardChosen') {
      if (battle) log(`[card] wave=${battle.run.wave - 1} card=${e.card}`);
    } else if (e.type === 'win' || e.type === 'lose') {
      if (battle) log(`[end] ${e.type} wave=${battle.run.wave} seed=${battle.run.seed} chosen=${chosenSummary(battle.run)}`);
    }
  };

  const leaveBattle = (): void => {
    battle = null;
    banner = null;
    pressed = null;
    acc = 0;
  };

  /** 开局：登记对局并生成战斗快照。大厅里不可能有进行中的对局，档案里残留的登记一定来自没清掉的那局。 */
  const startBattle = (): void => {
    const runId = newRunId();
    let opened = store.commit((p) => beginRun(p, runId));
    if (!opened.ok && opened.reason === 'run_in_progress') {
      const cleaned = store.commit((p) => (p.activeRun ? abortRun(p, p.activeRun.runId) : { ok: false as const, reason: 'no_active_run' as const }));
      if (cleaned.ok) opened = store.commit((p) => beginRun(p, runId));
    }
    if (!opened.ok) {
      showToast(REASON_TEXT[opened.reason]);
      return;
    }
    lockUntil = clock + COMMIT_LOCK_MS;
    const seed = opts.fixedSeed ?? createSeed();
    const startedRun = startRun(opened.value, seed);
    battle = { runId, run: startedRun.run, effects: new Effects(startedRun.run), receipt: null, settleError: null, exitConfirm: false };
    view = { name: 'battle' };
    banner = null;
    toast = null;
    acc = 0;
    log(`[run] ${runId} stage=${opened.value.stageId} seed=${seed}${opts.fixedSeed !== undefined ? ' (fixed)' : ''}`);
    for (const e of startedRun.events) ingest(e);
  };

  /** 对局结束后结算一次。没写进存档时把原因留在结算页，由玩家重试。 */
  const trySettle = (b: BattleUi): void => {
    const outcome: Outcome = b.run.phase === 'won' ? 'won' : 'lost';
    const wavesCleared = outcome === 'won' ? b.run.config.waves.length : Math.max(0, b.run.wave - 1);
    const runId = b.runId;
    const r = store.commit((p) => settle(p, runId, outcome, wavesCleared));
    if (r.ok) {
      b.receipt = r.value;
      log(`[settle] ${runId} ${outcome} coins=${r.value.coins} tickets=${r.value.tickets} firstClear=${r.value.firstClear}`);
    } else {
      b.settleError = REASON_TEXT[r.reason];
      log(`[settle] ${runId} failed: ${r.reason}`);
    }
  };

  const toggleMute = (): void => {
    muted = !muted;
    platform.audio.setMuted(muted);
    platform.storage.set(MUTE_KEY, muted ? '1' : '0');
  };

  const nextRecruitSeed = (): number => {
    if (opts.fixedSeed === undefined) return createSeed();
    recruitSeq += 1;
    return (opts.fixedSeed + recruitSeq * 7919) >>> 0;
  };

  /** 防连点锁期间的提交带 locked，静默忽略，不弹提示。导航类点击不受锁影响。 */
  type SubmitResult<T> = CommitResult<T> | { ok: false; reason: 'locked' };
  type SubmitFailure = { ok: false; reason: CommitFailure | 'locked' };

  /** 提交一次局外改动，失败时把原因弹出来。 */
  const submit = <T>(action: (p: PlayerProfile) => ActionResult<T>): SubmitResult<T> => {
    if (clock < lockUntil) return { ok: false, reason: 'locked' };
    return store.commit(action);
  };

  /** 和 submit 一样，但只在成功时锁定一小段时间，用来挡掉双击。 */
  const submitLocked = <T>(action: (p: PlayerProfile) => ActionResult<T>): SubmitResult<T> => {
    const r = submit(action);
    if (r.ok) lockUntil = clock + COMMIT_LOCK_MS;
    return r;
  };

  const explain = (r: SubmitFailure): void => {
    if (r.reason !== 'locked') showToast(REASON_TEXT[r.reason]);
  };

  const dispatch = (id: string): void => {
    platform.audio.play('click');
    if (id === 'sound') {
      toggleMute();
      return;
    }

    const s = store.current;
    // 存档没准备好：只有故障页上的几个按钮可用。
    if (s.kind !== 'ready') {
      if (id === 'session') {
        store.playSession();
        view = homeView();
        resetArmedAt = -1;
      } else if (id === 'retryLoad') {
        store.load();
      } else if (id === 'reset') {
        if (resetArmedAt >= 0 && clock - resetArmedAt < RESET_ARM_MS) {
          if (store.reset()) view = homeView();
          else showToast('清除失败，存储还是不可用。');
          resetArmedAt = -1;
        } else {
          resetArmedAt = clock;
        }
      }
      return;
    }

    if (id === 'reload') {
      store.reload();
      showToast('已重新读取存档。');
      return;
    }
    if (id.startsWith('nav:')) {
      view = tabRoot(id.slice(4) as NavTab);
      return;
    }
    if (id === 'back') {
      const target = backView(view);
      if (target) view = target;
      return;
    }

    if (view.name === 'battle' && battle) {
      dispatchBattle(id, battle);
      return;
    }

    if (id === 'start') {
      startBattle();
      return;
    }
    if (id === 'stages') {
      view = { name: 'stages' };
      return;
    }
    if (id.startsWith('stage:')) {
      const r = submit((p) => selectStage(p, id.slice(6) as StageId));
      if (r.ok) view = homeView();
      else explain(r);
      return;
    }
    if (id.startsWith('seat:')) {
      view = { name: 'seat', seat: id.slice(5) as SeatId };
      return;
    }
    if (id.startsWith('char:')) {
      view = { name: 'character', id: id.slice(5) as CharacterId, from: characterFrom(view) };
      return;
    }
    if (id.startsWith('style:')) {
      view = { name: 'style', id: id.slice(6) as StyleId };
      return;
    }
    if (id.startsWith('tab:')) {
      view = { name: 'codex', tab: id === 'tab:styles' ? 'styles' : 'musicians' };
      return;
    }
    if (id === 'gacha') {
      view = { name: 'gacha' };
      return;
    }

    if (view.name === 'character') {
      const cid = view.id;
      const seat = CHARACTERS[cid].seat;
      const owned = s.profile.roster[cid] !== undefined;
      if (id === 'deploy' && owned) {
        const r = submitLocked((p) => deploy(p, seat, cid));
        if (r.ok) {
          showToast(`${CHARACTERS[cid].name} 已上阵，下一局生效。`);
          view = { name: 'seat', seat };
        } else explain(r);
      } else if (id === 'upgrade' && owned) {
        const r = submitLocked((p) => upgrade(p, cid));
        if (r.ok) showToast(`${CHARACTERS[cid].name} 升到 Lv.${r.value.level}，下一局生效。`);
        else explain(r);
      }
      return;
    }

    if (view.name === 'gacha') {
      if (id === 'recruit') {
        const r = submitLocked((p) => recruit(p, createRng(nextRecruitSeed())));
        if (r.ok) view = { name: 'recruit', id: r.value };
        else explain(r);
      } else if (id === 'lastRecruit' && s.profile.lastRecruit) {
        view = { name: 'recruit', id: s.profile.lastRecruit.characterId };
      }
      return;
    }
    if (view.name === 'recruit' && id === 'deployGo') {
      view = { name: 'seat', seat: CHARACTERS[view.id].seat };
    }
  };

  const dispatchBattle = (id: string, b: BattleUi): void => {
    const phase = b.run.phase;
    if (id === 'pause' && phase === 'battle') {
      for (const e of pause(b.run, 'user')) ingest(e);
      return;
    }
    if (phase === 'paused') {
      if (id === 'resume' || id === 'exitCancel') {
        b.exitConfirm = false;
        if (id === 'resume') for (const e of resume(b.run)) ingest(e);
        return;
      }
      if (id === 'exit') {
        b.exitConfirm = true;
        return;
      }
      if (id === 'exitConfirm') {
        // 存档写不进去也要让人离开对局；残留的登记下次开局时会自动清掉。
        const r = store.commit((p) => abortRun(p, b.runId));
        leaveBattle();
        view = homeView();
        if (!r.ok) showToast(`已退出，但${REASON_TEXT[r.reason]}`);
        return;
      }
    }
    if (id.startsWith('card:') && phase === 'card') {
      for (const e of chooseCard(b.run, Number(id.slice(5)))) ingest(e);
      return;
    }
    if (phase !== 'won' && phase !== 'lost') return;

    if (id === 'settleRetry') {
      b.settleError = null;
      return;
    }
    const receipt = b.receipt;
    if (!receipt) return;
    if (id === 'next' || id === 'retry') {
      const target = id === 'next' ? nextStageId(receipt.stageId) : receipt.stageId;
      if (target) {
        const r = submit((p) => selectStage(p, target));
        if (!r.ok) {
          explain(r);
          return;
        }
      }
      startBattle();
      return;
    }
    if (id === 'home' || id === 'resultLineup' || id === 'resultGacha') {
      leaveBattle();
      view = id === 'resultLineup' ? { name: 'lineup' } : id === 'resultGacha' ? { name: 'gacha' } : homeView();
    }
  };

  const frame = (now: number): void => {
    if (!started || resetClock) {
      last = now;
      started = true;
      resetClock = false;
    }
    const dtMs = Math.min(Math.max(0, now - last), 100);
    last = now;
    clock = now;

    const b = battle;
    if (b) {
      if (b.run.phase === 'battle') {
        acc += dtMs;
        let n = 0;
        while (acc >= STEP_MS && n < MAX_STEPS) {
          for (const e of step(b.run)) ingest(e);
          acc -= STEP_MS;
          n += 1;
        }
        // 帧时间过长时丢弃积压，避免回来后连跳。
        if (n >= MAX_STEPS && acc >= STEP_MS) acc = 0;
      } else {
        acc = 0;
      }
      b.effects.update(dtMs / 1000);
      // 一局只结算一次：凭证或失败原因记下之后不再进这里。
      if ((b.run.phase === 'won' || b.run.phase === 'lost') && b.receipt === null && b.settleError === null) trySettle(b);
    }

    if (banner) {
      banner.t += dtMs / 1000;
      if (banner.t >= banner.life) banner = null;
    }
    if (toast) {
      toast.t += dtMs / 1000;
      if (toast.t >= toast.life) toast = null;
    }

    focused = platform.a11y?.focusedId() ?? null;
    renderer.draw({
      view,
      store: store.current,
      stale: store.isStale,
      resetArmed: resetArmedAt >= 0 && clock - resetArmedAt < RESET_ARM_MS,
      battle: b,
      muted,
      pressed,
      focused,
      banner,
      toast,
      nowMs: now,
    });
    platform.a11y?.sync(
      renderer.hits.items.map((h) => ({ id: h.id, label: h.label, rect: h.r, disabled: h.disabled })),
      dispatch,
    );
  };

  platform.onPointer((kind, x, y) => {
    const p = renderer.toLogical(x, y);
    const id = renderer.hits.find(p.x, p.y);
    if (kind === 'down') {
      pressed = id;
    } else if (kind === 'up') {
      if (id !== null && id === pressed) dispatch(id);
      pressed = null;
    } else {
      pressed = null;
    }
  });

  platform.onVisibility((visible) => {
    if (!visible && battle && battle.run.phase === 'battle') {
      for (const e of pause(battle.run, 'background')) ingest(e);
    }
    resetClock = true;
    acc = 0;
  });

  platform.onStorageChange?.((key) => {
    if (key === PROFILE_STORAGE_KEY) store.checkStale();
  });

  return {
    start() {
      platform.onFrame(frame);
    },
    /** 调参与自动化测试用。入口只在显式要求时挂到全局。 */
    debug: {
      state: () => battle?.run ?? null,
      view: () => view.name,
      profile: () => (store.current.kind === 'ready' ? store.current.profile : null),
      storeState: () => store.current.kind + (store.current.kind === 'blocked' ? `:${store.current.reason}` : '') + (store.isStale ? ':stale' : ''),
      receipt: () => battle?.receipt ?? null,
      muted: () => muted,
      layout: () => renderer.layout(),
      /** 当前帧的全部命中区，端到端测试按它找坐标。 */
      hits: () =>
        renderer.hits.items.map((h) => ({ id: h.id, label: h.label, x: h.r.x, y: h.r.y, w: h.r.w, h: h.r.h })),
      /** 不渲染地快进模拟，丢掉途中的视觉特效。只在战斗阶段有效。 */
      advance(seconds: number) {
        if (!battle) return;
        const n = Math.round(seconds * STEP_HZ);
        for (let i = 0; i < n; i++) {
          if (battle.run.phase !== 'battle') break;
          for (const e of step(battle.run)) ingest(e);
        }
        battle.effects.clear();
      },
    },
  };
}

