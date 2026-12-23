/**
 * 内容表：角色、曲风、关卡。数值与文案共用这里的来源。
 */
import type {
  CharacterDefinition,
  CharacterId,
  EnemyConfig,
  EnemyKind,
  StageDefinition,
  StageId,
  StyleDefinition,
  StyleId,
  WaveConfig,
} from './types.ts';

// ---- 席位名称 ----

export const SEAT_NAMES = {
  lead: '主音吉他',
  rhythm: '节奏吉他',
  bass: 'Bass',
  drums: '鼓手',
  special: '特殊乐器',
} as const;

export const INSTRUMENT_NAMES = {
  guitar: '吉他',
  bass: '贝斯',
  drums: '鼓',
  keyboard: '键盘',
  cello: '大提琴',
} as const;

// ---- 敌人 ----

/** Demo 基线的敌人参数，保留给回归测试。 */
export const DEMO_ENEMIES: Readonly<Record<EnemyKind, EnemyConfig>> = {
  normal: { kind: 'normal', name: '普通', hp: 48, speed: 45, damage: 4, attackInterval: 1.6, radius: 11 },
  fast: { kind: 'fast', name: '快怪', hp: 42, speed: 83, damage: 3, attackInterval: 1.0, radius: 9 },
  tank: { kind: 'tank', name: '厚血', hp: 220, speed: 28, damage: 9, attackInterval: 2.0, radius: 15 },
  elite: { kind: 'elite', name: '厚血精英', hp: 760, speed: 32, damage: 13, attackInterval: 1.5, radius: 18 },
};

const enemy = (kind: EnemyKind, hp: number, speed: number, damage: number, attackInterval: number, radius: number): EnemyConfig => ({
  kind,
  name: DEMO_ENEMIES[kind].name,
  hp,
  speed,
  damage,
  attackInterval,
  radius,
});

/** 第 1 关起的精英候选值：血量更低、走得慢、攻台更轻。 */
const ELITE_BASE = { hp: 520, speed: 28, damage: 8, attackInterval: 2.0 } as const;

function stageEnemies(overrides: Partial<Record<EnemyKind, Partial<EnemyConfig>>> = {}): Record<EnemyKind, EnemyConfig> {
  const base: Record<EnemyKind, EnemyConfig> = {
    normal: { ...DEMO_ENEMIES.normal },
    fast: { ...DEMO_ENEMIES.fast },
    tank: { ...DEMO_ENEMIES.tank },
    elite: enemy('elite', ELITE_BASE.hp, ELITE_BASE.speed, ELITE_BASE.damage, ELITE_BASE.attackInterval, 18),
  };
  for (const k of Object.keys(overrides) as EnemyKind[]) Object.assign(base[k], overrides[k]);
  return base;
}

// ---- 角色 ----

export const CHARACTERS: Readonly<Record<CharacterId, CharacterDefinition>> = {
  liexian: {
    id: 'liexian',
    name: '裂弦',
    seat: 'lead',
    style: 'punk',
    starter: true,
    instrument: 'guitar',
    trait: '出手快，每 0.9 秒一击。',
    stats: { interval: 0.9, damage: 14, heavyBonus: 1 },
  },
  tieshou: {
    id: 'tieshou',
    name: '铁手',
    seat: 'lead',
    style: 'metal',
    starter: false,
    instrument: 'guitar',
    trait: '一击更重，打厚血和精英再乘 1.15。',
    stats: { interval: 1.15, damage: 18, heavyBonus: 1.15 },
  },
  houqiang: {
    id: 'houqiang',
    name: '厚墙',
    seat: 'rhythm',
    style: 'hardrock',
    starter: true,
    instrument: 'guitar',
    trait: '和弦溅射最多两只，每只 4 点。',
    stats: { interval: 1.1, damage: 8, spreadDamage: 4, spreadCount: 2, spreadRadius: 48 },
  },
  shaxian: {
    id: 'shaxian',
    name: '砂线',
    seat: 'rhythm',
    style: 'grunge',
    starter: false,
    instrument: 'guitar',
    trait: '基础溅射最多三只，每只 3 点，更适合密怪群。',
    stats: { interval: 1.1, damage: 8, spreadDamage: 3, spreadCount: 3, spreadRadius: 48 },
  },
  dipin: {
    id: 'dipin',
    name: '低频',
    seat: 'bass',
    style: 'hardrock',
    starter: true,
    instrument: 'bass',
    trait: '标记 2 秒，被标记者多受 20% 伤害。',
    stats: { interval: 1.2, damage: 4, markDuration: 2, markAmp: 0.2 },
  },
  huisheng: {
    id: 'huisheng',
    name: '回声',
    seat: 'bass',
    style: 'psychedelic',
    starter: false,
    instrument: 'bass',
    trait: '标记 3 秒、增伤 16%，覆盖窗口更长。',
    stats: { interval: 1.2, damage: 4, markDuration: 3, markAmp: 0.16 },
  },
  kuaipai: {
    id: 'kuaipai',
    name: '快拍',
    seat: 'drums',
    style: 'punk',
    starter: true,
    instrument: 'drums',
    trait: '每 4 秒强化一名队友，增幅 50%。',
    stats: { interval: 4, empowerAmp: 0.5 },
  },
  zhongpai: {
    id: 'zhongpai',
    name: '重拍',
    seat: 'drums',
    style: 'metal',
    starter: false,
    instrument: 'drums',
    trait: '每 4.8 秒强化一名队友，增幅 70%。',
    stats: { interval: 4.8, empowerAmp: 0.7 },
  },
  wujian: {
    id: 'wujian',
    name: '雾键',
    seat: 'special',
    style: 'psychedelic',
    starter: true,
    instrument: 'keyboard',
    trait: '键盘减速 25%，主目标外覆盖两只。',
    stats: { interval: 2.5, slowAmount: 0.25, slowDuration: 1.5, slowCount: 2, slowRadius: 52 },
  },
  maobian: {
    id: 'maobian',
    name: '毛边',
    seat: 'special',
    style: 'grunge',
    starter: false,
    instrument: 'cello',
    trait: '失真大提琴减速 35%，主目标外覆盖一只。',
    stats: { interval: 2.5, slowAmount: 0.35, slowDuration: 1.5, slowCount: 1, slowRadius: 52 },
  },
};

export const CHARACTER_IDS: readonly CharacterId[] = Object.keys(CHARACTERS) as CharacterId[];

export const STARTER_LINEUP: Readonly<Record<'lead' | 'rhythm' | 'bass' | 'drums' | 'special', CharacterId>> = {
  lead: 'liexian',
  rhythm: 'houqiang',
  bass: 'dipin',
  drums: 'kuaipai',
  special: 'wujian',
};

// ---- 曲风 ----

export const STYLES: Readonly<Record<StyleId, StyleDefinition>> = {
  punk: { id: 'punk', name: '朋克', threshold: 2, text: '朋克队员的演奏与强化发放间隔 ×0.90。' },
  hardrock: { id: 'hardrock', name: '硬摇滚', threshold: 2, text: '全队和弦的扩散半径 ×1.15。' },
  metal: { id: 'metal', name: '重金属', threshold: 2, text: '全队对厚血怪与精英的直接伤害 ×1.12。' },
  psychedelic: { id: 'psychedelic', name: '迷幻摇滚', threshold: 2, text: '全队施加的减速时长 ×1.20。' },
  grunge: { id: 'grunge', name: 'Grunge', threshold: 2, text: '带 Bass 标记的敌人对舞台的单次伤害 ×0.80。' },
};

export const STYLE_IDS: readonly StyleId[] = ['punk', 'hardrock', 'metal', 'psychedelic', 'grunge'];

// ---- 波次 ----

type Spawn = WaveConfig['spawns'][number];

/** 连续出怪：从 start 秒起，每 gap 秒一只。密集群左右交替错位，避免完全重叠。 */
function line(start: number, count: number, gap: number, kind: EnemyKind, lane: Spawn['lane'], jitter = 0): Spawn[] {
  return Array.from({ length: count }, (_, i) => ({
    time: start + i * gap,
    kind,
    lane,
    offsetX: jitter === 0 ? 0 : i % 2 === 0 ? -jitter : jitter,
  }));
}

function singles(times: readonly number[], kind: EnemyKind, lane: Spawn['lane']): Spawn[] {
  return times.map((time) => ({ time, kind, lane, offsetX: 0 }));
}

const byTime = (a: Spawn, b: Spawn) => a.time - b.time;
const sorted = (...groups: Spawn[][]) => groups.flat().sort(byTime);

const wave = (index: number, name: string, spawns: Spawn[], preview: string): WaveConfig => ({ index, name, spawns, preview });

/** Demo 基线的六波，第 1 关沿用这个结构。保留给回归测试。 */
export const DEMO_WAVES: readonly WaveConfig[] = [
  wave(1, '暖场', Array.from({ length: 6 }, (_, i) => ({ time: i * 1.5, kind: 'normal' as const, lane: (['left', 'right', 'center'] as const)[i % 3], offsetX: 0 })), '六只普通怪，左、右、中轮流上场。'),
  wave(2, '快歌', sorted(line(0, 4, 0.55, 'fast', 'left', 6), line(5.5, 4, 0.55, 'fast', 'right', 6)), '左路四只快怪先冲，5.5 秒后右路再来四只。'),
  wave(3, '重型', sorted(singles([0, 9], 'tank', 'center'), line(2, 4, 4 / 3, 'normal', 'center', 12)), '两只厚血怪从中间压上来，身边跟着四只普通怪。'),
  wave(4, '人潮', sorted(line(0, 5, 0.35, 'normal', 'left', 8), line(6, 5, 0.35, 'normal', 'right', 8)), '左边五只普通怪挤成一团，6 秒后右边再挤一团。'),
  wave(5, '超车', sorted(singles([0, 10], 'tank', 'center'), line(3, 4, 0.4, 'fast', 'left', 6), line(13, 4, 0.4, 'fast', 'right', 6)), '中间厚血怪堵路，左右各四只快怪先后从旁边超车。'),
  wave(6, '压轴', sorted(singles([0], 'elite', 'center'), line(3, 5, 0.5, 'normal', 'left', 8), line(10, 5, 0.5, 'normal', 'right', 8)), '压轴：一只厚血精英坐镇中间，两侧分两批来十只普通怪。'),
];

// ---- 关卡 ----

export const STAGES: readonly StageDefinition[] = [
  {
    id: 'underground',
    index: 1,
    name: '地下暖场',
    tagline: '普通、快怪、厚血到集群，最后一只低压精英。',
    enemies: stageEnemies(),
    waves: DEMO_WAVES,
    preview: '六波：普通 → 快怪 → 厚血 → 集群 → 混合 → 低压精英。首通给足容错。',
    rewards: { firstClearCoins: 100, firstClearTickets: 1, repeatCoins: 40 },
  },
  {
    id: 'faststrike',
    index: 2,
    name: '快拍突袭',
    tagline: '两侧错峰的快怪与密集群，末波同时压台。',
    enemies: stageEnemies(),
    waves: [
      wave(1, '起速', sorted(line(0, 3, 0.45, 'fast', 'left', 6), line(3, 3, 0.45, 'fast', 'right', 6)), '左路三只快怪，3 秒后右路三只跟上。'),
      wave(2, '人群', sorted(line(0, 5, 0.35, 'normal', 'left', 8), line(4, 5, 0.35, 'normal', 'right', 8)), '左右各五只普通怪挤成两团。'),
      wave(3, '错拍', sorted(line(0, 5, 0.4, 'fast', 'left', 6), line(4, 5, 0.4, 'fast', 'right', 6)), '左路五只快怪连发，4 秒后右路五只。'),
      wave(4, '双团', sorted(line(0, 6, 0.3, 'normal', 'left', 8), line(5, 6, 0.3, 'normal', 'right', 8)), '左右各一团六只，间隔更密。'),
      wave(5, '卡位', sorted(singles([0, 8], 'tank', 'center'), line(2, 4, 0.4, 'fast', 'left', 6), line(9, 4, 0.4, 'fast', 'right', 6)), '中路两只厚血怪卡位，左右快怪先后超车。'),
      wave(6, '压台', sorted(line(0, 4, 0.3, 'fast', 'left', 6), line(0, 4, 0.3, 'fast', 'right', 6), line(5, 5, 0.3, 'normal', 'left', 8), line(5, 5, 0.3, 'normal', 'right', 8)), '快怪从左右同时冲台，5 秒后两侧群怪一起压上。'),
    ],
    preview: '六波：快怪起速 → 密集群 → 错拍快怪 → 双团 → 厚血卡位 → 快怪与群怪同时压台。',
    rewards: { firstClearCoins: 120, firstClearTickets: 1, repeatCoins: 50 },
  },
  {
    id: 'heavysiege',
    index: 3,
    name: '重型围台',
    tagline: '厚血怪分批进场，精英从中路压上，两侧小怪争抢集火。',
    enemies: stageEnemies(),
    waves: [
      wave(1, '进场', sorted(singles([0, 6], 'tank', 'center'), line(2, 3, 1.2, 'normal', 'left', 8), line(6, 3, 1.2, 'normal', 'right', 8)), '中路厚血怪分两批进场，两侧普通怪跟上。'),
      wave(2, '护送', sorted(singles([0, 7, 14], 'tank', 'center'), line(3, 4, 1.5, 'normal', 'center', 14)), '三只厚血怪排队，身边跟着四只普通怪。'),
      wave(3, '分批', sorted(singles([0, 8], 'tank', 'left'), singles([4], 'tank', 'right'), line(2, 3, 3, 'normal', 'left', 8), line(6, 3, 3, 'normal', 'right', 8)), '厚血怪左右分批，普通怪紧随。'),
      wave(4, '围台', sorted(singles([0, 7], 'tank', 'center'), line(0, 5, 0.35, 'normal', 'left', 8), line(5, 5, 0.35, 'normal', 'right', 8)), '中路厚血怪压上，左右各一团五只。'),
      wave(5, '抢拍', sorted(singles([0, 5, 10], 'tank', 'center'), line(3, 4, 0.4, 'fast', 'left', 6), line(10, 4, 0.4, 'fast', 'right', 6)), '三只厚血怪接连到场，快怪从两侧抢集火。'),
      wave(6, '围城', sorted(line(0, 4, 0.4, 'normal', 'left', 8), singles([2], 'elite', 'center'), line(6, 4, 0.4, 'normal', 'right', 8), line(10, 3, 0.4, 'normal', 'left', 8), line(14, 3, 0.4, 'normal', 'right', 8)), '两侧普通怪先压上，精英随后从中路到场，后续小怪分批争抢集火。'),
    ],
    preview: '六波：进场 → 护送 → 分批 → 围台 → 抢拍 → 精英围城。',
    rewards: { firstClearCoins: 140, firstClearTickets: 1, repeatCoins: 60 },
  },
  {
    id: 'finale',
    index: 4,
    name: '压轴之夜',
    tagline: '快怪超车、群怪集结、厚血护送交替，末波精英加两侧错峰。',
    enemies: stageEnemies({ elite: { hp: 560 } }),
    waves: [
      wave(1, '开场', sorted(singles([0], 'tank', 'center'), line(1, 4, 0.4, 'fast', 'left', 6), line(6, 4, 0.4, 'fast', 'right', 6)), '中路厚血怪先出，快怪从两侧超车。'),
      wave(2, '集结', sorted(line(0, 7, 0.3, 'normal', 'left', 8), line(4, 7, 0.3, 'normal', 'right', 8)), '左右各七只普通怪接连集结。'),
      wave(3, '护送', sorted(singles([0, 8], 'tank', 'center'), line(1, 5, 0.35, 'normal', 'left', 8), line(5, 5, 0.35, 'normal', 'right', 8)), '厚血怪护送，两侧群怪跟随。'),
      wave(4, '穿场', sorted(line(0, 5, 0.35, 'fast', 'left', 6), line(5, 5, 0.35, 'fast', 'right', 6), line(2, 4, 1, 'normal', 'center', 14)), '快怪穿场，中路散落普通怪。'),
      wave(5, '交替', sorted(singles([0, 7], 'tank', 'center'), line(2, 4, 0.35, 'fast', 'left', 6), line(9, 4, 0.35, 'fast', 'right', 6), line(6, 3, 0.4, 'normal', 'left', 8)), '厚血怪分两批到场，快怪从两侧超车，群怪跟着左侧压上。'),
      wave(6, '压轴', sorted(line(0, 4, 0.4, 'fast', 'left', 6), singles([3], 'elite', 'center'), line(8, 4, 0.4, 'fast', 'right', 6), line(12, 4, 0.4, 'normal', 'left', 8), line(16, 4, 0.4, 'normal', 'right', 8)), '左路快怪先冲，精英跟着从中路压上，右路快怪与两侧群怪错峰压台。'),
    ],
    preview: '六波：开场 → 集结 → 护送 → 穿场 → 交替 → 精英压轴。',
    rewards: { firstClearCoins: 160, firstClearTickets: 1, repeatCoins: 70 },
  },
];

export function stageById(id: StageId): StageDefinition {
  const s = STAGES.find((x) => x.id === id);
  if (!s) throw new Error(`未知关卡 ${id}`);
  return s;
}
