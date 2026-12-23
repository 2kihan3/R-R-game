/**
 * 抽卡两页：招募页（券、候选、招募一次、上次招募）和招募结果页。
 */
import { SEAT_IDS } from '../game/config.ts';
import { CHARACTERS, INSTRUMENT_NAMES, SEAT_NAMES, STYLES } from '../game/content.ts';
import { recruitPool } from '../game/profile.ts';
import { COLORS, STYLE_COLORS } from './theme.ts';
import { text, paragraph, measure } from './text.ts';

import { button, chip, chipWidth, label, panel, rect } from './ui.ts';
import { iconChevron, iconTicket } from './icons.ts';
import { drawMusician } from './sprites.ts';
import { type PageInput } from './lobby.ts';
import { bondPreview } from './roster.ts';
import type { CharacterId } from '../game/types.ts';

type Ctx = CanvasRenderingContext2D;

export function drawGachaPage(ctx: Ctx, p: PageInput): void {
  const { profile } = p;
  const pool = recruitPool(profile);

  label(ctx, '招募券', 20, 76, COLORS.mutedFg, 12);
  iconTicket(ctx, 30, 110, 22, COLORS.accent);
  text(ctx, `× ${profile.tickets}`, 50, 110, { size: 36, weight: 900, color: COLORS.accent });
  paragraph(ctx, '每次消耗 1 张券，从还没拥有的乐手里等概率招一名，新乐手 Lv.1。初始赠 1 张，每关首通再赠 1 张。', 20, 140, 320, {
    size: 12.5,
    color: COLORS.mutedFg,
    lineHeight: 18,
    maxLines: 3,
  });

  label(ctx, '候选乐手', 20, 212, COLORS.accent, 12);
  text(ctx, pool.length === 0 ? '已全部集齐' : `${pool.length} 名待招募`, 340, 212, { size: 12, weight: 700, color: COLORS.mutedFg, align: 'right' });
  // 每个席位各有一名招募人选，按席位列出还差谁。
  SEAT_IDS.forEach((seat, i) => {
    const waiting = pool.filter((id) => CHARACTERS[id].seat === seat).length;
    const r = rect(16 + i * 66, 228, 64, 52);
    panel(ctx, r, COLORS.panel, waiting > 0 ? COLORS.accent : COLORS.border, waiting > 0 ? 2 : 1);
    text(ctx, SEAT_NAMES[seat], r.x + r.w / 2, r.y + 15, { size: 10, weight: 800, color: COLORS.fg, align: 'center' });
    text(ctx, waiting > 0 ? '可招 1 名' : '已拥有', r.x + r.w / 2, r.y + 34, {
      size: 10,
      weight: 700,
      color: waiting > 0 ? COLORS.accent : COLORS.dimFg,
      align: 'center',
    });
  });

  const canRecruit = pool.length > 0 && profile.tickets >= 1;
  const primary = rect(24, 296, 312, 52);
  const recruitLabel = pool.length === 0 ? '首批乐手已集齐' : profile.tickets < 1 ? '招募券不足' : '招募一次 · 消耗 1 张券';
  button(ctx, primary, {
    variant: canRecruit ? 'primary' : 'secondary',
    pressed: p.pressed === 'recruit',
    label: recruitLabel,
    size: 17,
    dim: !canRecruit,
  });
  p.hits.add('recruit', primary, canRecruit ? '招募一次，消耗一张券' : recruitLabel, !canRecruit);

  // 上次招募的结果存在档案里，刷新后还能找回。
  const last = rect(16, 362, 328, 64);
  panel(ctx, last, COLORS.panel, COLORS.border);
  label(ctx, '上次招募', 32, 380, COLORS.mutedFg, 11);
  if (profile.lastRecruit) {
    const c = CHARACTERS[profile.lastRecruit.characterId];
    text(ctx, `${c.name} · ${SEAT_NAMES[c.seat]} · ${STYLES[c.style].name}`, 32, 404, { size: 15, weight: 900 });
    iconChevron(ctx, 330, 394, 12, COLORS.mutedFg);
    p.hits.add('lastRecruit', last, `查看上次招募的${c.name}`);
  } else {
    text(ctx, '还没有招募过。', 32, 404, { size: 14, color: COLORS.dimFg });
  }
  text(ctx, '招募结果会保存，刷新后在这里找回。', 20, 446, { size: 11, color: COLORS.dimFg });
}

export function drawRecruitPage(ctx: Ctx, p: PageInput, id: CharacterId): void {
  const c = CHARACTERS[id];
  const style = STYLES[c.style];

  text(ctx, '新乐手加入', 180, 84, { size: 12, weight: 800, color: COLORS.accent, align: 'center' });
  drawMusician(ctx, id, 180, 104, 4);
  text(ctx, c.name, 180, 276, { size: 30, weight: 900, align: 'center' });

  const seatText = `${SEAT_NAMES[c.seat]} · ${INSTRUMENT_NAMES[c.instrument]}`;
  const chipW = chipWidth(ctx, style.name, { size: 11 });
  const total = chipW + 8 + measure(ctx, seatText, 12, 700);
  const x0 = 180 - total / 2;
  chip(ctx, style.name, x0, 296, { size: 11, h: 20, fill: STYLE_COLORS[c.style] });
  text(ctx, seatText, x0 + chipW + 8, 306, { size: 12, weight: 700, color: COLORS.mutedFg });
  paragraph(ctx, c.trait, 180, 334, 280, { size: 13, color: COLORS.mutedFg, lineHeight: 18, maxLines: 2, align: 'center' });

  // 上阵后的羁绊：和谁同阵、激活什么。
  const bond = bondPreview(p.profile, id);
  const bondText = bond
    ? `和 ${bond.partner} 同阵激活「${style.name}」：${style.text}`
    : `阵容里还没有另一名${style.name}乐手，再招到一人同时上阵即可激活羁绊。`;
  const bp = rect(16, 388, 328, 60);
  panel(ctx, bp, COLORS.panel, COLORS.border);
  paragraph(ctx, bondText, 32, 400, 296, { size: 12, color: bond ? COLORS.fg : COLORS.mutedFg, lineHeight: 17, maxLines: 2 });

  const go = rect(24, 460, 312, 52);
  button(ctx, go, { variant: 'primary', pressed: p.pressed === 'deployGo', label: `去上阵 · ${SEAT_NAMES[c.seat]}`, size: 17 });
  p.hits.add('deployGo', go, `去${SEAT_NAMES[c.seat]}席位上阵${c.name}`);
  const back = rect(24, 520, 312, 44);
  button(ctx, back, { variant: 'secondary', pressed: p.pressed === 'gacha', label: '回抽卡页', size: 15 });
  p.hits.add('gacha', back, '回抽卡页');
}
