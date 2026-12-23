/**
 * 局外领域动作：招募、升级、换人、选关、开局、结算、中止。
 * 全部是纯函数：校验资格后返回新档案，不改入参；失败时返回原因码，由界面映射成文案。
 */
import { CHARACTERS, stageById } from './content.ts';
import { buildBattleConfig, nextStageId } from './battle.ts';
import { REWARD_RULES, SEAT_IDS, upgradeCost } from './config.ts';
import { isStageUnlocked } from './profile.ts';
import { nextInt } from './rng.ts';
import type { Rng } from './rng.ts';
import type { BattleConfig, CharacterId, Outcome, PlayerProfile, SeatId, SettlementReceipt, StageId } from './types.ts';

export type ActionFailure =
  | 'not_enough_tickets'
  | 'pool_empty'
  | 'not_owned'
  | 'max_level'
  | 'not_enough_coins'
  | 'seat_mismatch'
  | 'stage_locked'
  | 'lineup_invalid'
  | 'run_in_progress'
  | 'no_active_run'
  | 'run_mismatch'
  | 'invalid_argument';

export type ActionResult<T> = { ok: true; profile: PlayerProfile; value: T } | { ok: false; reason: ActionFailure };

const fail = <T>(reason: ActionFailure): ActionResult<T> => ({ ok: false, reason });

/** 成功的动作都让 revision 加一，写入方据此判断是否被其他标签页抢先。 */
function commit(p: PlayerProfile, patch: Partial<PlayerProfile>): PlayerProfile {
  return { ...p, ...patch, revision: p.revision + 1 };
}

/** 五席齐全、角色已拥有且匹配席位。 */
export function lineupIsValid(p: PlayerProfile): boolean {
  return SEAT_IDS.every((seat) => {
    const id = p.lineup[seat];
    return p.roster[id] !== undefined && CHARACTERS[id].seat === seat;
  });
}

/** 招募一次：从尚未拥有的角色中等概率取一名，扣券与入库同时完成。 */
export function recruit(p: PlayerProfile, rng: Rng): ActionResult<CharacterId> {
  const pool = (Object.keys(CHARACTERS) as CharacterId[]).filter((id) => p.roster[id] === undefined);
  // 已集齐时先报集齐，比「还差券」更说明情况。
  if (pool.length === 0) return fail('pool_empty');
  if (p.tickets < 1) return fail('not_enough_tickets');
  const characterId = pool[nextInt(rng, pool.length)];
  return {
    ok: true,
    profile: commit(p, { tickets: p.tickets - 1, roster: { ...p.roster, [characterId]: 1 }, lastRecruit: { characterId } }),
    value: characterId,
  };
}

export function upgrade(p: PlayerProfile, characterId: CharacterId): ActionResult<{ level: number; cost: number }> {
  const level = p.roster[characterId];
  if (level === undefined) return fail('not_owned');
  const cost = upgradeCost(level);
  if (cost === null) return fail('max_level');
  if (p.coins < cost) return fail('not_enough_coins');
  return {
    ok: true,
    profile: commit(p, { coins: p.coins - cost, roster: { ...p.roster, [characterId]: level + 1 } }),
    value: { level: level + 1, cost },
  };
}

/** 换人：只能用已拥有的同席位角色填席。 */
export function deploy(p: PlayerProfile, seat: SeatId, characterId: CharacterId): ActionResult<void> {
  if (p.roster[characterId] === undefined) return fail('not_owned');
  if (CHARACTERS[characterId].seat !== seat) return fail('seat_mismatch');
  if (p.lineup[seat] === characterId) return { ok: true, profile: p, value: undefined };
  return { ok: true, profile: commit(p, { lineup: { ...p.lineup, [seat]: characterId } }), value: undefined };
}

export function selectStage(p: PlayerProfile, stageId: StageId): ActionResult<void> {
  if (!isStageUnlocked(p, stageId)) return fail('stage_locked');
  if (p.lastStage === stageId) return { ok: true, profile: p, value: undefined };
  return { ok: true, profile: commit(p, { lastStage: stageId }), value: undefined };
}

/** 开局：校验关卡已解锁、阵容完整，登记活动场次并生成战斗快照。 */
export function beginRun(p: PlayerProfile, runId: string): ActionResult<BattleConfig> {
  if (typeof runId !== 'string' || runId === '') return fail('invalid_argument');
  if (!lineupIsValid(p)) return fail('lineup_invalid');
  const stageId = p.lastStage;
  if (!isStageUnlocked(p, stageId)) return fail('stage_locked');
  if (p.activeRun !== null) return fail('run_in_progress');
  const levelOf = (id: CharacterId) => p.roster[id] ?? 1;
  const config = buildBattleConfig(stageId, p.lineup, levelOf);
  return { ok: true, profile: commit(p, { activeRun: { runId, stageId } }), value: config };
}

function rewardFor(p: PlayerProfile, stageId: StageId, outcome: Outcome, wavesCleared: number) {
  const stage = stageById(stageId);
  let coins = 0;
  let tickets = 0;
  let firstClear = false;
  if (outcome === 'won') {
    if (!p.cleared.includes(stageId)) {
      firstClear = true;
      coins += stage.rewards.firstClearCoins;
      tickets += stage.rewards.firstClearTickets;
    } else {
      coins += stage.rewards.repeatCoins;
    }
  } else {
    coins += Math.min(REWARD_RULES.failCoinsMax, wavesCleared * REWARD_RULES.failCoinsPerWave);
  }
  return { coins, tickets, firstClear };
}

/**
 * 结算：每个活动场次只结算一次。同一 runId 重复提交会拿回已保存的凭证，档案不再变动。
 */
export function settle(p: PlayerProfile, runId: string, outcome: Outcome, wavesCleared: number): ActionResult<SettlementReceipt> {
  if (p.lastSettle?.runId === runId) return { ok: true, profile: p, value: p.lastSettle };
  const active = p.activeRun;
  if (active === null) return fail('no_active_run');
  if (active.runId !== runId) return fail('run_mismatch');
  if (outcome !== 'won' && outcome !== 'lost') return fail('invalid_argument');
  if (!Number.isInteger(wavesCleared) || wavesCleared < 0) return fail('invalid_argument');

  const { coins, tickets, firstClear } = rewardFor(p, active.stageId, outcome, wavesCleared);
  const receipt: SettlementReceipt = { runId, stageId: active.stageId, outcome, wavesCleared, firstClear, coins, tickets };
  // 首通后把推荐关卡顺延到下一关，首页主按钮直接指向新解锁的关。
  const next = firstClear ? nextStageId(active.stageId) : null;
  return {
    ok: true,
    profile: commit(p, {
      coins: p.coins + coins,
      tickets: p.tickets + tickets,
      cleared: firstClear ? [...p.cleared, active.stageId] : p.cleared,
      lastStage: next ?? p.lastStage,
      activeRun: null,
      lastSettle: receipt,
    }),
    value: receipt,
  };
}

/** 主动退出或刷新中断：清掉活动场次，不发奖励，钱包不变。 */
export function abortRun(p: PlayerProfile, runId: string): ActionResult<void> {
  if (p.activeRun === null) return { ok: true, profile: p, value: undefined };
  if (p.activeRun.runId !== runId) return fail('run_mismatch');
  return { ok: true, profile: commit(p, { activeRun: null }), value: undefined };
}
