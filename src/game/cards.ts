import { CARD_EFFECTS } from './config.ts';
import { SEAT_IDS } from './config.ts';
import { nextInt, shuffleInPlace } from './rng.ts';
import type { Rng } from './rng.ts';
import type { CardDef, CardId, CardOwner, Modifiers } from './types.ts';

export const CARDS: Readonly<Record<CardId, CardDef>> = {
  lead_solo: {
    id: 'lead_solo',
    owner: 'lead',
    name: '即兴 Solo',
    text: `每第 ${CARD_EFFECTS.soloEvery} 次攻击追加一击，伤害等同当前主音伤害。目标倒了就改打新的最前方。`,
  },
  lead_bend: {
    id: 'lead_bend',
    owner: 'lead',
    name: '推弦',
    text: `打带 Bass 标记的怪，伤害再乘 ${CARD_EFFECTS.bendMult}。`,
  },
  rhythm_power_chord: {
    id: 'rhythm_power_chord',
    owner: 'rhythm',
    name: '强力和弦',
    text: `节奏吉他的和弦多扫到 ${CARD_EFFECTS.powerChordExtra} 只附近的怪。`,
  },
  rhythm_wide_sweep: {
    id: 'rhythm_wide_sweep',
    owner: 'rhythm',
    name: '宽扫弦',
    text: `节奏吉他的扩散半径增加 ${CARD_EFFECTS.wideSweepRadiusBonus}。`,
  },
  bass_slap: {
    id: 'bass_slap',
    owner: 'bass',
    name: 'Slap',
    text: `Bass 标记的增伤再加 ${Math.round(CARD_EFFECTS.slapMarkAmpBonus * 100)} 个百分点。`,
  },
  bass_syncopation: {
    id: 'bass_syncopation',
    owner: 'bass',
    name: '切分',
    text: 'Bass 顺手给主目标旁边最近的一只怪也挂上标记。',
  },
  drums_double_kick: {
    id: 'drums_double_kick',
    owner: 'drums',
    name: '双踩',
    text: `鼓手的发放间隔缩短 ${CARD_EFFECTS.doubleKickIntervalCut} 秒。`,
  },
  drums_fill: {
    id: 'drums_fill',
    owner: 'drums',
    name: '通鼓过门',
    text: `鼓手每次给同一个队友发 ${CARD_EFFECTS.fillCharges} 次强化。`,
  },
  special_sustain: {
    id: 'special_sustain',
    owner: 'special',
    name: '延音',
    text: `特殊乐器的减速时长加 ${CARD_EFFECTS.sustainDurationBonus} 秒。`,
  },
  special_stacked_chord: {
    id: 'special_stacked_chord',
    owner: 'special',
    name: '叠和弦',
    text: `特殊乐器多减速 ${CARD_EFFECTS.stackedChordExtra} 只主目标附近的怪。`,
  },
  synergy_twin_guitars: {
    id: 'synergy_twin_guitars',
    owner: 'synergy',
    name: '双吉他',
    text: `主音击杀后，节奏吉他的下一次和弦多命中 ${CARD_EFFECTS.twinGuitarsExtra} 个扩散目标。`,
  },
  synergy_rhythm_section: {
    id: 'synergy_rhythm_section',
    owner: 'synergy',
    name: '节奏组',
    text: `Bass 用掉鼓手强化的那一下，标记延长 ${CARD_EFFECTS.rhythmSectionMarkBonus} 秒。`,
  },
};

export const ALL_CARD_IDS: readonly CardId[] = Object.keys(CARDS) as CardId[];

export function cardOwner(card: CardId): CardOwner {
  return CARDS[card].owner;
}

export function noMods(): Modifiers {
  return {
    lead: { solo: false, bend: false },
    rhythm: { extraSpread: 0, radiusBonus: 0 },
    bass: { markAmpBonus: 0, syncopation: false },
    drums: { intervalCut: 0, charges: CARD_EFFECTS.baseCharges },
    special: { durationBonus: 0, extraSlow: 0 },
    twinGuitars: false,
    rhythmSection: false,
  };
}

export function deriveMods(chosen: readonly CardId[]): Modifiers {
  const has = (c: CardId) => chosen.includes(c);
  return {
    lead: { solo: has('lead_solo'), bend: has('lead_bend') },
    rhythm: {
      extraSpread: has('rhythm_power_chord') ? CARD_EFFECTS.powerChordExtra : 0,
      radiusBonus: has('rhythm_wide_sweep') ? CARD_EFFECTS.wideSweepRadiusBonus : 0,
    },
    bass: {
      markAmpBonus: has('bass_slap') ? CARD_EFFECTS.slapMarkAmpBonus : 0,
      syncopation: has('bass_syncopation'),
    },
    drums: {
      intervalCut: has('drums_double_kick') ? CARD_EFFECTS.doubleKickIntervalCut : 0,
      charges: has('drums_fill') ? CARD_EFFECTS.fillCharges : CARD_EFFECTS.baseCharges,
    },
    special: {
      durationBonus: has('special_sustain') ? CARD_EFFECTS.sustainDurationBonus : 0,
      extraSlow: has('special_stacked_chord') ? CARD_EFFECTS.stackedChordExtra : 0,
    },
    twinGuitars: has('synergy_twin_guitars'),
    rhythmSection: has('synergy_rhythm_section'),
  };
}

/**
 * 发一手三张互异的牌：两位不同乐手的未选强化各一张，加一张未选配合卡。
 * 配合卡用完时，第三张改抽另一位没出现在这手的乐手。
 */
export function drawHand(pool: readonly CardId[], rng: Rng): CardId[] {
  const pickFrom = (owner: CardOwner): CardId => {
    const options = pool.filter((c) => CARDS[c].owner === owner);
    return options[nextInt(rng, options.length)];
  };

  const owners = shuffleInPlace(rng, SEAT_IDS.filter((seat) => pool.some((c) => CARDS[c].owner === seat)));
  const synergies = pool.filter((c) => CARDS[c].owner === 'synergy');

  // 五次选择内乐手卡池不会见底，这里只是兜底。
  if (owners.length === 0) return synergies.slice(0, 3);

  const hand: CardId[] = [pickFrom(owners[0])];
  if (owners[1]) hand.push(pickFrom(owners[1]));
  if (synergies.length > 0) {
    hand.push(synergies[nextInt(rng, synergies.length)]);
  } else if (owners[2]) {
    hand.push(pickFrom(owners[2]));
  }
  return hand;
}
