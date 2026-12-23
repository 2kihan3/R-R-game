import type { Rng } from './rng.ts';

// ---- 身份 ----

/** 五个固定席位。场上位置、演奏状态、鼓手目标和局内牌归属都用席位。 */
export type SeatId = 'lead' | 'rhythm' | 'bass' | 'drums' | 'special';
/** 曲风。角色各有一种，同曲风上阵两人激活羁绊。 */
export type StyleId = 'punk' | 'hardrock' | 'metal' | 'psychedelic' | 'grunge';
/** 角色 */
export type CharacterId =
  | 'liexian'
  | 'tieshou'
  | 'houqiang'
  | 'shaxian'
  | 'dipin'
  | 'huisheng'
  | 'kuaipai'
  | 'zhongpai'
  | 'wujian'
  | 'maobian';
export type StageId = 'underground' | 'faststrike' | 'heavysiege' | 'finale';
export type Instrument = 'guitar' | 'bass' | 'drums' | 'keyboard' | 'cello';

export type Phase = 'battle' | 'card' | 'paused' | 'won' | 'lost';
export type PauseReason = 'user' | 'background';
export type EnemyKind = 'normal' | 'fast' | 'tank' | 'elite';
export type Lane = 'left' | 'center' | 'right';

// ---- 数值 ----

interface StatsBase {
  /** 演奏或发放间隔（秒），按有效战斗时间计。 */
  interval: number;
}

export interface LeadStats extends StatsBase {
  damage: number;
  /** 对厚血与精英的额外倍率。 */
  heavyBonus: number;
}

export interface RhythmStats extends StatsBase {
  /** 主目标伤害。 */
  damage: number;
  /** 扩散伤害 / 扩散只数 / 扩散半径（到主目标的距离）。 */
  spreadDamage: number;
  spreadCount: number;
  spreadRadius: number;
}

export interface BassStats extends StatsBase {
  damage: number;
  /** 标记持续秒数与增伤比例。 */
  markDuration: number;
  markAmp: number;
}

export interface DrumsStats extends StatsBase {
  /** 强化增幅：直伤与减速时长都乘 1 + empowerAmp。 */
  empowerAmp: number;
}

export interface SpecialStats extends StatsBase {
  /** 减速比例、持续秒数、扩散只数与扩散半径。 */
  slowAmount: number;
  slowDuration: number;
  slowCount: number;
  slowRadius: number;
}

export type SeatStats = LeadStats | RhythmStats | BassStats | DrumsStats | SpecialStats;

// ---- 卡牌 ----

export type CardId =
  | 'lead_solo'
  | 'lead_bend'
  | 'rhythm_power_chord'
  | 'rhythm_wide_sweep'
  | 'bass_slap'
  | 'bass_syncopation'
  | 'drums_double_kick'
  | 'drums_fill'
  | 'special_sustain'
  | 'special_stacked_chord'
  | 'synergy_twin_guitars'
  | 'synergy_rhythm_section';

export type CardOwner = SeatId | 'synergy';

export interface CardDef {
  id: CardId;
  owner: CardOwner;
  name: string;
  /** 卡面一句话效果。 */
  text: string;
}

/** 由已选卡推导的本局修正。都是相对当前乐手基础值的增量。 */
export interface Modifiers {
  lead: { solo: boolean; bend: boolean };
  rhythm: { extraSpread: number; radiusBonus: number };
  bass: { markAmpBonus: number; syncopation: boolean };
  drums: { intervalCut: number; charges: number };
  special: { durationBonus: number; extraSlow: number };
  twinGuitars: boolean;
  rhythmSection: boolean;
}

// ---- 敌人与波次 ----

export interface EnemyConfig {
  kind: EnemyKind;
  name: string;
  hp: number;
  /** 逻辑单位 / 秒。 */
  speed: number;
  /** 攻台伤害 / 间隔秒数。 */
  damage: number;
  attackInterval: number;
  /** 碰撞半径，只用于呈现和贴台判定。 */
  radius: number;
}

export interface SpawnSpec {
  /** 从本波开场起算的秒数。 */
  time: number;
  kind: EnemyKind;
  lane: Lane;
  /** 相对车道中心线的横向偏移。 */
  offsetX: number;
}

export interface WaveConfig {
  /** 从 1 开始。 */
  index: number;
  name: string;
  spawns: readonly SpawnSpec[];
  /** 给玩家看的下波预告，说明怪物类型和队形。 */
  preview: string;
}

// ---- 内容定义 ----

interface CharacterBase {
  id: CharacterId;
  name: string;
  style: StyleId;
  /** 新存档直接拥有。 */
  starter: boolean;
  /** 一句话演奏特点。 */
  trait: string;
  instrument: Instrument;
}

export type CharacterDefinition = CharacterBase &
  (
    | { seat: 'lead'; stats: LeadStats }
    | { seat: 'rhythm'; stats: RhythmStats }
    | { seat: 'bass'; stats: BassStats }
    | { seat: 'drums'; stats: DrumsStats }
    | { seat: 'special'; stats: SpecialStats }
  );

export interface StyleDefinition {
  id: StyleId;
  name: string;
  /** 上阵几人激活。 */
  threshold: number;
  /** 两人上阵的效果。 */
  text: string;
}

export interface StageRewards {
  firstClearCoins: number;
  firstClearTickets: number;
  repeatCoins: number;
}

export interface StageDefinition {
  id: StageId;
  /** 从 1 开始。 */
  index: number;
  name: string;
  tagline: string;
  /** 本关的敌人参数。 */
  enemies: Readonly<Record<EnemyKind, EnemyConfig>>;
  waves: readonly WaveConfig[];
  /** 首页展示的怪物预告。 */
  preview: string;
  rewards: StageRewards;
}

// ---- 战斗快照 ----

interface BattleMusicianBase {
  characterId: CharacterId;
  level: number;
}

/** 角色按等级换算后的基础数值，尚未叠加羁绊和局内卡。 */
export type BattleMusician = BattleMusicianBase &
  (
    | { seat: 'lead'; stats: LeadStats }
    | { seat: 'rhythm'; stats: RhythmStats }
    | { seat: 'bass'; stats: BassStats }
    | { seat: 'drums'; stats: DrumsStats }
    | { seat: 'special'; stats: SpecialStats }
  );

export type Musicians = Record<SeatId, BattleMusician>;

/** 开局时写入的只读快照。对局中的养成和羁绊只读这里，下一局才读取新的队伍。 */
export interface BattleConfig {
  stageId: StageId;
  musicians: Musicians;
  /** 已激活的羁绊。 */
  bonds: readonly StyleId[];
  enemies: Readonly<Record<EnemyKind, EnemyConfig>>;
  waves: readonly WaveConfig[];
  stageHp: number;
}

// ---- 运行时状态 ----

export interface Enemy {
  id: number;
  kind: EnemyKind;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  /** 已贴到台边，不再移动。 */
  atStage: boolean;
  /** 距下次扣舞台耐久的秒数。 */
  attackTimer: number;
  markRemaining: number;
  slowRemaining: number;
  /** 生成顺序，用于同距时取先生成者。 */
  spawnOrder: number;
}

interface MusicianStateBase {
  characterId: CharacterId;
  /** 距下次可行动的秒数，0 表示就绪。 */
  cooldown: number;
  /** 鼓手强化剩余次数。 */
  buffCharges: number;
  /** 主音吉他：有目标的基础演奏累计次数。 */
  soloCounter: number;
  /** 节奏吉他：双吉他的待用效果，最多一份。 */
  twinGuitarReady: boolean;
}

export type MusicianState = MusicianStateBase &
  (
    | { seat: 'lead'; stats: LeadStats }
    | { seat: 'rhythm'; stats: RhythmStats }
    | { seat: 'bass'; stats: BassStats }
    | { seat: 'drums'; stats: DrumsStats }
    | { seat: 'special'; stats: SpecialStats }
  );

export interface ChosenCard {
  /** 在第几波清空后选的。 */
  wave: number;
  card: CardId;
}

export interface RunStats {
  damageDealt: number;
  kills: number;
  stageDamageTaken: number;
  drumGrants: number;
}

export interface RunState {
  seed: number;
  phase: Phase;
  pauseReason: PauseReason | null;
  config: Readonly<BattleConfig>;
  /** 当前波次，从 1 开始。 */
  wave: number;
  /** 当前波开场起算的秒数。 */
  waveTime: number;
  runTime: number;
  stageHp: number;
  enemies: Enemy[];
  musicians: Record<SeatId, MusicianState>;
  mods: Modifiers;
  chosen: ChosenCard[];
  /** 未选卡池。 */
  pool: CardId[];
  /** 当前手牌，仅选卡阶段有值。 */
  hand: CardId[] | null;
  nextSpawn: number;
  nextEnemyId: number;
  spawnCounter: number;
  stats: RunStats;
  /** 选卡与鼓手各用一条独立序列。 */
  rngCards: Rng;
  rngDrums: Rng;
}

export type HitVia = 'main' | 'spread' | 'solo';

export type GameEvent =
  | { type: 'waveStart'; wave: number }
  | { type: 'spawn'; enemyId: number; kind: EnemyKind; x: number; y: number }
  | {
      type: 'hit';
      source: SeatId;
      enemyId: number;
      amount: number;
      x: number;
      y: number;
      empowered: boolean;
      via: HitVia;
    }
  | { type: 'kill'; enemyId: number; kind: EnemyKind; x: number; y: number }
  | { type: 'mark'; enemyId: number; duration: number }
  | { type: 'slow'; enemyId: number; duration: number }
  | { type: 'drumGrant'; to: SeatId; charges: number }
  | { type: 'buffConsume'; musician: SeatId }
  | { type: 'stageHit'; enemyId: number; amount: number }
  | { type: 'waveClear'; wave: number }
  | { type: 'cardOffered'; cards: CardId[] }
  | { type: 'cardChosen'; card: CardId }
  | { type: 'win' }
  | { type: 'lose' };

// ---- 玩家档案 ----

export type Outcome = 'won' | 'lost';

/** 一次结算的凭证。同一 runId 只结算一次，重复消息复用这份结果。 */
export interface SettlementReceipt {
  runId: string;
  stageId: StageId;
  outcome: Outcome;
  wavesCleared: number;
  firstClear: boolean;
  coins: number;
  tickets: number;
}

export interface ActiveRun {
  runId: string;
  stageId: StageId;
}

export interface PlayerProfile {
  schemaVersion: number;
  /** 每次成功写入加一，用于多标签页的旧档检测。 */
  revision: number;
  /** 演出经费。 */
  coins: number;
  /** 招募券。 */
  tickets: number;
  /** 已拥有角色及等级。 */
  roster: Partial<Record<CharacterId, number>>;
  /** 五个席位当前上阵的角色。 */
  lineup: Record<SeatId, CharacterId>;
  /** 已首通的关卡。 */
  cleared: StageId[];
  /** 最近选择的关卡。 */
  lastStage: StageId;
  /** 进行中的对局。刷新或主动退出后清空。 */
  activeRun: ActiveRun | null;
  lastRecruit: { characterId: CharacterId } | null;
  lastSettle: SettlementReceipt | null;
}
