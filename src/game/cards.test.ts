import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ALL_CARD_IDS, CARDS, cardOwner, deriveMods, drawHand } from './cards.ts';
import { CARD_EFFECTS, SEAT_IDS } from './config.ts';
import { createRng } from './rng.ts';

test('卡池共 12 张：五个席位各 2 张，配合卡 2 张', () => {
  assert.equal(ALL_CARD_IDS.length, 12);
  const byOwner = new Map<string, number>();
  for (const c of ALL_CARD_IDS) byOwner.set(cardOwner(c), (byOwner.get(cardOwner(c)) ?? 0) + 1);
  assert.deepEqual(
    [...byOwner.entries()].sort(),
    [
      ['bass', 2],
      ['drums', 2],
      ['lead', 2],
      ['rhythm', 2],
      ['special', 2],
      ['synergy', 2],
    ],
  );
  for (const c of ALL_CARD_IDS) {
    assert.ok(CARDS[c].name.length > 0 && CARDS[c].text.length > 0, `${c} 缺名称或说明`);
  }
});

test('每手三张互异：两位不同席位的强化加一张配合卡', () => {
  for (let seed = 1; seed <= 300; seed++) {
    const hand = drawHand(ALL_CARD_IDS, createRng(seed));
    assert.equal(hand.length, 3, `seed ${seed}`);
    assert.equal(new Set(hand).size, 3, `seed ${seed} 有重复`);
    const owners = hand.map(cardOwner);
    assert.notEqual(owners[0], owners[1], `seed ${seed} 两位乐手相同`);
    assert.notEqual(owners[0], 'synergy');
    assert.notEqual(owners[1], 'synergy');
    assert.equal(owners[2], 'synergy', `seed ${seed} 第三张不是配合卡`);
    for (const o of owners) assert.ok(o === 'synergy' || SEAT_IDS.includes(o));
  }
});

test('两张配合卡用尽后，第三张改抽另一位未出现在这手的乐手', () => {
  const pool = ALL_CARD_IDS.filter((c) => cardOwner(c) !== 'synergy');
  for (let seed = 1; seed <= 300; seed++) {
    const hand = drawHand(pool, createRng(seed));
    assert.equal(hand.length, 3, `seed ${seed}`);
    const owners = hand.map(cardOwner);
    assert.equal(new Set(owners).size, 3, `seed ${seed} 出现了同一乐手`);
  }
});

test('抽出的牌都在传入的卡池里，未选的不会被抽出', () => {
  const pool: typeof ALL_CARD_IDS = ['lead_solo', 'rhythm_wide_sweep', 'synergy_twin_guitars'];
  for (let seed = 1; seed <= 50; seed++) {
    for (const c of drawHand(pool, createRng(seed))) assert.ok(pool.includes(c));
  }
});

test('deriveMods 是相对当前乐手的增量，跟随已选卡', () => {
  const base = deriveMods([]);
  assert.deepEqual(base, {
    lead: { solo: false, bend: false },
    rhythm: { extraSpread: 0, radiusBonus: 0 },
    bass: { markAmpBonus: 0, syncopation: false },
    drums: { intervalCut: 0, charges: CARD_EFFECTS.baseCharges },
    special: { durationBonus: 0, extraSlow: 0 },
    twinGuitars: false,
    rhythmSection: false,
  });

  const all = deriveMods(ALL_CARD_IDS);
  assert.equal(all.lead.solo, true);
  assert.equal(all.lead.bend, true);
  assert.equal(all.rhythm.extraSpread, CARD_EFFECTS.powerChordExtra);
  assert.equal(all.rhythm.radiusBonus, CARD_EFFECTS.wideSweepRadiusBonus);
  assert.equal(all.bass.markAmpBonus, CARD_EFFECTS.slapMarkAmpBonus);
  assert.equal(all.bass.syncopation, true);
  assert.equal(all.drums.intervalCut, CARD_EFFECTS.doubleKickIntervalCut);
  assert.equal(all.drums.charges, CARD_EFFECTS.fillCharges);
  assert.equal(all.special.durationBonus, CARD_EFFECTS.sustainDurationBonus);
  assert.equal(all.special.extraSlow, CARD_EFFECTS.stackedChordExtra);
  assert.equal(all.twinGuitars, true);
  assert.equal(all.rhythmSection, true);
});

test('卡面文案里的数字与配置一致', () => {
  assert.ok(CARDS.rhythm_wide_sweep.text.includes(`${CARD_EFFECTS.wideSweepRadiusBonus}`));
  assert.ok(CARDS.bass_slap.text.includes(`${Math.round(CARD_EFFECTS.slapMarkAmpBonus * 100)} 个百分点`));
  assert.ok(CARDS.drums_double_kick.text.includes(`${CARD_EFFECTS.doubleKickIntervalCut} 秒`));
  assert.ok(CARDS.drums_fill.text.includes(`${CARD_EFFECTS.fillCharges} 次`));
  assert.ok(CARDS.special_sustain.text.includes(`${CARD_EFFECTS.sustainDurationBonus} 秒`));
  assert.ok(CARDS.lead_solo.text.includes(`${CARD_EFFECTS.soloEvery}`));
  assert.ok(CARDS.lead_bend.text.includes(`${CARD_EFFECTS.bendMult}`));
});
