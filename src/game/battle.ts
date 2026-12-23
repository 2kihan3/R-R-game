/**
 * 战斗快照：把角色、等级和羁绊换算成开局用的只读配置。
 * 顺序是先养成与局内增量，再羁绊，再命中时的条件倍率（后者在 run.ts 里算）。
 */
import { CHARACTERS, STAGES, STYLE_IDS, STYLES, stageById } from './content.ts';
import { BOND_EFFECTS, LEVEL_RULES, SEAT_IDS, STAGE_HP } from './config.ts';
import type {
  BattleConfig,
  BattleMusician,
  CharacterDefinition,
  CharacterId,
  EnemyConfig,
  EnemyKind,
  Modifiers,
  Musicians,
  SeatId,
  SeatStats,
  StageId,
  StyleId,
} from './types.ts';

export function clampLevel(level: number): number {
  return Math.max(1, Math.min(LEVEL_RULES.maxLevel, Math.floor(level)));
}

/** 角色按等级换算后的基础数值。 */
export function scaleByLevel(def: CharacterDefinition, level: number): SeatStats {
  const lv = clampLevel(level) - 1;
  switch (def.seat) {
    case 'lead':
      return {
        interval: def.stats.interval,
        damage: def.stats.damage * (1 + LEVEL_RULES.guitarDamagePerLevel * lv),
        heavyBonus: def.stats.heavyBonus,
      };
    case 'rhythm': {
      const m = 1 + LEVEL_RULES.guitarDamagePerLevel * lv;
      return {
        interval: def.stats.interval,
        damage: def.stats.damage * m,
        spreadDamage: def.stats.spreadDamage * m,
        spreadCount: def.stats.spreadCount,
        spreadRadius: def.stats.spreadRadius,
      };
    }
    case 'bass':
      return {
        interval: def.stats.interval,
        damage: def.stats.damage,
        markDuration: def.stats.markDuration,
        markAmp: def.stats.markAmp + LEVEL_RULES.bassMarkAmpPerLevel * lv,
      };
    case 'drums':
      return { interval: def.stats.interval, empowerAmp: def.stats.empowerAmp + LEVEL_RULES.drumsEmpowerPerLevel * lv };
    case 'special':
      return {
        interval: def.stats.interval,
        slowAmount: def.stats.slowAmount,
        slowDuration: def.stats.slowDuration * (1 + LEVEL_RULES.specialDurationPerLevel * lv),
        slowCount: def.stats.slowCount,
        slowRadius: def.stats.slowRadius,
      };
  }
}

/** 同曲风上阵达到门槛即激活，多个羁绊可同时生效。 */
export function activeBonds(ids: readonly CharacterId[]): StyleId[] {
  const count = new Map<StyleId, number>();
  for (const id of ids) {
    const style = CHARACTERS[id].style;
    count.set(style, (count.get(style) ?? 0) + 1);
  }
  return STYLE_IDS.filter((style) => (count.get(style) ?? 0) >= STYLES[style].threshold);
}

export interface BuildOptions {
  stageHp?: number;
  /** 调参用的敌人参数覆盖。 */
  enemies?: Partial<Record<EnemyKind, Partial<EnemyConfig>>>;
}

/**
 * 开局校验通过后调用：生成整局只读的战斗快照。
 * 资格校验（关卡已解锁、角色已拥有且匹配席位）在 actions.ts 的 beginRun 里做。
 */
export function buildBattleConfig(
  stageId: StageId,
  lineup: Readonly<Record<SeatId, CharacterId>>,
  levelOf: (id: CharacterId) => number,
  opts: BuildOptions = {},
): BattleConfig {
  const stage = stageById(stageId);
  const musicians = {} as Musicians;
  for (const seat of SEAT_IDS) {
    const characterId = lineup[seat];
    const level = clampLevel(levelOf(characterId));
    musicians[seat] = { seat, characterId, level, stats: scaleByLevel(CHARACTERS[characterId], level) } as BattleMusician;
  }
  const enemies = {} as Record<EnemyKind, EnemyConfig>;
  for (const kind of Object.keys(stage.enemies) as EnemyKind[]) {
    enemies[kind] = { ...stage.enemies[kind], ...opts.enemies?.[kind] };
  }
  return {
    stageId,
    musicians,
    bonds: activeBonds(SEAT_IDS.map((seat) => lineup[seat])),
    enemies,
    waves: stage.waves,
    stageHp: opts.stageHp ?? STAGE_HP,
  };
}

/** 选中卡后重算：在等级换算后的基础上叠加局内卡与羁绊。 */
export function effectiveStats(m: BattleMusician, bonds: readonly StyleId[], mods: Modifiers): SeatStats {
  // 朋克羁绊只作用于朋克队员本人。
  const punk = bonds.includes('punk') && CHARACTERS[m.characterId].style === 'punk';
  const interval = (base: number) => base * (punk ? BOND_EFFECTS.punkInterval : 1);
  switch (m.seat) {
    case 'lead':
      return { interval: interval(m.stats.interval), damage: m.stats.damage, heavyBonus: m.stats.heavyBonus };
    case 'rhythm':
      return {
        interval: interval(m.stats.interval),
        damage: m.stats.damage,
        spreadDamage: m.stats.spreadDamage,
        spreadCount: m.stats.spreadCount + mods.rhythm.extraSpread,
        spreadRadius:
          (m.stats.spreadRadius + mods.rhythm.radiusBonus) * (bonds.includes('hardrock') ? BOND_EFFECTS.hardrockRadius : 1),
      };
    case 'bass':
      return {
        interval: interval(m.stats.interval),
        damage: m.stats.damage,
        markDuration: m.stats.markDuration,
        markAmp: m.stats.markAmp + mods.bass.markAmpBonus,
      };
    case 'drums':
      return { interval: interval(Math.max(0.5, m.stats.interval - mods.drums.intervalCut)), empowerAmp: m.stats.empowerAmp };
    case 'special':
      return {
        interval: interval(m.stats.interval),
        slowAmount: m.stats.slowAmount,
        slowDuration:
          (m.stats.slowDuration + mods.special.durationBonus) *
          (bonds.includes('psychedelic') ? BOND_EFFECTS.psychedelicSlowDuration : 1),
        slowCount: m.stats.slowCount + mods.special.extraSlow,
        slowRadius: m.stats.slowRadius,
      };
  }
}

/** 某关卡的下一关，已是最后一关返回 null。 */
export function nextStageId(stageId: StageId): StageId | null {
  const i = STAGES.findIndex((s) => s.id === stageId);
  return STAGES[i + 1]?.id ?? null;
}
