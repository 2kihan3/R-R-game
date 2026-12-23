/**
 * 玩家档案：默认值、解析校验、迁移和只读推导。可挑战关卡、招募池、图鉴数和羁绊都从源数据推导，不落盘。
 */
import { CHARACTERS, CHARACTER_IDS, STAGES, STARTER_LINEUP, STYLE_IDS, stageById } from './content.ts';
import { LEVEL_RULES, SEAT_IDS } from './config.ts';
import { activeBonds } from './battle.ts';
import type { CharacterId, PlayerProfile, StageDefinition, StageId, StyleId } from './types.ts';

export const PROFILE_SCHEMA_VERSION = 1;
export const PROFILE_STORAGE_KEY = 'rrtd.profile';

export function createDefaultProfile(): PlayerProfile {
  const roster: PlayerProfile['roster'] = {};
  for (const id of CHARACTER_IDS) if (CHARACTERS[id].starter) roster[id] = 1;
  return {
    schemaVersion: PROFILE_SCHEMA_VERSION,
    revision: 0,
    coins: 0,
    tickets: 1,
    roster,
    lineup: { ...STARTER_LINEUP },
    cleared: [],
    lastStage: STAGES[0].id,
    activeRun: null,
    lastRecruit: null,
    lastSettle: null,
  };
}

// ---- 解析与迁移 ----

export type ProfileLoad =
  | { kind: 'ok'; profile: PlayerProfile }
  | { kind: 'corrupt'; reason: string }
  | { kind: 'unsupported'; version: number };

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isInt = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v);

type MigrateResult = { ok: true; data: unknown } | { ok: false; load: ProfileLoad };

/** 目前只有第 1 版，没有历史版本需要迁移。未来版本按 schemaVersion 逐级升上来。 */
function migrate(data: unknown): MigrateResult {
  if (!isObj(data)) return { ok: false, load: { kind: 'corrupt', reason: '根节点不是对象' } };
  const version = data.schemaVersion;
  if (!isInt(version) || version < 1) return { ok: false, load: { kind: 'corrupt', reason: 'schemaVersion 无效' } };
  if (version > PROFILE_SCHEMA_VERSION) return { ok: false, load: { kind: 'unsupported', version } };
  return { ok: true, data };
}

function validate(data: unknown): ProfileLoad {
  const fail = (reason: string): ProfileLoad => ({ kind: 'corrupt', reason });
  if (!isObj(data)) return fail('根节点不是对象');
  const d = data;

  if (!isInt(d.revision) || d.revision < 0) return fail('revision 无效');
  if (!isInt(d.coins) || d.coins < 0) return fail('经费无效');
  if (!isInt(d.tickets) || d.tickets < 0) return fail('招募券无效');

  if (!isObj(d.roster)) return fail('roster 无效');
  const roster: PlayerProfile['roster'] = {};
  for (const [id, level] of Object.entries(d.roster)) {
    if (!(id in CHARACTERS)) return fail(`未知角色 ${id}`);
    if (!isInt(level) || level < 1 || level > LEVEL_RULES.maxLevel) return fail(`${id} 的等级无效`);
    roster[id as CharacterId] = level;
  }

  if (!isObj(d.lineup)) return fail('lineup 无效');
  const lineup = {} as PlayerProfile['lineup'];
  for (const seat of SEAT_IDS) {
    const id = d.lineup[seat];
    if (typeof id !== 'string' || !(id in CHARACTERS)) return fail(`席位 ${seat} 的角色无效`);
    const cid = id as CharacterId;
    if (CHARACTERS[cid].seat !== seat) return fail(`${cid} 不属于席位 ${seat}`);
    if (roster[cid] === undefined) return fail(`上阵的 ${cid} 未拥有`);
    lineup[seat] = cid;
  }

  const isStage = (v: unknown): v is StageId => typeof v === 'string' && STAGES.some((s) => s.id === v);
  if (!Array.isArray(d.cleared)) return fail('cleared 无效');
  const cleared: StageId[] = [];
  for (const s of d.cleared) {
    if (!isStage(s)) return fail('cleared 含未知关卡');
    if (!cleared.includes(s)) cleared.push(s);
  }
  if (!isStage(d.lastStage)) return fail('lastStage 无效');

  let activeRun: PlayerProfile['activeRun'] = null;
  if (d.activeRun !== null && d.activeRun !== undefined) {
    if (!isObj(d.activeRun) || typeof d.activeRun.runId !== 'string' || d.activeRun.runId === '') return fail('activeRun 无效');
    if (!isStage(d.activeRun.stageId)) return fail('activeRun 的关卡无效');
    activeRun = { runId: d.activeRun.runId, stageId: d.activeRun.stageId };
  }

  let lastRecruit: PlayerProfile['lastRecruit'] = null;
  if (d.lastRecruit !== null && d.lastRecruit !== undefined) {
    const id = isObj(d.lastRecruit) ? d.lastRecruit.characterId : undefined;
    if (typeof id !== 'string' || !(id in CHARACTERS)) return fail('lastRecruit 无效');
    lastRecruit = { characterId: id as CharacterId };
  }

  let lastSettle: PlayerProfile['lastSettle'] = null;
  if (d.lastSettle !== null && d.lastSettle !== undefined) {
    const r = d.lastSettle;
    if (!isObj(r) || typeof r.runId !== 'string' || !isStage(r.stageId)) return fail('lastSettle 无效');
    if (r.outcome !== 'won' && r.outcome !== 'lost') return fail('lastSettle 的胜负无效');
    if (!isInt(r.wavesCleared) || r.wavesCleared < 0 || !isInt(r.coins) || r.coins < 0 || !isInt(r.tickets) || r.tickets < 0) {
      return fail('lastSettle 的数值无效');
    }
    lastSettle = {
      runId: r.runId,
      stageId: r.stageId,
      outcome: r.outcome,
      wavesCleared: r.wavesCleared,
      firstClear: r.firstClear === true,
      coins: r.coins,
      tickets: r.tickets,
    };
  }

  return {
    kind: 'ok',
    profile: {
      schemaVersion: PROFILE_SCHEMA_VERSION,
      revision: d.revision,
      coins: d.coins,
      tickets: d.tickets,
      roster,
      lineup,
      cleared,
      lastStage: d.lastStage,
      activeRun,
      lastRecruit,
      lastSettle,
    },
  };
}

/** 解析存档原文。迁移和校验都通过才返回 ok；否则带上可展示的原因。 */
export function parseProfile(raw: string): ProfileLoad {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return { kind: 'corrupt', reason: '不是合法的 JSON' };
  }
  const migrated = migrate(data);
  if (!migrated.ok) return migrated.load;
  return validate(migrated.data);
}

export function serializeProfile(profile: PlayerProfile): string {
  return JSON.stringify(profile);
}

// ---- 只读推导 ----

export function isStageUnlocked(p: PlayerProfile, stageId: StageId): boolean {
  const i = STAGES.findIndex((s) => s.id === stageId);
  return i === 0 || (i > 0 && p.cleared.includes(STAGES[i - 1].id));
}

/**
 * 推荐关卡：最近选的若可挑战就用它（通关后结算会把最近选关顺延到下一关，重打则尊重玩家选择），
 * 否则第一个已解锁未通关的，再否则最后一关。
 */
export function currentStage(p: PlayerProfile): StageDefinition {
  if (isStageUnlocked(p, p.lastStage)) return stageById(p.lastStage);
  const next = STAGES.find((s) => isStageUnlocked(p, s.id) && !p.cleared.includes(s.id));
  return next ?? STAGES[STAGES.length - 1];
}

export function recruitPool(p: PlayerProfile): CharacterId[] {
  return CHARACTER_IDS.filter((id) => p.roster[id] === undefined);
}

export function ownedCount(p: PlayerProfile): number {
  return Object.keys(p.roster).length;
}

export function characterLevel(p: PlayerProfile, id: CharacterId): number | undefined {
  return p.roster[id];
}

export function styleMembers(style: StyleId): CharacterId[] {
  return CHARACTER_IDS.filter((id) => CHARACTERS[id].style === style);
}

export function styleOwned(p: PlayerProfile, style: StyleId): CharacterId[] {
  return styleMembers(style).filter((id) => p.roster[id] !== undefined);
}

/** 按当前上阵计算的已激活羁绊。 */
export function lineupBonds(p: PlayerProfile): StyleId[] {
  return activeBonds(SEAT_IDS.map((seat) => p.lineup[seat]));
}

export function discoveredStyles(p: PlayerProfile): StyleId[] {
  return STYLE_IDS.filter((style) => styleOwned(p, style).length > 0);
}
