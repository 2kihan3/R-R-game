/**
 * 阵容三页：阵容总览、席位选择、角色详情（升级前后对比、上阵、羁绊预告）。
 */
import { LEVEL_RULES, SEAT_IDS, upgradeCost } from '../game/config.ts';
import { CHARACTER_IDS, CHARACTERS, INSTRUMENT_NAMES, SEAT_NAMES, STYLES } from '../game/content.ts';
import { activeBonds, scaleByLevel } from '../game/battle.ts';
import { COLORS, SEAT_COLORS, STYLE_COLORS } from './theme.ts';
import { text, paragraph, measure } from './text.ts';
import { button, chip, chipWidth, label, panel, rect } from './ui.ts';
import { iconChevron } from './icons.ts';
import { drawMusician } from './sprites.ts';
import { drawBondChips, type PageInput } from './lobby.ts';
import type {
  BassStats,
  CharacterDefinition,
  CharacterId,
  DrumsStats,
  LeadStats,
  PlayerProfile,
  RhythmStats,
  SeatId,
  SpecialStats,
  StyleId,
} from '../game/types.ts';

type Ctx = CanvasRenderingContext2D;

/** 每个席位一句话说清职责，出现在席位页和未招募角色的详情里。 */
export const SEAT_ROLES: Readonly<Record<SeatId, string>> = {
  lead: '单点输出。间隔越短、伤害越高，打厚血怪和精英越快。',
  rhythm: '和弦打主目标，顺带溅射附近的怪，擅长应付成群的小怪。',
  bass: '给最前方的怪挂标记，全队打被标记者时增伤。',
  drums: '每隔几秒随机强化一名队友的下一次演奏。',
  special: '给最前方的怪减速，移动和攻台一起变慢。',
};

// ---- 阵容总览 ----

export function drawLineupPage(ctx: Ctx, p: PageInput): void {
  drawBondChips(ctx, p.profile, 64, p);
  text(ctx, '点一名乐手换人', 340, 108, { size: 11, color: COLORS.dimFg, align: 'right' });
  text(ctx, '上阵 5 人', 20, 108, { size: 12, weight: 800, color: COLORS.mutedFg });

  SEAT_IDS.forEach((seat, i) => {
    const y = 118 + i * 93;
    const r = rect(16, y, 328, 91);
    const id = p.profile.lineup[seat];
    const def = CHARACTERS[id];
    const level = p.profile.roster[id] ?? 1;
    panel(ctx, r, COLORS.panel, p.pressed === `seat:${seat}` ? COLORS.fg : COLORS.border);
    ctx.fillStyle = SEAT_COLORS[seat];
    ctx.fillRect(r.x, r.y, 4, r.h);

    label(ctx, SEAT_NAMES[seat], 32, y + 17, COLORS.mutedFg, 11);
    text(ctx, def.name, 32, y + 41, { size: 20, weight: 900 });
    const nameW = measure(ctx, def.name, 20, 900);
    chip(ctx, STYLES[def.style].name, 32 + nameW + 8, y + 31, { size: 10, h: 20, border: STYLE_COLORS[def.style], color: STYLE_COLORS[def.style] });
    text(ctx, `Lv.${level} · ${INSTRUMENT_NAMES[def.instrument]}`, 32, y + 62, { size: 12, weight: 700, color: COLORS.mutedFg });
    paragraph(ctx, def.trait, 32, y + 73, 236, { size: 11, color: COLORS.dimFg, lineHeight: 14, maxLines: 1 });

    drawMusician(ctx, id, 300, y + 8, 1.2);
    iconChevron(ctx, 336, y + 45, 12, COLORS.mutedFg);
    p.hits.add(`seat:${seat}`, r, `${SEAT_NAMES[seat]}，当前 ${def.name} Lv.${level}，点开换人`);
  });
}

// ---- 席位选择 ----

export function drawSeatPage(ctx: Ctx, p: PageInput, seat: SeatId): void {
  paragraph(ctx, SEAT_ROLES[seat], 20, 62, 320, { size: 12, color: COLORS.mutedFg, lineHeight: 17, maxLines: 2 });

  const members = CHARACTER_IDS.filter((id) => CHARACTERS[id].seat === seat);
  members.forEach((id, i) => {
    const y = 104 + i * 156;
    const r = rect(16, y, 328, 146);
    const def = CHARACTERS[id];
    const owned = p.profile.roster[id] !== undefined;
    const deployed = p.profile.lineup[seat] === id;
    const pressed = p.pressed === `char:${id}`;
    panel(ctx, r, COLORS.panel, deployed ? COLORS.accent : pressed ? COLORS.fg : COLORS.border, deployed ? 3 : 2);

    drawMusician(ctx, id, 62, y + 30, 2.2, !owned);

    if (deployed) chip(ctx, '上阵中', 336 - chipWidth(ctx, '上阵中', { size: 11 }), y + 12, { fill: COLORS.accent, size: 11, h: 20 });
    text(ctx, owned ? def.name : '？？？', 108, y + 36, { size: 22, weight: 900, color: owned ? COLORS.fg : COLORS.dimFg });
    if (owned) {
      const styleName = STYLES[def.style].name;
      chip(ctx, styleName, 108, y + 52, { size: 10, h: 18, fill: STYLE_COLORS[def.style] });
      text(ctx, `Lv.${p.profile.roster[id] ?? 1} · ${INSTRUMENT_NAMES[def.instrument]}`, 108 + chipWidth(ctx, styleName, { size: 10 }) + 8, y + 61, {
        size: 12,
        weight: 700,
        color: COLORS.mutedFg,
      });
      paragraph(ctx, def.trait, 108, y + 80, 214, { size: 12, lineHeight: 16, maxLines: 3 });
    } else {
      chip(ctx, '尚未招募', 108, y + 52, { size: 10, h: 18, border: COLORS.border, color: COLORS.dimFg });
      paragraph(ctx, '招募后可见曲风和演奏特点。', 108, y + 80, 214, { size: 12, color: COLORS.dimFg, lineHeight: 16, maxLines: 2 });
    }
    iconChevron(ctx, 330, y + 120, 12, COLORS.mutedFg);
    p.hits.add(`char:${id}`, r, owned ? `${def.name}，${SEAT_NAMES[seat]} Lv.${p.profile.roster[id] ?? 1}` : '尚未招募的乐手，点开查看');
  });

  text(ctx, '同席位只能上阵一人，换人在下一局生效。', 20, 434, { size: 11, color: COLORS.dimFg });
}

// ---- 角色详情 ----

type StatRow = [string, string, string | null];

const fmt = (v: number): string => (Number.isInteger(v) ? String(v) : v.toFixed(2));
const pct = (v: number): string => `${Math.round(v * 100)}%`;

/** 倍率类的数值用百分比比较，避免 0.22 + 0.02 之类的浮点误差让「不变」的项显示成变了。 */
const pctNext = (cur: number, nxt: number | undefined): string | null =>
  nxt !== undefined && Math.abs(nxt - cur) > 1e-9 ? pct(nxt) : null;

/** 当前等级的数值，以及升一级后会变的那些。不变的和升不了级的给 null。 */
function statRows(def: CharacterDefinition, lv: number, canUpgrade: boolean): StatRow[] {
  const a = scaleByLevel(def, lv);
  const b = canUpgrade ? scaleByLevel(def, lv + 1) : null;
  const next = (cur: number, nxt: number | undefined): string | null => (b && nxt !== undefined && Math.abs(nxt - cur) > 1e-9 ? fmt(nxt) : null);
  const nextPct = (cur: number, nxt: number | undefined): string | null => (b ? pctNext(cur, nxt) : null);
  switch (def.seat) {
    case 'lead': {
      const x = a as LeadStats;
      const y = b as LeadStats | null;
      return [
        ['间隔', `${fmt(x.interval)} 秒`, null],
        ['伤害', fmt(x.damage), next(x.damage, y?.damage)],
        ['对厚血 / 精英', `×${fmt(x.heavyBonus)}`, null],
      ];
    }
    case 'rhythm': {
      const x = a as RhythmStats;
      const y = b as RhythmStats | null;
      return [
        ['间隔', `${fmt(x.interval)} 秒`, null],
        ['主目标伤害', fmt(x.damage), next(x.damage, y?.damage)],
        ['溅射伤害', `${fmt(x.spreadDamage)} × ${x.spreadCount} 只`, next(x.spreadDamage, y?.spreadDamage)],
        ['扩散半径', fmt(x.spreadRadius), null],
      ];
    }
    case 'bass': {
      const x = a as BassStats;
      const y = b as BassStats | null;
      return [
        ['间隔', `${fmt(x.interval)} 秒`, null],
        ['伤害', fmt(x.damage), null],
        ['标记时长', `${fmt(x.markDuration)} 秒`, null],
        ['标记增伤', pct(x.markAmp), nextPct(x.markAmp, y?.markAmp)],
      ];
    }
    case 'drums': {
      const x = a as DrumsStats;
      const y = b as DrumsStats | null;
      return [
        ['间隔', `${fmt(x.interval)} 秒`, null],
        ['强化增幅', pct(x.empowerAmp), nextPct(x.empowerAmp, y?.empowerAmp)],
      ];
    }
    default: {
      const x = a as SpecialStats;
      const y = b as SpecialStats | null;
      return [
        ['间隔', `${fmt(x.interval)} 秒`, null],
        ['减速', pct(x.slowAmount), null],
        ['减速时长', `${fmt(x.slowDuration)} 秒`, next(x.slowDuration, y?.slowDuration)],
        ['覆盖', `${x.slowCount} 只`, null],
        ['范围', fmt(x.slowRadius), null],
      ];
    }
  }
}

/** 升级带来的固定加成，和羁绊分开说。 */
function levelText(def: CharacterDefinition, lv: number): string {
  const steps = lv - 1;
  const per = LEVEL_RULES;
  const head = `等级加成 · Lv.${lv}：`;
  if (steps === 0) return `${head}起步等级，升级后${LEVEL_HINT[def.seat]}`;
  switch (def.seat) {
    case 'lead':
    case 'rhythm':
      return `${head}伤害 ×${fmt(1 + per.guitarDamagePerLevel * steps)}（相对 Lv.1）`;
    case 'bass':
      return `${head}标记增伤 +${pct(per.bassMarkAmpPerLevel * steps)}`;
    case 'drums':
      return `${head}强化增幅 +${pct(per.drumsEmpowerPerLevel * steps)}`;
    default:
      return `${head}控制时长 ×${fmt(1 + per.specialDurationPerLevel * steps)}`;
  }
}

const LEVEL_HINT: Readonly<Record<SeatId, string>> = {
  lead: '伤害每级 +6%',
  rhythm: '伤害每级 +6%',
  bass: '标记增伤每级 +2 个百分点',
  drums: '强化增幅每级 +5 个百分点',
  special: '控制时长每级 +6%',
};

/** 把这名角色放进它的席位后，阵容会激活的曲风羁绊。 */
export function bondPreview(profile: PlayerProfile, id: CharacterId): { style: StyleId; partner: string } | null {
  const seat = CHARACTERS[id].seat;
  const lineup = SEAT_IDS.map((s) => (s === seat ? id : profile.lineup[s]));
  const style = CHARACTERS[id].style;
  if (!activeBonds(lineup).includes(style)) return null;
  const partner = lineup.find((x) => x !== id && CHARACTERS[x].style === style);
  return { style, partner: partner ? CHARACTERS[partner].name : '' };
}

/** 同曲风的另一名角色是否已拥有但没上阵。 */
function otherStyleMember(id: CharacterId, profile: PlayerProfile): { name: string; owned: boolean } | null {
  const style = CHARACTERS[id].style;
  const other = CHARACTER_IDS.find((x) => x !== id && CHARACTERS[x].style === style);
  if (!other) return null;
  return { name: CHARACTERS[other].name, owned: profile.roster[other] !== undefined };
}

export function drawCharacterPage(ctx: Ctx, p: PageInput, id: CharacterId): void {
  const def = CHARACTERS[id];
  const seat = def.seat;
  const owned = p.profile.roster[id] !== undefined;
  const level = p.profile.roster[id] ?? 1;
  const deployed = owned && p.profile.lineup[seat] === id;
  const style = STYLES[def.style];

  drawMusician(ctx, id, 62, 64, 3, !owned);
  text(ctx, owned ? def.name : '？？？', 112, 92, { size: 28, weight: 900, color: owned ? COLORS.fg : COLORS.dimFg });
  const seatX = 112 + (owned ? chipWidth(ctx, style.name, { size: 11 }) + 8 : 0);
  if (owned) chip(ctx, style.name, 112, 108, { size: 11, h: 20, fill: STYLE_COLORS[def.style] });
  text(ctx, `${SEAT_NAMES[seat]} · ${INSTRUMENT_NAMES[def.instrument]}`, seatX, 118, { size: 12, weight: 700, color: COLORS.mutedFg });
  if (owned) {
    text(ctx, `Lv.${level}`, 112, 148, { size: 16, weight: 900, color: COLORS.accent });
  } else {
    text(ctx, '尚未招募', 112, 148, { size: 14, weight: 800, color: COLORS.danger });
  }
  paragraph(ctx, owned ? def.trait : SEAT_ROLES[seat], 24, 184, 312, { size: 13, lineHeight: 18, maxLines: 2 });

  ctx.fillStyle = COLORS.border;
  ctx.fillRect(24, 232, 312, 1);
  label(ctx, owned ? '数值（当前 → 升一级后）' : '席位职责', 24, 246, COLORS.accent, 12);

  if (owned) {
    const cost = upgradeCost(level);
    statRows(def, level, cost !== null).forEach(([k, v, n], i) => {
      const y = 262 + i * 22;
      text(ctx, k, 24, y + 10, { size: 13, color: COLORS.mutedFg });
      text(ctx, v, 150, y + 10, { size: 14, weight: 900 });
      if (n) text(ctx, `→ ${n}`, 236, y + 10, { size: 13, weight: 800, color: COLORS.buff });
    });
  } else {
    paragraph(ctx, SEAT_ROLES[seat], 24, 264, 312, { size: 13, color: COLORS.mutedFg, lineHeight: 18, maxLines: 2 });
    text(ctx, '招募后可见具体数值。', 24, 300, { size: 12, color: COLORS.dimFg });
  }

  // 两个倍率来源分开说：等级是固定加成，羁绊看阵容里有没有同曲风的队友。
  text(ctx, owned ? levelText(def, level) : '等级和羁绊加成招募后可见。', 24, 390, { size: 12, weight: 700 });
  if (owned) {
    const bond = bondPreview(p.profile, id);
    const other = otherStyleMember(id, p.profile);
    const bondText = bond
      ? `羁绊 · ${style.name}：与 ${bond.partner} 同阵，${style.text}`
      : other?.owned
        ? `羁绊 · ${style.name}：另一名${style.name}乐手 ${other.name} 已拥有，同时上阵即可激活`
        : `羁绊 · ${style.name}：另一名${style.name}乐手尚未招募`;
    paragraph(ctx, bondText, 24, 408, 312, { size: 12, color: COLORS.mutedFg, lineHeight: 17, maxLines: 2 });
  }

  // 同席位对照，回答「同位置为什么值得换人」。
  const otherSeat = CHARACTER_IDS.find((x) => x !== id && CHARACTERS[x].seat === seat);
  const otherOwned = otherSeat !== undefined && p.profile.roster[otherSeat] !== undefined;
  const cmp = rect(16, 446, 328, 46);
  panel(ctx, cmp, COLORS.panel, COLORS.border);
  if (otherSeat !== undefined) {
    const o = CHARACTERS[otherSeat];
    label(ctx, `同席位 · ${otherOwned ? o.name : '？？？'}${otherOwned ? ` · ${STYLES[o.style].name}` : ''}`, 28, 458, COLORS.mutedFg, 11);
    paragraph(ctx, otherOwned ? o.trait : '招募后可对照。', 28, 466, 304, { size: 11, color: COLORS.dimFg, lineHeight: 14, maxLines: 1 });
  }

  if (owned) {
    const primary = rect(24, 494, 312, 40);
    if (deployed) {
      button(ctx, primary, { variant: 'secondary', pressed: p.pressed === 'deploy', label: '已上阵', size: 16, dim: true });
    } else {
      button(ctx, primary, { variant: 'primary', pressed: p.pressed === 'deploy', label: `上阵 · ${SEAT_NAMES[seat]}`, size: 16 });
    }
    p.hits.add('deploy', primary, deployed ? '已经在阵容中' : `上阵，替换${SEAT_NAMES[seat]}席位`);
    const cost = upgradeCost(level);
    const up = rect(24, 538, 312, 42);
    if (cost === null) {
      button(ctx, up, { variant: 'ghost', pressed: p.pressed === 'upgrade', label: '已满级', size: 15, dim: true });
    } else {
      const afford = p.profile.coins >= cost;
      button(ctx, up, {
        variant: 'secondary',
        pressed: p.pressed === 'upgrade',
        label: `升级到 Lv.${level + 1} · ${cost} 经费`,
        size: 15,
        dim: !afford,
      });
    }
    p.hits.add('upgrade', up, cost === null ? '已满级' : `升级到 Lv.${level + 1}，花 ${cost} 经费`, cost !== null && p.profile.coins < cost);
  } else {
    const go = rect(24, 500, 312, 52);
    button(ctx, go, { variant: 'primary', pressed: p.pressed === 'gacha', label: '去抽卡', size: 17 });
    p.hits.add('gacha', go, '去抽卡招募');
  }
}
