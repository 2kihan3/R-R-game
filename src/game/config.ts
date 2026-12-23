import type { Lane, SeatId } from './types.ts';

// ---- 画布与战场 ----

/** 逻辑分辨率，竖屏单屏。 */
export const LOGICAL_W = 360;
export const LOGICAL_H = 640;
/** 逻辑固定步长。 */
export const STEP_HZ = 60;

/** 舞台边缘的 y，怪物贴到这里停下。 */
export const STAGE_Y = 520;
/** 怪物起步的 y。顶部 HUD 是不透明条，怪物从条下方钻出来。 */
export const SPAWN_Y = 28;
/** 三条出怪带的参考横坐标。 */
export const LANE_X: Readonly<Record<Lane, number>> = { left: 75, center: 180, right: 285 };
/** 舞台初始耐久。 */
export const STAGE_HP = 100;

// ---- 席位 ----

export const SEAT_IDS: readonly SeatId[] = ['lead', 'rhythm', 'bass', 'drums', 'special'];
/** 舞台上从左到右的站位，只用于呈现。 */
export const STAGE_LINEUP: readonly SeatId[] = ['lead', 'rhythm', 'drums', 'bass', 'special'];
/** 同一步内到期的演奏按这个顺序结算，便于重放和测试。 */
export const ACTION_ORDER: readonly SeatId[] = ['bass', 'drums', 'lead', 'rhythm', 'special'];
/** 鼓手可以强化的队友。 */
export const DRUM_CANDIDATES: readonly SeatId[] = ['lead', 'rhythm', 'bass', 'special'];

// ---- 卡牌效果 ----

/** 都是相对当前乐手基础值的增量。卡面文案也从这里取数。 */
export const CARD_EFFECTS = {
  /** 即兴 Solo：每几次基础演奏追加一击。 */
  soloEvery: 3,
  /** 推弦：打带标记目标的额外倍率。 */
  bendMult: 1.25,
  /** 强力和弦：扩散多打几只。 */
  powerChordExtra: 1,
  /** 宽扫弦：扩散半径增加多少。 */
  wideSweepRadiusBonus: 20,
  /** Slap：标记增伤再加多少（小数）。 */
  slapMarkAmpBonus: 0.1,
  /** 鼓手每次发放的基础次数。 */
  baseCharges: 1,
  /** 双踩：发放间隔缩短多少秒。 */
  doubleKickIntervalCut: 1,
  /** 通鼓过门：每次发放次数改为。 */
  fillCharges: 2,
  /** 延音：减速时长加多少秒。 */
  sustainDurationBonus: 0.75,
  /** 叠和弦：多减速几只。 */
  stackedChordExtra: 1,
  /** 双吉他：待用的那次和弦多命中几个扩散目标。 */
  twinGuitarsExtra: 1,
  /** 节奏组：消耗鼓手强化的那次标记延长（秒）。 */
  rhythmSectionMarkBonus: 1,
} as const;

// ---- 养成 ----

export const LEVEL_RULES = {
  maxLevel: 5,
  /** 从 Lv.1 起每次升级的花费。 */
  upgradeCosts: [60, 90, 130, 180],
  /** 主音与节奏吉他：每级基础伤害增幅。 */
  guitarDamagePerLevel: 0.06,
  /** Bass：每级标记增伤增加（百分点按小数计）。 */
  bassMarkAmpPerLevel: 0.02,
  /** 鼓手：每级强化增幅增加。 */
  drumsEmpowerPerLevel: 0.05,
  /** 特殊乐器：每级控制时长增幅。 */
  specialDurationPerLevel: 0.06,
} as const;

/** 从 level 升到 level+1 的花费，已满级返回 null。 */
export function upgradeCost(level: number): number | null {
  return LEVEL_RULES.upgradeCosts[level - 1] ?? null;
}

// ---- 羁绊 ----

export const BOND_EFFECTS = {
  /** 上阵几人激活。 */
  threshold: 2,
  /** 朋克：队员的演奏与发放间隔乘以。 */
  punkInterval: 0.9,
  /** 硬摇滚：全队和弦扩散半径乘以。 */
  hardrockRadius: 1.15,
  /** 重金属：全队对厚血与精英的直接伤害乘以。 */
  metalHeavyDamage: 1.12,
  /** 迷幻摇滚：全队施加的减速时长乘以。 */
  psychedelicSlowDuration: 1.2,
  /** Grunge：带标记敌人对舞台的单次伤害乘以。 */
  grungeMarkedStageDamage: 0.8,
} as const;

// ---- 奖励 ----

export const REWARD_RULES = {
  /** 失败时按已清波数发经费，每波多少，最多多少。 */
  failCoinsPerWave: 4,
  failCoinsMax: 20,
} as const;
